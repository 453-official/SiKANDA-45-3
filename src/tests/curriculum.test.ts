import { describe, expect, it } from 'vitest';
import {
  CURRICULUM_TEMPLATE,
  buildAttendanceNumbers,
  computeClassLoads,
  computeSubjectLoads,
  computeTeacherLoads,
  effectiveCapacity,
  normalizeSubjectName,
  planTemplateEntries,
  rombelStatus,
  teacherLoadStatus,
  validateClassCapacity,
  validateJpPerWeek
} from '../lib/curriculum';
import { canAccessAdminPath, canWriteModule } from '../lib/access';
import type { ClassRow, CurriculumEntry, Profile, Student, Subject, TeachingAssignment } from '../lib/types';

const YEAR = 'year-1';
const teachers: Profile[] = [
  { id: 't-putri', full_name: 'Putri Ayu', role: 'teacher', staff_category: 'guru', is_active: true } as Profile,
  { id: 't-budi', full_name: 'Budi Santoso', role: 'teacher', staff_category: 'guru', is_active: true } as Profile,
  { id: 't-nomina', full_name: 'Niken Tanpa Tugas', role: 'teacher', staff_category: 'guru', is_active: true } as Profile
];
const subjects: Subject[] = [
  { id: 's-mtk', name: 'Matematika', code: 'MTK', created_at: '' },
  { id: 's-bin', name: 'Bahasa Indonesia', code: 'BIN', created_at: '' },
  { id: 's-ipa', name: 'Ilmu Pengetahuan Alam', code: 'IPA', created_at: '' }
];
const classes: ClassRow[] = [
  { id: 'c-7a', name: '7A', grade_level: 7, academic_year_id: YEAR, homeroom_teacher_id: 't-putri', capacity: 32 },
  { id: 'c-8a', name: '8A', grade_level: 8, academic_year_id: YEAR, homeroom_teacher_id: null, capacity: null }
];
const entry = (over: Partial<CurriculumEntry>): CurriculumEntry => ({
  id: `e-${Math.random()}`,
  academic_year_id: YEAR,
  grade_level: 7,
  subject_id: null,
  subject_name: 'Matematika',
  jp_per_week: 5,
  group_kind: 'wajib',
  sort_order: 0,
  note: '',
  created_at: '',
  updated_at: '',
  ...over
});
const assignment = (over: Partial<TeachingAssignment>): TeachingAssignment => ({
  id: `a-${Math.random()}`,
  subject_id: 's-mtk',
  class_id: 'c-7a',
  teacher_id: 't-putri',
  academic_year_id: YEAR,
  created_at: '',
  ...over
});

describe('struktur kurikulum & JP', () => {
  it('template Kurikulum Merdeka tersedia untuk tingkat 7, 8, dan 9', () => {
    for (const grade of [7, 8, 9]) {
      expect(CURRICULUM_TEMPLATE[grade].length).toBeGreaterThan(8);
      expect(CURRICULUM_TEMPLATE[grade].some((r) => r.subject_name === 'Matematika')).toBe(true);
      expect(CURRICULUM_TEMPLATE[grade].reduce((sum, r) => sum + r.jp_per_week, 0)).toBeGreaterThan(30);
    }
  });

  it('planTemplateEntries melewati baris yang sudah ada dan menautkan mapel yang dikenal', () => {
    const existing = [entry({ subject_name: 'matematika ' })];
    const planned = planTemplateEntries(existing, subjects, YEAR, 7);
    expect(planned.some((r) => normalizeSubjectName(r.subject_name) === 'matematika')).toBe(false);
    const bahasa = planned.find((r) => r.subject_name === 'Bahasa Indonesia');
    expect(bahasa?.subject_id).toBe('s-bin');
    expect(planned.every((r) => r.grade_level === 7 && r.academic_year_id === YEAR)).toBe(true);
    expect(planTemplateEntries(existing, subjects, YEAR, 8).length).toBe(CURRICULUM_TEMPLATE[8].length);
  });

  it('JP tugas mengajar diambil dari struktur lewat kecocokan id lalu nama ternormalisasi', () => {
    const entries = [
      entry({ subject_id: 's-mtk', subject_name: 'Nama Beda', jp_per_week: 5 }),
      entry({ subject_name: 'bahasa   indonesia', jp_per_week: 6, grade_level: 8 })
    ];
    const input = {
      teachers,
      classes,
      subjects,
      entries,
      academicYearId: YEAR,
      assignments: [
        assignment({ subject_id: 's-mtk', class_id: 'c-7a', teacher_id: 't-putri' }),
        assignment({ subject_id: 's-bin', class_id: 'c-8a', teacher_id: 't-putri' }),
        assignment({ subject_id: 's-ipa', class_id: 'c-7a', teacher_id: 't-budi' })
      ]
    };
    const loads = computeTeacherLoads(input);
    const putri = loads.find((l) => l.teacher.id === 't-putri');
    expect(putri?.totalJp).toBe(11);
    expect(putri?.missingJpCount).toBe(0);
    const budi = loads.find((l) => l.teacher.id === 't-budi');
    expect(budi?.totalJp).toBe(0);
    expect(budi?.missingJpCount).toBe(1);
    expect(loads.map((l) => l.teacher.id)).toContain('t-nomina');
    expect(computeSubjectLoads(input).find((s) => s.subjectId === 's-ipa')?.missingJpCount).toBe(1);
    expect(computeClassLoads(input).get('c-7a')?.totalJp).toBe(5);
    expect(computeClassLoads(input).get('c-8a')?.assignmentCount).toBe(1);
  });

  it('status beban: kurang di bawah 24 JP dan lebih di atas 40 JP', () => {
    expect(teacherLoadStatus(0)).toBe('kurang');
    expect(teacherLoadStatus(23)).toBe('kurang');
    expect(teacherLoadStatus(24)).toBe('cukup');
    expect(teacherLoadStatus(40)).toBe('cukup');
    expect(teacherLoadStatus(41)).toBe('lebih');
  });

  it('memvalidasi JP per minggu dan kapasitas kelas', () => {
    expect(validateJpPerWeek(0)).not.toBeNull();
    expect(validateJpPerWeek(41)).not.toBeNull();
    expect(validateJpPerWeek(2.5)).not.toBeNull();
    expect(validateJpPerWeek(5)).toBeNull();
    expect(validateClassCapacity(0)).not.toBeNull();
    expect(validateClassCapacity(61)).not.toBeNull();
    expect(validateClassCapacity(32)).toBeNull();
  });
});

describe('rombel', () => {
  const student = (over: Partial<Student>): Student =>
    ({
      id: `st-${Math.random()}`,
      nis: null,
      nisn: null,
      portal_email: null,
      full_name: 'Siswa',
      class_id: 'c-7a',
      gender: null,
      date_of_birth: null,
      is_active: true,
      photo_path: null,
      ...over
    }) as Student;

  it('kapasitas efektif memakai bawaan 32 bila belum ditetapkan', () => {
    expect(effectiveCapacity(classes[0])).toBe(32);
    expect(effectiveCapacity(classes[1])).toBe(32);
    expect(effectiveCapacity({ ...classes[1], capacity: 28 })).toBe(28);
  });

  it('status rombel membedakan kosong, tersedia, penuh, dan lebih', () => {
    expect(rombelStatus(0, 32)).toBe('kosong');
    expect(rombelStatus(31, 32)).toBe('tersedia');
    expect(rombelStatus(32, 32)).toBe('penuh');
    expect(rombelStatus(33, 32)).toBe('lebih');
  });

  it('nomor absen otomatis dari urutan abjad siswa aktif saja', () => {
    const rows = buildAttendanceNumbers(
      [
        student({ full_name: 'Zahra' }),
        student({ full_name: 'Andi' }),
        student({ full_name: 'Budi Nonaktif', is_active: false }),
        student({ full_name: 'Citra', class_id: 'c-8a' })
      ],
      'c-7a'
    );
    expect(rows.map((r) => [r.attendanceNumber, r.student.full_name])).toEqual([
      [1, 'Andi'],
      [2, 'Zahra']
    ]);
  });
});

describe('akses modul kurikulum', () => {
  const staff = (category: string) => ({ role: 'teacher', staff_category: category, extra_duties: [] });
  it('Waka Kurikulum dan Admin menulis; Kepala Sekolah hanya membaca', () => {
    expect(canAccessAdminPath(staff('waka_kurikulum'), '/admin/kurikulum')).toBe(true);
    expect(canWriteModule(staff('waka_kurikulum'), 'kurikulum')).toBe(true);
    expect(canWriteModule(staff('admin'), 'kurikulum')).toBe(true);
    expect(canWriteModule(staff('wakil_kepala'), 'kurikulum')).toBe(false);
    expect(canAccessAdminPath(staff('kepala_sekolah'), '/admin/kurikulum')).toBe(true);
    expect(canWriteModule(staff('kepala_sekolah'), 'kurikulum')).toBe(false);
  });
  it('guru biasa dan operator tidak membuka modul kurikulum', () => {
    expect(canAccessAdminPath(staff('guru'), '/admin/kurikulum')).toBe(false);
    expect(canWriteModule(staff('guru'), 'kurikulum')).toBe(false);
    expect(canAccessAdminPath(staff('operator'), '/admin/kurikulum')).toBe(false);
  });
});
