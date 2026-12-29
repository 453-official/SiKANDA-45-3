import { describe, expect, it } from 'vitest';
import {
  parseAssignmentImportRows,
  parseClassImportRows,
  parseSubjectImportRows
} from '../lib/curriculumExcel';
import type { ClassRow, Profile, Subject, TeachingAssignment } from '../lib/types';

const YEAR = 'y1';
const subjects: Subject[] = [{ id: 's1', name: 'Matematika', code: 'MTK', created_at: '' }, { id: 's2', name: 'Bahasa Indonesia', code: 'BIN', created_at: '' }];
const teachers: Profile[] = [
  { id: 't1', full_name: 'Putri Ayu', role: 'teacher', staff_category: 'guru', is_active: true } as Profile,
  { id: 't2', full_name: 'Budi Santoso', role: 'teacher', staff_category: 'guru', is_active: true } as Profile
];
const classes: ClassRow[] = [
  { id: 'c1', name: '7A', grade_level: 7, academic_year_id: YEAR, homeroom_teacher_id: null, capacity: 32 }
];
const assignments: TeachingAssignment[] = [
  { id: 'a1', subject_id: 's1', class_id: 'c1', teacher_id: 't2', academic_year_id: YEAR, created_at: '' }
];

describe('impor Excel mapel', () => {
  it('membuat mapel baru, melewati yang sudah ada, dan menolak duplikat berkas', () => {
    const plan = parseSubjectImportRows(
      [
        ['Nama Mata Pelajaran', 'Kode'],
        ['Matematika', 'MTK'],
        ['IPA', 'IPA'],
        ['ipa', 'IPA2'],
        ['', '']
      ],
      subjects
    );
    expect(plan.toCreate).toEqual([{ name: 'IPA', code: 'IPA' }]);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.errors.some((e) => e.includes('dua kali'))).toBe(true);
  });

  it('menolak berkas tanpa baris judul', () => {
    expect(parseSubjectImportRows([['x', 'y']], subjects).errors[0]).toContain('judul');
  });
});

describe('impor Excel penugasan', () => {
  it('menemukan kelas/mapel/guru dan menandai perubahan guru', () => {
    const plan = parseAssignmentImportRows(
      [
        ['Kelas', 'Mata Pelajaran', 'Guru', 'Tahun Pelajaran'],
        ['7A', 'Matematika', 'Putri Ayu', '2026/2027'],
        ['7A', 'Bahasa Indonesia', 'Guru Hantu', '2026/2027'],
        ['9Z', 'Matematika', 'Budi Santoso', '2026/2027']
      ],
      {
        classes,
        subjects,
        teachers,
        assignments,
        yearsByName: [{ id: YEAR, name: '2026/2027' }],
        defaultYearId: YEAR
      }
    );
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0].existingId).toBe('a1');
    expect(plan.rows[0].changesTeacher).toBe(true);
    expect(plan.rows[0].teacher_id).toBe('t1');
    expect(plan.errors).toHaveLength(2);
    expect(plan.errors[0]).toContain('tidak ditemukan');
  });
});

describe('impor Excel rombel', () => {
  it('membedakan kelas baru dan kelas yang sudah ada', () => {
    const plan = parseClassImportRows(
      [
        ['Nama Kelas', 'Tingkat', 'Kapasitas', 'Wali Kelas'],
        ['7a', '7', '30', 'Putri Ayu'],
        ['8B', '8', '0', ''],
        ['9C', '9', '', 'Wali Hantu']
      ],
      { classes, teachers, academicYearId: YEAR }
    );
    expect(plan.rows).toEqual([
      { name: '7A', capacity: 30, homeroom_teacher_id: 't1', existingId: 'c1' }
    ]);
    expect(plan.errors).toHaveLength(2);
  });
});
