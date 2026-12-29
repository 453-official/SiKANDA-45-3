import { buildAttendanceNumbers } from './curriculum';
import type { ClassDutyEntry, Profile, Student, TeacherDutyEntry } from './types';

/**
 * Kurikulum K3: piket guru dan piket kelas.
 * Generator roster merata adalah fungsi murni: guru dengan jumlah piket
 * paling sedikit dipilih lebih dulu, hari efektif mengikuti time_slots.
 */

export function jakartaWeekday(isoDate: string): number {
  // isoDate = YYYY-MM-DD (tanggal kalender sekolah, zona Asia/Jakarta).
  const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function datesBetween(from: string, to: string): string[] {
  if (from > to) return [];
  const out: string[] = [];
  let cursor = from;
  // Batas aman 366 hari agar rangkaian tanggal tidak tak berujung.
  for (let i = 0; i < 366 && cursor <= to; i += 1) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}

/** Hari efektif dari daftar day_of_week milik slot suatu tahun pelajaran. */
export function effectiveWeekdays(slotDays: number[]): number[] {
  return [...new Set(slotDays)].sort((a, b) => a - b);
}

export interface TeacherDutyPlan extends Omit<TeacherDutyEntry, 'id' | 'created_at' | 'updated_at'> {}

export function planTeacherDuty(input: {
  academicYearId: string;
  from: string;
  to: string;
  effectiveDays: number[];
  teachers: Profile[];
  existing: TeacherDutyEntry[];
  perDay: number;
  role?: string;
}): TeacherDutyPlan[] {
  const effective = new Set(input.effectiveDays);
  if (input.teachers.length === 0 || effective.size === 0 || input.perDay < 1) return [];
  const counts = new Map<string, number>();
  for (const t of input.teachers) counts.set(t.id, 0);
  for (const e of input.existing) {
    if (e.academic_year_id === input.academicYearId) {
      counts.set(e.teacher_id, (counts.get(e.teacher_id) ?? 0) + 1);
    }
  }
  const takenByDate = new Map<string, Set<string>>();
  for (const e of input.existing) {
    if (e.academic_year_id !== input.academicYearId) continue;
    const set = takenByDate.get(e.duty_date) ?? new Set<string>();
    set.add(e.teacher_id);
    takenByDate.set(e.duty_date, set);
  }
  const roster: TeacherDutyPlan[] = [];
  for (const date of datesBetween(input.from, input.to)) {
    if (!effective.has(jakartaWeekday(date))) continue;
    const busy = takenByDate.get(date) ?? new Set<string>();
    const candidates = input.teachers
      .filter((t) => !busy.has(t.id))
      .sort(
        (a, b) =>
          (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0) ||
          a.full_name.localeCompare(b.full_name, 'id')
      );
    for (const teacher of candidates.slice(0, input.perDay)) {
      roster.push({
        academic_year_id: input.academicYearId,
        duty_date: date,
        teacher_id: teacher.id,
        role: input.role?.trim() || 'Piket',
        note: ''
      });
      counts.set(teacher.id, (counts.get(teacher.id) ?? 0) + 1);
      busy.add(teacher.id);
    }
    takenByDate.set(date, busy);
  }
  return roster;
}

export interface ClassDutyPlan extends Omit<ClassDutyEntry, 'id' | 'created_at' | 'updated_at'> {}

/**
 * Piket kebersihan per kelas: siswa aktif diurutkan nomor absen (abjad),
 * berkelompok bergiliran sebanyak perDay per hari efektif.
 */
export function planClassDuty(input: {
  academicYearId: string;
  classId: string;
  from: string;
  to: string;
  effectiveDays: number[];
  students: Student[];
  existing: ClassDutyEntry[];
  perDay: number;
}): ClassDutyPlan[] {
  const effective = new Set(input.effectiveDays);
  const rosterStudents = buildAttendanceNumbers(input.students, input.classId).map((r) => r.student);
  if (rosterStudents.length === 0 || effective.size === 0 || input.perDay < 1) return [];
  const taken = new Set(
    input.existing
      .filter((e) => e.academic_year_id === input.academicYearId && e.class_id === input.classId)
      .map((e) => `${e.duty_date}|${e.student_id ?? e.student_name}`)
  );
  // Lanjutkan giliran setelah piket terakhir yang sudah tersimpan.
  const existingDates = input.existing
    .filter((e) => e.academic_year_id === input.academicYearId && e.class_id === input.classId)
    .map((e) => e.duty_date)
    .sort();
  let cursor = 0;
  if (existingDates.length > 0) {
    const lastDate = existingDates[existingDates.length - 1];
    const lastGroup = new Set(
      input.existing
        .filter((e) => e.duty_date === lastDate && e.class_id === input.classId)
        .map((e) => e.student_id)
    );
    const lastIndex = rosterStudents.findIndex((s) => lastGroup.has(s.id));
    if (lastIndex >= 0) cursor = (lastIndex + input.perDay) % rosterStudents.length;
  }
  const out: ClassDutyPlan[] = [];
  for (const date of datesBetween(input.from, input.to)) {
    if (!effective.has(jakartaWeekday(date))) continue;
    for (let i = 0; i < input.perDay; i += 1) {
      const student = rosterStudents[cursor % rosterStudents.length];
      cursor += 1;
      const key = `${date}|${student.id}`;
      if (taken.has(key)) continue;
      taken.add(key);
      out.push({
        academic_year_id: input.academicYearId,
        class_id: input.classId,
        duty_date: date,
        student_id: student.id,
        student_name: student.full_name,
        note: ''
      });
    }
  }
  return out;
}

/**
 * Validasi tukar dua piket guru: keduanya harus ada, gurunya berbeda,
 * dan tidak menimbulkan guru dobel pada tanggal yang sama.
 * Mengembalikan pesan penolakan (Indonesia) atau null bila tukar aman.
 */
export function validateDutySwap(
  a: TeacherDutyEntry,
  b: TeacherDutyEntry,
  all: TeacherDutyEntry[]
): string | null {
  if (a.id === b.id) return 'Pilih dua jadwal piket yang berbeda untuk ditukar.';
  if (a.teacher_id === b.teacher_id) return 'Kedua piket sudah dipegang guru yang sama.';
  const clashA = all.find(
    (e) => e.id !== a.id && e.id !== b.id && e.duty_date === a.duty_date && e.teacher_id === b.teacher_id
  );
  if (clashA) return 'Penukaran ditolak: guru tujuan sudah piket pada tanggal yang sama.';
  const clashB = all.find(
    (e) => e.id !== a.id && e.id !== b.id && e.duty_date === b.duty_date && e.teacher_id === a.teacher_id
  );
  if (clashB) return 'Penukaran ditolak: guru asal sudah piket pada tanggal tujuan.';
  return null;
}

export function countTeacherDuty(entries: TeacherDutyEntry[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const e of entries) map.set(e.teacher_id, (map.get(e.teacher_id) ?? 0) + 1);
  return map;
}
