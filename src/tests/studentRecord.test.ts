import { describe, expect, it } from 'vitest';
import {
  sectionCompleteness,
  summarizeAttendance,
  summarizeScores,
  type StudentDetails,
  type StudentParent
} from '../lib/studentRecord';

describe('agregasi Buku Induk', () => {
  it('meringkas kehadiran per status dan persentase hadir', () => {
    expect(
      summarizeAttendance([
        { status: 'present' },
        { status: 'present' },
        { status: 'late' },
        { status: 'sick' },
        { status: 'absent' }
      ])
    ).toEqual({ present: 2, late: 1, absent: 1, sick: 1, excused: 0, total: 5, attendanceRate: 60 });
    expect(summarizeAttendance([])).toMatchObject({ total: 0, attendanceRate: 0 });
  });

  it('menormalkan nilai ke skala 100 sebelum dirata-rata', () => {
    expect(
      summarizeScores([
        { score: 80, maxScore: 100 },
        { score: 9, maxScore: 10 },
        { score: 45, maxScore: 50 }
      ])
    ).toEqual({ count: 3, average: 86.7, best: 90, worst: 80 });
    expect(summarizeScores([{ score: 10, maxScore: 0 }])).toEqual({ count: 0, average: 0, best: 0, worst: 0 });
  });

  it('menghitung kelengkapan seksi A-O dan daftar yang belum terisi', () => {
    const details = {
      nik: '3524',
      street: 'Jl. Raya',
      origin_school: 'SDN 1 Majenang',
      entry_path: 'PPDB',
      registration_number: '001'
    } as StudentDetails;
    const parents: StudentParent[] = [
      { kind: 'ayah', full_name: 'Bapak', student_id: 's', nik: '', religion: '', education: '', occupation: '', income: '', is_alive: true, address: '', phone: '', guardian_relation: '' },
      { kind: 'ibu', full_name: 'Ibu', student_id: 's', nik: '', religion: '', education: '', occupation: '', income: '', is_alive: true, address: '', phone: '', guardian_relation: '' }
    ];
    const result = sectionCompleteness({
      student: { nis: '1', nisn: '2', full_name: 'Siswa', date_of_birth: '2013-01-01', gender: 'L' },
      details,
      parents,
      health: [],
      hasGrades: true,
      hasAttendance: false,
      hasAchievements: false
    });
    expect(result.filled).toBe(7);
    expect(result.total).toBe(10);
    expect(result.percent).toBe(70);
    expect(result.missing).toEqual(['B. Kesehatan', 'H. Kehadiran', 'I. Prestasi']);
  });
});
