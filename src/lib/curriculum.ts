import type {
  ClassRow,
  CurriculumEntry,
  CurriculumGroup,
  Profile,
  Student,
  Subject,
  TeachingAssignment
} from './types';

/**
 * Modul Kurikulum K1: struktur kurikulum per tingkat, rombel, dan beban
 * Jam Mengajar (JTM) guru. Semua hitungan murni di sini agar mudah dites;
 * JP per tugas mengajar diambil dari struktur kurikulum tahun yang sama,
 * bukan dari data penugasan baru (teaching_assignments tetap sumbernya).
 */

export const CURRICULUM_GRADES = [7, 8, 9] as const;
export const DEFAULT_CLASS_CAPACITY = 32;
/** Beban mengajar penuh guru bersertifikat: minimal 24 JP per minggu. */
export const MIN_TEACHING_JP = 24;
/** Di atas ambang ini guru dianggap kelebihan beban mengajar. */
export const MAX_TEACHING_JP = 40;

export const CURRICULUM_GROUP_LABELS: Record<CurriculumGroup, string> = {
  wajib: 'Wajib',
  pilihan: 'Pilihan',
  mulok: 'Mulok'
};

export const CURRICULUM_GROUPS: CurriculumGroup[] = ['wajib', 'pilihan', 'mulok'];

export function curriculumGroupLabel(group: string): string {
  return CURRICULUM_GROUP_LABELS[group as CurriculumGroup] ?? group;
}

export function normalizeSubjectName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export interface CurriculumTemplateRow {
  subject_name: string;
  jp_per_week: number;
  group_kind: CurriculumGroup;
}

/**
 * Template awal struktur Kurikulum Merdeka SMP (bisa dikoreksi pengguna
 * per baris setelah diterapkan). Total 36 JP wajib + 2 JP mulok contoh.
 */
export const CURRICULUM_TEMPLATE: Record<number, CurriculumTemplateRow[]> = {
  7: [
    { subject_name: 'Pendidikan Agama dan Budi Pekerti', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Pendidikan Pancasila', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Bahasa Indonesia', jp_per_week: 6, group_kind: 'wajib' },
    { subject_name: 'Matematika', jp_per_week: 5, group_kind: 'wajib' },
    { subject_name: 'Ilmu Pengetahuan Alam', jp_per_week: 4, group_kind: 'wajib' },
    { subject_name: 'Ilmu Pengetahuan Sosial', jp_per_week: 4, group_kind: 'wajib' },
    { subject_name: 'Bahasa Inggris', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Seni Budaya', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Pendidikan Jasmani, Olahraga, dan Kesehatan', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Prakarya dan Kewirausahaan', jp_per_week: 2, group_kind: 'wajib' },
    { subject_name: 'Bahasa Daerah', jp_per_week: 2, group_kind: 'mulok' }
  ],
  8: [
    { subject_name: 'Pendidikan Agama dan Budi Pekerti', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Pendidikan Pancasila', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Bahasa Indonesia', jp_per_week: 6, group_kind: 'wajib' },
    { subject_name: 'Matematika', jp_per_week: 5, group_kind: 'wajib' },
    { subject_name: 'Ilmu Pengetahuan Alam', jp_per_week: 4, group_kind: 'wajib' },
    { subject_name: 'Ilmu Pengetahuan Sosial', jp_per_week: 4, group_kind: 'wajib' },
    { subject_name: 'Bahasa Inggris', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Seni Budaya', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Pendidikan Jasmani, Olahraga, dan Kesehatan', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Prakarya dan Kewirausahaan', jp_per_week: 2, group_kind: 'wajib' },
    { subject_name: 'Bahasa Daerah', jp_per_week: 2, group_kind: 'mulok' }
  ],
  9: [
    { subject_name: 'Pendidikan Agama dan Budi Pekerti', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Pendidikan Pancasila', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Bahasa Indonesia', jp_per_week: 5, group_kind: 'wajib' },
    { subject_name: 'Matematika', jp_per_week: 5, group_kind: 'wajib' },
    { subject_name: 'Ilmu Pengetahuan Alam', jp_per_week: 5, group_kind: 'wajib' },
    { subject_name: 'Ilmu Pengetahuan Sosial', jp_per_week: 4, group_kind: 'wajib' },
    { subject_name: 'Bahasa Inggris', jp_per_week: 4, group_kind: 'wajib' },
    { subject_name: 'Seni Budaya', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Pendidikan Jasmani, Olahraga, dan Kesehatan', jp_per_week: 3, group_kind: 'wajib' },
    { subject_name: 'Prakarya dan Kewirausahaan', jp_per_week: 2, group_kind: 'wajib' },
    { subject_name: 'Bahasa Daerah', jp_per_week: 2, group_kind: 'mulok' }
  ]
};

/** Peta JP struktur untuk satu tahun pelajaran: kunci `${grade}|${subjectId|nama}`. */
export function buildJpLookup(entries: CurriculumEntry[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const entry of entries) {
    if (entry.subject_id) map.set(`${entry.grade_level}|id:${entry.subject_id}`, entry.jp_per_week);
    map.set(`${entry.grade_level}|nama:${normalizeSubjectName(entry.subject_name)}`, entry.jp_per_week);
  }
  return map;
}

/**
 * JP per minggu untuk satu penugasan mengajar, dari struktur kurikulum
 * tahun yang sama pada tingkat kelasnya. null bila struktur belum diatur
 * (dihitung 0 di rekap dan dilaporkan sebagai peringatan, bukan dikarang).
 */
export function jpForAssignment(
  assignment: TeachingAssignment,
  classesById: Map<string, ClassRow>,
  subjectsById: Map<string, Subject>,
  jpLookup: Map<string, number>
): number | null {
  const kelas = classesById.get(assignment.class_id);
  if (!kelas) return null;
  const byId = jpLookup.get(`${kelas.grade_level}|id:${assignment.subject_id}`);
  if (byId !== undefined) return byId;
  const subject = subjectsById.get(assignment.subject_id);
  if (!subject) return null;
  return jpLookup.get(`${kelas.grade_level}|nama:${normalizeSubjectName(subject.name)}`) ?? null;
}

export type TeacherLoadStatus = 'kurang' | 'cukup' | 'lebih';

export function teacherLoadStatus(totalJp: number): TeacherLoadStatus {
  if (totalJp < MIN_TEACHING_JP) return 'kurang';
  if (totalJp > MAX_TEACHING_JP) return 'lebih';
  return 'cukup';
}

export interface AssignmentJpDetail {
  assignment: TeachingAssignment;
  subjectName: string;
  className: string;
  gradeLevel: number;
  jpPerWeek: number | null;
}

export interface TeacherLoad {
  teacher: Profile;
  totalJp: number;
  status: TeacherLoadStatus;
  details: AssignmentJpDetail[];
  /** Jumlah penugasan yang JP-nya belum diatur di struktur kurikulum. */
  missingJpCount: number;
}

export interface CurriculumLoadInput {
  teachers: Profile[];
  assignments: TeachingAssignment[];
  classes: ClassRow[];
  subjects: Subject[];
  entries: CurriculumEntry[];
  academicYearId: string;
}

/** Beban JP per guru untuk satu tahun pelajaran, dari teaching_assignments. */
export function computeTeacherLoads(input: CurriculumLoadInput): TeacherLoad[] {
  const classesById = new Map(input.classes.map((item) => [item.id, item]));
  const subjectsById = new Map(input.subjects.map((item) => [item.id, item]));
  const jpLookup = buildJpLookup(input.entries.filter((e) => e.academic_year_id === input.academicYearId));
  const byTeacher = new Map<string, AssignmentJpDetail[]>();
  for (const assignment of input.assignments) {
    if (assignment.academic_year_id !== input.academicYearId || !assignment.teacher_id) continue;
    const kelas = classesById.get(assignment.class_id);
    const detail: AssignmentJpDetail = {
      assignment,
      subjectName: subjectsById.get(assignment.subject_id)?.name ?? 'Mapel tidak dikenal',
      className: kelas?.name ?? 'Kelas tidak dikenal',
      gradeLevel: kelas?.grade_level ?? 0,
      jpPerWeek: jpForAssignment(assignment, classesById, subjectsById, jpLookup)
    };
    byTeacher.set(assignment.teacher_id, [...(byTeacher.get(assignment.teacher_id) ?? []), detail]);
  }
  const loads: TeacherLoad[] = input.teachers.map((teacher) => {
    const details = (byTeacher.get(teacher.id) ?? []).sort(
      (a, b) => a.subjectName.localeCompare(b.subjectName) || a.className.localeCompare(b.className)
    );
    const totalJp = details.reduce((sum, d) => sum + (d.jpPerWeek ?? 0), 0);
    return {
      teacher,
      totalJp,
      status: teacherLoadStatus(totalJp),
      details,
      missingJpCount: details.filter((d) => d.jpPerWeek === null).length
    };
  });
  return loads.sort((a, b) => b.totalJp - a.totalJp || a.teacher.full_name.localeCompare(b.teacher.full_name));
}

export interface SubjectLoad {
  subjectId: string;
  subjectName: string;
  assignmentCount: number;
  totalJp: number;
  missingJpCount: number;
}

/** Rekap JP per mata pelajaran untuk satu tahun pelajaran. */
export function computeSubjectLoads(input: CurriculumLoadInput): SubjectLoad[] {
  const classesById = new Map(input.classes.map((item) => [item.id, item]));
  const subjectsById = new Map(input.subjects.map((item) => [item.id, item]));
  const jpLookup = buildJpLookup(input.entries.filter((e) => e.academic_year_id === input.academicYearId));
  const map = new Map<string, SubjectLoad>();
  for (const assignment of input.assignments) {
    if (assignment.academic_year_id !== input.academicYearId) continue;
    const jp = jpForAssignment(assignment, classesById, subjectsById, jpLookup);
    const row = map.get(assignment.subject_id) ?? {
      subjectId: assignment.subject_id,
      subjectName: subjectsById.get(assignment.subject_id)?.name ?? 'Mapel tidak dikenal',
      assignmentCount: 0,
      totalJp: 0,
      missingJpCount: 0
    };
    row.assignmentCount += 1;
    row.totalJp += jp ?? 0;
    if (jp === null) row.missingJpCount += 1;
    map.set(assignment.subject_id, row);
  }
  return [...map.values()].sort((a, b) => a.subjectName.localeCompare(b.subjectName));
}

export interface ClassLoad {
  totalJp: number;
  missingJpCount: number;
  assignmentCount: number;
}

/** Total JP per rombel untuk satu tahun pelajaran (kelas tanpa penugasan = 0). */
export function computeClassLoads(
  input: Omit<CurriculumLoadInput, 'teachers'>
): Map<string, ClassLoad> {
  const classesById = new Map(input.classes.map((item) => [item.id, item]));
  const subjectsById = new Map(input.subjects.map((item) => [item.id, item]));
  const jpLookup = buildJpLookup(input.entries.filter((e) => e.academic_year_id === input.academicYearId));
  const map = new Map<string, ClassLoad>();
  for (const kelas of input.classes) {
    if (kelas.academic_year_id === input.academicYearId) {
      map.set(kelas.id, { totalJp: 0, missingJpCount: 0, assignmentCount: 0 });
    }
  }
  for (const assignment of input.assignments) {
    if (assignment.academic_year_id !== input.academicYearId) continue;
    const row = map.get(assignment.class_id) ?? { totalJp: 0, missingJpCount: 0, assignmentCount: 0 };
    const jp = jpForAssignment(assignment, classesById, subjectsById, jpLookup);
    row.assignmentCount += 1;
    row.totalJp += jp ?? 0;
    if (jp === null) row.missingJpCount += 1;
    map.set(assignment.class_id, row);
  }
  return map;
}

/** Baris template yang belum ada pada tahun+tingkat terpilih, siap disisipkan. */
export function planTemplateEntries(
  existing: CurriculumEntry[],
  subjects: Subject[],
  academicYearId: string,
  gradeLevel: number
): Array<{ subject_id: string | null } & CurriculumTemplateRow & { academic_year_id: string; grade_level: number }> {
  const existingNames = new Set(
    existing
      .filter((e) => e.academic_year_id === academicYearId && e.grade_level === gradeLevel)
      .map((e) => normalizeSubjectName(e.subject_name))
  );
  const subjectByNormalized = new Map(subjects.map((s) => [normalizeSubjectName(s.name), s.id]));
  return (CURRICULUM_TEMPLATE[gradeLevel] ?? [])
    .filter((row) => !existingNames.has(normalizeSubjectName(row.subject_name)))
    .map((row, index) => ({
      academic_year_id: academicYearId,
      grade_level: gradeLevel,
      subject_id: subjectByNormalized.get(normalizeSubjectName(row.subject_name)) ?? null,
      subject_name: row.subject_name,
      jp_per_week: row.jp_per_week,
      group_kind: row.group_kind,
      sort_order: index
    }));
}

/** Kapasitas efektif rombel: nilai tersimpan, atau bawaan bila belum ditetapkan. */
export function effectiveCapacity(kelas: ClassRow): number {
  const capacity = kelas.capacity;
  return capacity !== null && capacity !== undefined && Number.isFinite(capacity) && capacity > 0
    ? capacity
    : DEFAULT_CLASS_CAPACITY;
}

export type RombelStatus = 'kosong' | 'tersedia' | 'penuh' | 'lebih';

export function rombelStatus(activeCount: number, capacity: number): RombelStatus {
  if (activeCount === 0) return 'kosong';
  if (activeCount > capacity) return 'lebih';
  if (activeCount === capacity) return 'penuh';
  return 'tersedia';
}

export interface NumberedStudent {
  student: Student;
  attendanceNumber: number;
}

/**
 * Nomor absen otomatis per rombel: urutan abjad nama siswa aktif mulai 1.
 * Urutan mengikuti nama (pola getStudents), bukan urutan input data.
 */
export function buildAttendanceNumbers(students: Student[], classId: string): NumberedStudent[] {
  return students
    .filter((s) => s.class_id === classId && s.is_active)
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'))
    .map((student, index) => ({ student, attendanceNumber: index + 1 }));
}

export function validateJpPerWeek(value: number): string | null {
  if (!Number.isInteger(value) || value < 1 || value > 40) return 'JP per minggu harus bilangan 1–40.';
  return null;
}

export function validateClassCapacity(value: number): string | null {
  if (!Number.isInteger(value) || value < 1 || value > 60) return 'Kapasitas kelas harus bilangan 1–60.';
  return null;
}
