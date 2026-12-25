import { describe, expect, it } from 'vitest';
import {
  groupScoresBySemester,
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

describe('kumpulan nilai per semester (tab Nilai Buku Induk)', () => {
  const years = [
    { id: 'y2526-1', name: '2025/2026', semester: 1 },
    { id: 'y2526-2', name: '2025/2026', semester: 2 },
    { id: 'y2627-1', name: '2026/2027', semester: 1 }
  ];
  const subjects = [
    { id: 'mtk', name: 'Matematika' },
    { id: 'bin', name: 'Bahasa Indonesia' }
  ];

  it('mengelompokkan per tahun/semester dan per mata pelajaran dengan normalisasi 0-100', () => {
    const groups = groupScoresBySemester(
      [
        { title: 'UH 1', score: 80, maxScore: 100, academicYearId: 'y2526-1', subjectId: 'mtk' },
        { title: 'UH 2', score: 9, maxScore: 10, academicYearId: 'y2526-1', subjectId: 'mtk' },
        { title: 'PAS', score: 70, maxScore: 100, academicYearId: 'y2526-1', subjectId: 'bin' },
        { title: 'UH 3', score: 45, maxScore: 50, academicYearId: 'y2526-2', subjectId: 'mtk' }
      ],
      years,
      subjects
    );
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ yearLabel: '2025/2026', semester: 1, count: 3 });
    expect(groups[0].average).toBe(80);
    const mtk = groups[0].subjects.find((s) => s.subjectName === 'Matematika');
    expect(mtk).toMatchObject({ average: 85, count: 2 });
    expect(mtk?.assessments.map((a) => a.title)).toEqual(['UH 1', 'UH 2']);
    expect(groups[1]).toMatchObject({ yearLabel: '2025/2026', semester: 2, average: 90, count: 1 });
  });

  it('baris tanpa tahun/mata pelajaran tetap tampil di kelompok terakhir', () => {
    const groups = groupScoresBySemester(
      [
        { title: 'Ulangan', score: 60, maxScore: 100 },
        { title: 'UH', score: 80, maxScore: 100, academicYearId: 'y2627-1', subjectId: 'bin' }
      ],
      years,
      subjects
    );
    expect(groups[0].yearId).toBe('y2627-1');
    expect(groups[1]).toMatchObject({ yearId: null, yearLabel: 'Tanpa tahun pelajaran', semester: null });
    expect(groups[1].subjects[0].subjectName).toBe('Tanpa mata pelajaran');
  });

  it('melewati nilai tak valid dan mengembalikan kosong bila tidak ada data', () => {
    expect(
      groupScoresBySemester(
        [
          { title: 'Kosong', score: null, maxScore: 100, academicYearId: 'y2526-1', subjectId: 'mtk' },
          { title: 'Nol', score: 10, maxScore: 0, academicYearId: 'y2526-1', subjectId: 'mtk' }
        ],
        years,
        subjects
      )
    ).toEqual([]);
    expect(groupScoresBySemester([], years, subjects)).toEqual([]);
  });
});
