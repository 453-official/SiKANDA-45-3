import { describe, expect, it } from 'vitest';
import {
  datesBetween,
  jakartaWeekday,
  planClassDuty,
  planTeacherDuty,
  validateDutySwap
} from '../lib/duty';
import type { ClassDutyEntry, Profile, Student, TeacherDutyEntry } from '../lib/types';

const YEAR = 'year-1';
const teacher = (id: string, name: string): Profile =>
  ({ id, full_name: name, role: 'teacher', staff_category: 'guru', is_active: true }) as Profile;
const teachers = [teacher('t1', 'Andi'), teacher('t2', 'Budi'), teacher('t3', 'Citra'), teacher('t4', 'Dewi')];
const duty = (over: Partial<TeacherDutyEntry>): TeacherDutyEntry => ({
  id: `d-${Math.random()}`,
  academic_year_id: YEAR,
  duty_date: '2026-12-28',
  teacher_id: 't1',
  role: 'Piket',
  note: '',
  created_at: '',
  updated_at: '',
  ...over
});
const student = (id: string, name: string): Student =>
  ({
    id,
    nis: null,
    nisn: null,
    portal_email: null,
    full_name: name,
    class_id: 'c7a',
    gender: null,
    date_of_birth: null,
    is_active: true,
    photo_path: null
  }) as Student;

describe('piket guru', () => {
  it('menghitung hari kerja dari tanggal (Senin=1)', () => {
    expect(jakartaWeekday('2026-12-28')).toBe(1); // Senin
    expect(jakartaWeekday('2026-12-27')).toBe(7); // Minggu
    expect(datesBetween('2026-12-28', '2026-12-30')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30']);
    expect(datesBetween('2026-12-30', '2026-12-28')).toEqual([]);
  });

  it('roster merata: tidak ada guru yang tertinggal jauh dan hari tak efektif dilewati', () => {
    const plan = planTeacherDuty({
      academicYearId: YEAR,
      from: '2026-12-28',
      to: '2026-12-31',
      effectiveDays: [1, 2, 3, 4],
      teachers,
      existing: [],
      perDay: 2
    });
    expect(plan).toHaveLength(8);
    const counts = new Map<string, number>();
    for (const p of plan) counts.set(p.teacher_id, (counts.get(p.teacher_id) ?? 0) + 1);
    expect([...counts.values()].every((n) => n === 2)).toBe(true);
    const planned = planTeacherDuty({
      academicYearId: YEAR,
      from: '2026-12-26',
      to: '2026-12-28',
      effectiveDays: [1, 2, 3, 4, 5, 6],
      teachers,
      existing: [],
      perDay: 1
    });
    // 26 Des 2026 = Sabtu (efektif), 27 Minggu dilewati, 28 Senin efektif.
    expect(planned.map((p) => p.duty_date)).toEqual(['2026-12-26', '2026-12-28']);
  });

  it('melanjutkan hitungan dari piket yang sudah tersimpan', () => {
    const existing = [duty({ duty_date: '2026-12-28', teacher_id: 't1' }), duty({ duty_date: '2026-12-28', teacher_id: 't1', id: 'dup' })];
    const plan = planTeacherDuty({
      academicYearId: YEAR,
      from: '2026-12-28',
      to: '2026-12-28',
      effectiveDays: [1],
      teachers,
      existing,
      perDay: 2
    });
    expect(plan.map((p) => p.teacher_id)).not.toContain('t1');
    expect(plan).toHaveLength(2);
  });

  it('tukar piket aman ditolak bila menimbulkan dobel', () => {
    const a = duty({ id: 'a', duty_date: '2026-12-28', teacher_id: 't1' });
    const b = duty({ id: 'b', duty_date: '2026-12-29', teacher_id: 't2' });
    expect(validateDutySwap(a, b, [a, b])).toBeNull();
    const clash = duty({ id: 'c', duty_date: '2026-12-28', teacher_id: 't2' });
    expect(validateDutySwap(a, b, [a, b, clash])).toContain('sudah piket');
    expect(validateDutySwap(a, a, [a])).toContain('berbeda');
  });
});

describe('piket kelas', () => {
  it('bergilir menurut nomor absen (abjad) dan melewati hari tak efektif', () => {
    const students = [student('s3', 'Zahra'), student('s1', 'Andi'), student('s2', 'Budi')];
    const plan = planClassDuty({
      academicYearId: YEAR,
      classId: 'c7a',
      from: '2026-12-28',
      to: '2026-12-29',
      effectiveDays: [1, 2],
      students,
      existing: [],
      perDay: 1
    });
    expect(plan.map((p) => p.student_name)).toEqual(['Andi', 'Budi']);
    const skip = planClassDuty({
      academicYearId: YEAR,
      classId: 'c7a',
      from: '2026-12-26',
      to: '2026-12-27',
      effectiveDays: [1, 2, 3, 4, 5, 6],
      students,
      existing: [] as ClassDutyEntry[],
      perDay: 1
    });
    expect(skip.map((p) => p.duty_date)).toEqual(['2026-12-26']);
  });
});
