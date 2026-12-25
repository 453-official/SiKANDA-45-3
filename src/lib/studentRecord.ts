/**
 * Buku Induk Peserta Didik: tipe data, agregasi dari modul yang sudah ada
 * (nilai, kehadiran, prestasi, mutasi), dan status kelengkapan seksi.
 */

export interface StudentDetails {
  student_id: string;
  nickname: string;
  nik: string;
  kk_number: string;
  birth_cert_number: string;
  religion: string;
  citizenship: string;
  child_order: number | null;
  siblings_count: number | null;
  child_status: 'kandung' | 'yatim' | 'piatu' | 'yatim piatu' | 'angkat';
  daily_language: string;
  blood_type: string;
  illness_history: string;
  special_needs: string;
  street: string;
  rt: string;
  rw: string;
  village: string;
  district: string;
  regency: string;
  province: string;
  postal_code: string;
  phone: string;
  email: string;
  transportation: string;
  distance_km: number | null;
  entry_path: string;
  registration_number: string;
  registration_date: string | null;
  origin_school: string;
  origin_school_address: string;
  origin_school_year: string;
  origin_ijazah: string;
  origin_average: number | null;
}

export type ParentKind = 'ayah' | 'ibu' | 'wali';

export interface StudentParent {
  id?: string;
  student_id: string;
  kind: ParentKind;
  full_name: string;
  nik: string;
  religion: string;
  education: string;
  occupation: string;
  income: string;
  is_alive: boolean;
  address: string;
  phone: string;
  guardian_relation: string;
}

export interface StudentHealthCheck {
  id?: string;
  student_id: string;
  academic_year_id: string | null;
  weight_kg: number | null;
  height_cm: number | null;
  nutrition_status: string;
  immunization: string;
  illness: string;
  special_needs: string;
  vision: string;
  hearing: string;
  dental: string;
  uks_note: string;
}

export interface AttendanceSummary {
  present: number;
  late: number;
  absent: number;
  sick: number;
  excused: number;
  total: number;
  /** Persentase hadir (hadir + terlambat) dari total, 0 bila kosong. */
  attendanceRate: number;
}

export interface ScoreSummary {
  count: number;
  average: number;
  best: number;
  worst: number;
}

export interface SectionCompleteness {
  filled: number;
  total: number;
  percent: number;
  missing: string[];
}

/** Ringkasan kehadiran per status dari catatan presensi. */
export function summarizeAttendance(
  rows: Array<{ status: 'present' | 'late' | 'absent' | 'sick' | 'excused' }>
): AttendanceSummary {
  const summary: AttendanceSummary = { present: 0, late: 0, absent: 0, sick: 0, excused: 0, total: rows.length, attendanceRate: 0 };
  for (const row of rows) summary[row.status] += 1;
  const attended = summary.present + summary.late;
  summary.attendanceRate = rows.length ? Math.round((attended / rows.length) * 1000) / 10 : 0;
  return summary;
}

/** Ringkasan nilai (angka bulat satu desimal) dari nilai yang sudah ternormalisasi 0-100. */
export function summarizeScores(rows: Array<{ score: number; maxScore: number }>): ScoreSummary {
  const normalized = rows
    .filter((row) => Number.isFinite(row.score) && row.maxScore > 0)
    .map((row) => Math.max(0, Math.min(100, (row.score / row.maxScore) * 100)));
  if (!normalized.length) return { count: 0, average: 0, best: 0, worst: 0 };
  const round = (value: number) => Math.round(value * 10) / 10;
  const total = normalized.reduce((sum, value) => sum + value, 0);
  return {
    count: normalized.length,
    average: round(total / normalized.length),
    best: round(Math.max(...normalized)),
    worst: round(Math.min(...normalized))
  };
}

export interface SemesterScoreInput {
  title: string;
  score: number | null;
  maxScore: number;
  academicYearId?: string | null;
  subjectId?: string | null;
}

export interface SemesterAssessmentDetail {
  title: string;
  score: number;
  maxScore: number;
  normalized: number;
}

export interface SemesterSubjectScore {
  subjectId: string | null;
  subjectName: string;
  average: number;
  count: number;
  assessments: SemesterAssessmentDetail[];
}

export interface SemesterScoreGroup {
  yearId: string | null;
  yearLabel: string;
  semester: number | null;
  subjects: SemesterSubjectScore[];
  average: number;
  count: number;
}

/**
 * Kumpulan nilai per tahun pelajaran/semester dan per mata pelajaran
 * untuk tab Nilai Buku Induk. Nilai dinormalisasi ke skala 100 seperti
 * ringkasan keseluruhan; baris tak valid dilewati.
 */
export function groupScoresBySemester(
  rows: SemesterScoreInput[],
  years: Array<{ id: string; name: string; semester: number }>,
  subjects: Array<{ id: string; name: string }>
): SemesterScoreGroup[] {
  const round = (value: number) => Math.round(value * 10) / 10;
  const yearById = new Map(years.map((y) => [y.id, y]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  interface Acc {
    normalizedList: number[];
    subjects: Map<string, { subjectId: string | null; subjectName: string; list: SemesterAssessmentDetail[] }>;
  }
  const byYear = new Map<string, Acc>();
  for (const row of rows) {
    if (row.score === null || !Number.isFinite(row.score) || !(row.maxScore > 0)) continue;
    const normalized = Math.max(0, Math.min(100, (row.score / row.maxScore) * 100));
    const yearKey = row.academicYearId ?? '';
    let acc = byYear.get(yearKey);
    if (!acc) {
      acc = { normalizedList: [], subjects: new Map() };
      byYear.set(yearKey, acc);
    }
    acc.normalizedList.push(normalized);
    const subjectKey = row.subjectId ?? '';
    let subj = acc.subjects.get(subjectKey);
    if (!subj) {
      subj = {
        subjectId: row.subjectId ?? null,
        subjectName: subjectById.get(row.subjectId ?? '')?.name ?? 'Tanpa mata pelajaran',
        list: []
      };
      acc.subjects.set(subjectKey, subj);
    }
    subj.list.push({ title: row.title, score: row.score, maxScore: row.maxScore, normalized: round(normalized) });
  }
  const groups: SemesterScoreGroup[] = [];
  for (const [yearKey, acc] of byYear.entries()) {
    const year = yearKey ? yearById.get(yearKey) : undefined;
    const subjectRows: SemesterSubjectScore[] = [...acc.subjects.values()]
      .map((s) => ({
        subjectId: s.subjectId,
        subjectName: s.subjectName,
        average: round(s.list.reduce((a, b) => a + b.normalized, 0) / s.list.length),
        count: s.list.length,
        assessments: s.list
      }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
    groups.push({
      yearId: yearKey || null,
      yearLabel: year?.name ?? 'Tanpa tahun pelajaran',
      semester: year?.semester ?? null,
      subjects: subjectRows,
      average: round(acc.normalizedList.reduce((a, b) => a + b, 0) / acc.normalizedList.length),
      count: acc.normalizedList.length
    });
  }
  groups.sort((a, b) => {
    if (a.yearId === null && b.yearId !== null) return 1;
    if (b.yearId === null && a.yearId !== null) return -1;
    const byName = a.yearLabel.localeCompare(b.yearLabel);
    if (byName !== 0) return byName;
    return (a.semester ?? 0) - (b.semester ?? 0);
  });
  return groups;
}

/** Seksi A-O: mana yang sudah terisi untuk satu siswa. */
export function sectionCompleteness(input: {
  student: { nis: string | null; nisn: string | null; full_name: string; date_of_birth: string | null; gender: string | null };
  details: StudentDetails | null;
  parents: StudentParent[];
  health: StudentHealthCheck[];
  hasGrades: boolean;
  hasAttendance: boolean;
  hasAchievements: boolean;
}): SectionCompleteness {
  const { student, details, parents, health } = input;
  const hasParent = (kind: ParentKind) => parents.some((parent) => parent.kind === kind && parent.full_name.trim().length > 0);
  const checks: Array<[string, boolean]> = [
    ['A. Identitas', Boolean(student.full_name && student.nis && student.nisn && student.date_of_birth && details?.nik && details?.street)],
    ['B. Kesehatan', health.some((row) => row.weight_kg !== null || row.height_cm !== null || row.uks_note)],
    ['C. Orang tua & wali', hasParent('ayah') && hasParent('ibu')],
    ['D. Pendidikan asal', Boolean(details?.origin_school)],
    ['E. Riwayat masuk', Boolean(details?.entry_path || details?.registration_number)],
    ['F. Riwayat kelas', Boolean(student.gender)],
    ['G. Nilai', input.hasGrades],
    ['H. Kehadiran', input.hasAttendance],
    ['I. Prestasi', input.hasAchievements],
    ['M. Mutasi', true]
  ];
  const filled = checks.filter(([, ok]) => ok).length;
  return {
    filled,
    total: checks.length,
    percent: Math.round((filled / checks.length) * 100),
    missing: checks.filter(([, ok]) => !ok).map(([label]) => label)
  };
}
