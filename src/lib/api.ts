import { FunctionsHttpError } from '@supabase/supabase-js';
import { errorMessage, requireSupabase } from './supabase';
import { enqueueDriveMirror } from './googleDrive';
import { siasFolderFor } from './driveTaxonomy';
import { dbShape, mapAcademicYearRow, mapClassRow, mapProfileRow, mapStudentRow } from './sharedDb';
import type {
  AcademicYear,
  Activity,
  ActivityAttendance,
  ActivityAdminDocument,
  ActivityAgenda,
  ActivityAttendanceStatus,
  ActivityBudgetItem,
  ActivityCommitteeMember,
  ActivityLegalReference,
  ActivityKind,
  ActivityParticipant,
  Assessment,
  AssessmentKind,
  AssessmentScore,
  AttendanceRecord,
  Exam,
  ExamKind,
  ExamParticipant,
  ExamSchedule,
  AttendanceSchedule,
  AttendanceSource,
  AttendanceStatus,
  CertificateBatch,
  CertificateRow,
  ClassRow,
  CurriculumEntry,
  CurriculumGroup,
  Device,
  LegalReference,
  Profile,
  QrCodeRow,
  SchoolSettings,
  SchoolSettingsInput,
  SessionType,
  Student,
  StudentAchievementRow,
  StudentGroupMemberRow,
  StudentGroupRow,
  Subject,
  TeacherConstraint,
  TeacherConstraintKind,
  TeacherSubject,
  ClassDutyEntry,
  TeacherDutyEntry,
  TeachingAssignment,
  TimeSlot,
  TimeSlotKind,
  TimetableEntry
} from './types';

async function unwrap<T>(query: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return data as T;
}

export async function getAcademicYears(): Promise<AcademicYear[]> {
  const shape = await dbShape();
  const rows = await unwrap<Array<Record<string, unknown>>>(
    requireSupabase().from('academic_years').select('*').order(shape === 'shared' ? 'label' : 'name', { ascending: false })
  );
  return rows.map(mapAcademicYearRow);
}

export async function getClasses(): Promise<ClassRow[]> {
  const rows = await unwrap<Array<Record<string, unknown>>>(
    requireSupabase().from('classes').select('*').order('name', { ascending: true })
  );
  return rows.map(mapClassRow);
}

export async function getStudents(): Promise<Student[]> {
  const shape = await dbShape();
  const rows = await unwrap<Array<Record<string, unknown>>>(
    requireSupabase().from('students').select('*').order(shape === 'shared' ? 'name' : 'full_name', { ascending: true })
  );
  return rows.map(mapStudentRow);
}

export async function getTeachers(): Promise<Profile[]> {
  // Kedua skema: ambil profil lalu saring peran setara guru di sisi klien
  // (nilai enum role portal tidak mengenal 'teacher').
  const rows = await unwrap<Array<Record<string, unknown>>>(
    requireSupabase().from('profiles').select('*')
  );
  return rows
    .map(mapProfileRow)
    .filter((p) => p.role === 'teacher')
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export async function getQrCodes(): Promise<QrCodeRow[]> {
  return unwrap<QrCodeRow[]>(
    requireSupabase().from('student_qr_codes').select('*').order('issued_at', { ascending: false })
  );
}

export async function getCertificates(): Promise<CertificateRow[]> {
  return unwrap<CertificateRow[]>(
    requireSupabase().from('certificates').select('*').order('created_at', { ascending: false })
  );
}

export async function createCertificate(input: {
  student_id: string;
  number: string;
  achievement: string;
  issued_on: string;
  payload: Record<string, unknown>;
}): Promise<CertificateRow> {
  return unwrap<CertificateRow>(
    requireSupabase().from('certificates').insert(input).select('*').single()
  );
}

export async function getCertificateBatches(): Promise<CertificateBatch[]> {
  return unwrap<CertificateBatch[]>(
    requireSupabase()
      .from('certificate_batches')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
  );
}

export async function createCertificateBatch(input: {
  title: string;
  templateName: string;
  count: number;
  createdBy: string | null;
}): Promise<{ id: string }> {
  return unwrap<{ id: string }>(
    requireSupabase()
      .from('certificate_batches')
      .insert({
        title: input.title,
        template_name: input.templateName,
        count: input.count,
        created_by: input.createdBy
      })
      .select('id')
      .single()
  );
}

export async function createCertificatesBulk(
  rows: Array<{
    student_id: string;
    number: string;
    achievement: string;
    issued_on: string;
    payload: Record<string, unknown>;
    batch_id: string;
  }>
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await requireSupabase().from('certificates').insert(rows);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteCertificate(id: string): Promise<void> {
  const { error } = await requireSupabase().from('certificates').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getStudentAchievements(): Promise<StudentAchievementRow[]> {
  return unwrap<StudentAchievementRow[]>(
    requireSupabase().from('student_achievements').select('*').order('achieved_on', { ascending: false })
  );
}

export async function createStudentAchievement(input: {
  student_id: string;
  title: string;
  description: string;
  level: string;
  issuer: string;
  achieved_on: string;
}): Promise<StudentAchievementRow> {
  return unwrap<StudentAchievementRow>(
    requireSupabase().from('student_achievements').insert(input).select('*').single()
  );
}

export async function deleteStudentAchievement(id: string): Promise<void> {
  const { error } = await requireSupabase().from('student_achievements').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getStudentGroups(): Promise<{
  groups: StudentGroupRow[];
  members: StudentGroupMemberRow[];
}> {
  const [groups, members] = await Promise.all([
    unwrap<StudentGroupRow[]>(
      requireSupabase().from('student_groups').select('*').order('name', { ascending: true })
    ),
    unwrap<StudentGroupMemberRow[]>(
      requireSupabase().from('student_group_members').select('*').order('created_at', { ascending: true })
    )
  ]);
  return { groups, members };
}

export async function createStudentGroup(input: {
  name: string;
  description: string;
}): Promise<StudentGroupRow> {
  return unwrap<StudentGroupRow>(
    requireSupabase().from('student_groups').insert(input).select('*').single()
  );
}

export async function updateStudentGroup(
  id: string,
  input: { name?: string; description?: string }
): Promise<StudentGroupRow> {
  return unwrap<StudentGroupRow>(
    requireSupabase().from('student_groups').update(input).eq('id', id).select('*').single()
  );
}

export async function deleteStudentGroup(id: string): Promise<void> {
  const { error } = await requireSupabase().from('student_groups').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function addGroupMember(groupId: string, studentId: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('student_group_members')
    .upsert({ group_id: groupId, student_id: studentId }, { onConflict: 'group_id,student_id', ignoreDuplicates: true });
  if (error) throw new Error(errorMessage(error));
}

export async function removeGroupMember(groupId: string, studentId: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('student_group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('student_id', studentId);
  if (error) throw new Error(errorMessage(error));
}

export async function getSchedules(date: string): Promise<AttendanceSchedule[]> {
  return unwrap<AttendanceSchedule[]>(
    requireSupabase()
      .from('attendance_schedules')
      .select('*')
      .eq('attendance_date', date)
      .order('expected_at', { ascending: true })
  );
}

export interface AttendanceScheduleInput {
  academic_year_id: string;
  class_id: string;
  attendance_date: string;
  session_type: SessionType;
  expected_at: string;
  late_threshold_at: string | null;
  is_active: boolean;
}

export async function createSchedule(input: AttendanceScheduleInput): Promise<AttendanceSchedule> {
  return unwrap<AttendanceSchedule>(
    requireSupabase().from('attendance_schedules').insert(input).select().single()
  );
}

export async function deleteSchedule(id: string): Promise<void> {
  const { error } = await requireSupabase().from('attendance_schedules').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export interface RecordFilter {
  sessionType?: SessionType;
  from?: string;
  to?: string;
  limit?: number;
}

export async function getRecords(filter: RecordFilter = {}): Promise<AttendanceRecord[]> {
  let query = requireSupabase()
    .from('attendance_records')
    .select('*')
    .order('recorded_at', { ascending: false })
    .limit(filter.limit ?? 500);
  if (filter.sessionType) query = query.eq('session_type', filter.sessionType);
  if (filter.from) query = query.gte('recorded_at', `${filter.from}T00:00:00+07:00`);
  if (filter.to) query = query.lt('recorded_at', `${filter.to}T00:00:00+07:00`);
  return unwrap<AttendanceRecord[]>(query);
}

/** Riwayat presensi (catatan attendance_records) milik satu siswa. */
export async function getStudentAttendanceRecords(studentId: string): Promise<AttendanceRecord[]> {
  return unwrap<AttendanceRecord[]>(
    requireSupabase()
      .from('attendance_records')
      .select('*')
      .eq('student_id', studentId)
      .order('recorded_at', { ascending: false })
      .limit(500)
  );
}

export async function getDevices(): Promise<Device[]> {
  return unwrap<Device[]>(requireSupabase().from('devices').select('*').order('created_at'));
}

export async function countRows(table: 'students' | 'profiles' | 'classes' | 'academic_years' | 'attendance_records'): Promise<number> {
  const { count, error } = await requireSupabase()
    .from(table)
    .select('id', { count: 'exact', head: true });
  if (error) throw new Error(errorMessage(error));
  return count ?? 0;
}

async function maybeOne<T>(query: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return data as T | null;
}

function nextDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

/** Kartu QR aktif dicari dari payload yang berhasil dipindai. */
export async function getQrCodeByPayload(payload: string): Promise<QrCodeRow | null> {
  return maybeOne<QrCodeRow>(
    requireSupabase().from('student_qr_codes').select('*').eq('payload', payload).maybeSingle()
  );
}

export async function getStudentById(id: string): Promise<Student | null> {
  const row = await maybeOne<Record<string, unknown>>(
    requireSupabase().from('students').select('*').eq('id', id).maybeSingle()
  );
  return row ? mapStudentRow(row) : null;
}

/** Barcode 1D biasanya berisi NIS/NISN, bukan payload QR. Utamakan NISN (identitas utama). */
export async function getStudentByNisOrNisn(value: string): Promise<Student | null> {
  const byNisn = await maybeOne<Record<string, unknown>>(
    requireSupabase().from('students').select('*').eq('nisn', value).maybeSingle()
  );
  if (byNisn) return mapStudentRow(byNisn);
  const byNis = await maybeOne<Record<string, unknown>>(
    requireSupabase().from('students').select('*').eq('nis', value).maybeSingle()
  );
  return byNis ? mapStudentRow(byNis) : null;
}

/** Kartu aktif terbaru milik siswa, dipakai bila barcode berisi NIS/NISN. */
export async function getActiveQrCodeByStudentId(studentId: string): Promise<QrCodeRow | null> {
  return maybeOne<QrCodeRow>(
    requireSupabase()
      .from('student_qr_codes')
      .select('*')
      .eq('student_id', studentId)
      .eq('is_active', true)
      .is('revoked_at', null)
      .order('issued_at', { ascending: false })
      .limit(1)
      .maybeSingle()
  );
}

export async function getScheduleForSession(
  date: string,
  classId: string,
  sessionType: SessionType
): Promise<AttendanceSchedule | null> {
  return maybeOne<AttendanceSchedule>(
    requireSupabase()
      .from('attendance_schedules')
      .select('*')
      .eq('attendance_date', date)
      .eq('class_id', classId)
      .eq('session_type', sessionType)
      .eq('is_active', true)
      .maybeSingle()
  );
}

export interface RecordLookup {
  studentId: string;
  sessionType: SessionType;
  date: string;
  scheduleId?: string | null;
}

/** Mencegah presensi ganda dalam satu hari WIB untuk siswa dan sesi yang sama. */
export async function findAttendanceRecord(lookup: RecordLookup): Promise<AttendanceRecord | null> {
  // Rentang tanggal dipakai agar duplikat tetap terdeteksi walau jadwal dibuat setelah pemindaian.
  const query = requireSupabase()
    .from('attendance_records')
    .select('*')
    .eq('student_id', lookup.studentId)
    .eq('session_type', lookup.sessionType)
    .gte('recorded_at', `${lookup.date}T00:00:00+07:00`)
    .lt('recorded_at', `${nextDate(lookup.date)}T00:00:00+07:00`);
  return maybeOne<AttendanceRecord>(query.limit(1).maybeSingle());
}

export interface AttendanceRecordInput {
  student_id: string;
  schedule_id: string | null;
  qr_code_id: string | null;
  session_type: SessionType;
  status: AttendanceStatus;
  source: AttendanceSource;
  sync_id: string | null;
  created_by: string;
  recorded_at: string;
  notes?: string | null;
}

/** Satu-satunya jalur tulis presensi dari klien; RLS memeriksa created_by = auth.uid(). */
export async function updateAttendanceRecordStatus(
  recordId: string,
  status: AttendanceStatus
): Promise<AttendanceRecord> {
  const { data, error } = await requireSupabase()
    .from('attendance_records')
    .update({ status })
    .eq('id', recordId)
    .select()
    .single();
  if (error) {
    const failure = new Error(errorMessage(error)) as Error & { code?: string };
    failure.code = error.code;
    throw failure;
  }
  return data as AttendanceRecord;
}

export async function insertAttendanceRecord(input: AttendanceRecordInput): Promise<AttendanceRecord> {
  const { data, error } = await requireSupabase()
    .from('attendance_records')
    .insert(input)
    .select()
    .single();
  if (error) {
    const failure = new Error(errorMessage(error)) as Error & { code?: string };
    failure.code = error.code;
    throw failure;
  }
  return data as AttendanceRecord;
}

export interface TeacherAccountInput {
  email: string;
  fullName: string;
  password: string;
}

/** Membuat akun guru lewat Edge Function yang memakai service_role di server. */
export async function createTeacherAccount(input: TeacherAccountInput): Promise<{ id: string }> {
  // Di database bersama, akun dikelola di portal — Edge Function lama tidak dipakai.
  if ((await dbShape()) === 'shared') {
    throw new Error('Akun guru dikelola di Portal SMP 45 3 (Admin → Manajemen Pengguna).');
  }
  const { data, error } = await requireSupabase().functions.invoke('create-teacher', {
    body: {
      email: input.email,
      full_name: input.fullName,
      password: input.password
    }
  });

  if (error) {
    if (error instanceof FunctionsHttpError) {
      const details = await error.context.json().catch(() => null) as { error?: string } | null;
      if (details?.error) throw new Error(details.error);
    }
    throw new Error(errorMessage(error));
  }
  return data as { id: string };
}

export async function getSchoolSettings(): Promise<SchoolSettings | null> {
  return maybeOne<SchoolSettings>(
    requireSupabase().from('school_settings').select('*').eq('id', 'main').maybeSingle()
  );
}

export async function saveSchoolSettings(input: SchoolSettingsInput): Promise<SchoolSettings> {
  return unwrap<SchoolSettings>(
    requireSupabase()
      .from('school_settings')
      .upsert({ id: 'main', ...input }, { onConflict: 'id' })
      .select()
      .single()
  );
}

// ---------------------------------------------------------------------------
// Akademik & penilaian
// ---------------------------------------------------------------------------

export async function getSubjects(): Promise<Subject[]> {
  return unwrap<Subject[]>(requireSupabase().from('subjects').select('*').order('name', { ascending: true }));
}

export async function createSubject(input: { name: string; code?: string }): Promise<Subject> {
  return unwrap<Subject>(
    requireSupabase()
      .from('subjects')
      .insert({ name: input.name.trim(), code: (input.code ?? '').trim() })
      .select()
      .single()
  );
}

export async function updateSubject(id: string, input: { name: string; code?: string }): Promise<Subject> {
  return unwrap<Subject>(
    requireSupabase()
      .from('subjects')
      .update({ name: input.name.trim(), code: (input.code ?? '').trim() })
      .eq('id', id)
      .select()
      .single()
  );
}

export async function deleteSubject(id: string): Promise<void> {
  const { error } = await requireSupabase().from('subjects').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getTeachingAssignments(): Promise<TeachingAssignment[]> {
  return unwrap<TeachingAssignment[]>(
    requireSupabase().from('teaching_assignments').select('*').order('created_at', { ascending: true })
  );
}

export async function saveTeachingAssignment(input: {
  id?: string;
  subject_id: string;
  class_id: string;
  academic_year_id: string;
  teacher_id: string | null;
}): Promise<TeachingAssignment> {
  const payload = {
    subject_id: input.subject_id,
    class_id: input.class_id,
    academic_year_id: input.academic_year_id,
    teacher_id: input.teacher_id
  };
  const query = input.id
    ? requireSupabase().from('teaching_assignments').update(payload).eq('id', input.id)
    : requireSupabase().from('teaching_assignments').insert(payload);
  return unwrap<TeachingAssignment>(query.select().single());
}

export async function deleteTeachingAssignment(id: string): Promise<void> {
  const { error } = await requireSupabase().from('teaching_assignments').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Kurikulum K1: struktur kurikulum & rombel
// ---------------------------------------------------------------------------

export interface CurriculumEntryInput {
  academic_year_id: string;
  grade_level: number;
  subject_id: string | null;
  subject_name: string;
  jp_per_week: number;
  group_kind: CurriculumGroup;
  sort_order?: number;
  note?: string;
}

export async function getCurriculumEntries(): Promise<CurriculumEntry[]> {
  return unwrap<CurriculumEntry[]>(
    requireSupabase()
      .from('curriculum_structure_entries')
      .select('*')
      .order('grade_level', { ascending: true })
      .order('sort_order', { ascending: true })
  );
}

export async function createCurriculumEntry(input: CurriculumEntryInput): Promise<CurriculumEntry> {
  return unwrap<CurriculumEntry>(
    requireSupabase()
      .from('curriculum_structure_entries')
      .insert({ ...input, subject_name: input.subject_name.trim(), note: input.note ?? '', sort_order: input.sort_order ?? 0 })
      .select()
      .single()
  );
}

export async function updateCurriculumEntry(id: string, input: CurriculumEntryInput): Promise<CurriculumEntry> {
  return unwrap<CurriculumEntry>(
    requireSupabase()
      .from('curriculum_structure_entries')
      .update({ ...input, subject_name: input.subject_name.trim(), note: input.note ?? '', sort_order: input.sort_order ?? 0 })
      .eq('id', id)
      .select()
      .single()
  );
}

export async function deleteCurriculumEntry(id: string): Promise<void> {
  const { error } = await requireSupabase().from('curriculum_structure_entries').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

/** Sisipkan baris-baris baru (hasil planTemplateEntries); baris lama tidak ditimpa. */
export async function insertCurriculumEntries(
  rows: Array<CurriculumEntryInput>
): Promise<number> {
  if (rows.length === 0) return 0;
  const { error } = await requireSupabase().from('curriculum_structure_entries').insert(rows);
  if (error) throw new Error(errorMessage(error));
  return rows.length;
}

/** Ubah kapasitas dan/atau wali kelas satu rombel (classes.homeroom_teacher_id tetap sumbernya). */
export async function updateClassRombel(
  id: string,
  input: { capacity: number; homeroom_teacher_id: string | null }
): Promise<void> {
  const { error } = await requireSupabase()
    .from('classes')
    .update({ capacity: input.capacity, homeroom_teacher_id: input.homeroom_teacher_id })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

/** Kewenangan mapel per guru (dipakai Kurikulum & penjadwalan). */
export async function getTeacherSubjects(): Promise<TeacherSubject[]> {
  return unwrap<TeacherSubject[]>(
    requireSupabase().from('teacher_subjects').select('*').order('created_at', { ascending: true })
  );
}

/** Ganti seluruh kewenangan mapel satu guru dengan daftar mapel terpilih. */
export async function saveTeacherSubjects(teacherId: string, subjectIds: string[]): Promise<void> {
  const client = requireSupabase();
  const unique = [...new Set(subjectIds)];
  const { error: deleteError } = await client.from('teacher_subjects').delete().eq('teacher_id', teacherId);
  if (deleteError) throw new Error(errorMessage(deleteError));
  if (unique.length === 0) return;
  const { error: insertError } = await client
    .from('teacher_subjects')
    .insert(unique.map((subject_id) => ({ teacher_id: teacherId, subject_id })));
  if (insertError) throw new Error(errorMessage(insertError));
}

// ---------------------------------------------------------------------------
// Kurikulum K2: slot waktu, isi jadwal, dan kendala guru
// ---------------------------------------------------------------------------

export async function getTimeSlots(): Promise<TimeSlot[]> {
  return unwrap<TimeSlot[]>(
    requireSupabase()
      .from('time_slots')
      .select('*')
      .order('day_of_week', { ascending: true })
      .order('period_number', { ascending: true })
  );
}

export async function createTimeSlot(input: {
  academic_year_id: string;
  day_of_week: number;
  period_number: number;
  starts_at: string;
  ends_at: string;
  kind: TimeSlotKind;
  label: string;
}): Promise<TimeSlot> {
  return unwrap<TimeSlot>(
    requireSupabase()
      .from('time_slots')
      .insert({ ...input, label: input.label.trim() })
      .select()
      .single()
  );
}

export async function updateTimeSlot(
  id: string,
  input: Partial<{ starts_at: string; ends_at: string; kind: TimeSlotKind; label: string; is_active: boolean }>
): Promise<TimeSlot> {
  return unwrap<TimeSlot>(
    requireSupabase()
      .from('time_slots')
      .update(input.label !== undefined ? { ...input, label: input.label.trim() } : input)
      .eq('id', id)
      .select()
      .single()
  );
}

export async function deleteTimeSlot(id: string): Promise<void> {
  const { error } = await requireSupabase().from('time_slots').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

/** Sisipkan banyak slot sekaligus (template bawaan). */
export async function insertTimeSlots(rows: Array<{
  academic_year_id: string;
  day_of_week: number;
  period_number: number;
  starts_at: string;
  ends_at: string;
  kind: TimeSlotKind;
  label: string;
}>): Promise<number> {
  if (rows.length === 0) return 0;
  const { error } = await requireSupabase().from('time_slots').insert(rows);
  if (error) throw new Error(errorMessage(error));
  return rows.length;
}

export async function getTimetableEntries(): Promise<TimetableEntry[]> {
  return unwrap<TimetableEntry[]>(requireSupabase().from('timetable_entries').select('*'));
}

export async function createTimetableEntry(input: {
  academic_year_id: string;
  time_slot_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string | null;
  teaching_assignment_id: string | null;
}): Promise<TimetableEntry> {
  return unwrap<TimetableEntry>(
    requireSupabase().from('timetable_entries').insert(input).select().single()
  );
}

export async function updateTimetableEntry(
  id: string,
  input: {
    subject_id: string;
    teacher_id: string | null;
    teaching_assignment_id: string | null;
  }
): Promise<TimetableEntry> {
  return unwrap<TimetableEntry>(
    requireSupabase().from('timetable_entries').update(input).eq('id', id).select().single()
  );
}

export async function deleteTimetableEntry(id: string): Promise<void> {
  const { error } = await requireSupabase().from('timetable_entries').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteTimetableEntriesForYear(academicYearId: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('timetable_entries')
    .delete()
    .eq('academic_year_id', academicYearId);
  if (error) throw new Error(errorMessage(error));
}

/** Sisipkan hasil generator sekaligus (satu tahun pelajaran). */
export async function insertTimetableEntries(
  academicYearId: string,
  rows: Array<{
    time_slot_id: string;
    class_id: string;
    subject_id: string;
    teacher_id: string | null;
    teaching_assignment_id: string | null;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  const { error } = await requireSupabase()
    .from('timetable_entries')
    .insert(rows.map((row) => ({ ...row, academic_year_id: academicYearId })));
  if (error) throw new Error(errorMessage(error));
  return rows.length;
}

// ---------------------------------------------------------------------------
// Kurikulum K3: piket guru & piket kelas
// ---------------------------------------------------------------------------

export async function getTeacherDutyEntries(): Promise<TeacherDutyEntry[]> {
  return unwrap<TeacherDutyEntry[]>(
    requireSupabase()
      .from('teacher_duty_entries')
      .select('*')
      .order('duty_date', { ascending: true })
  );
}

export async function insertTeacherDutyEntries(
  rows: Array<{ academic_year_id: string; duty_date: string; teacher_id: string; role: string; note: string }>
): Promise<number> {
  if (rows.length === 0) return 0;
  const { error } = await requireSupabase().from('teacher_duty_entries').insert(rows);
  if (error) throw new Error(errorMessage(error));
  return rows.length;
}

export async function updateTeacherDutyEntry(
  id: string,
  input: { teacher_id: string; role?: string; note?: string }
): Promise<void> {
  const { error } = await requireSupabase().from('teacher_duty_entries').update(input).eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteTeacherDutyEntry(id: string): Promise<void> {
  const { error } = await requireSupabase().from('teacher_duty_entries').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getClassDutyEntries(): Promise<ClassDutyEntry[]> {
  return unwrap<ClassDutyEntry[]>(
    requireSupabase()
      .from('class_duty_entries')
      .select('*')
      .order('duty_date', { ascending: true })
  );
}

export async function insertClassDutyEntries(
  rows: Array<{
    academic_year_id: string;
    class_id: string;
    duty_date: string;
    student_id: string | null;
    student_name: string;
    note: string;
  }>
): Promise<number> {
  if (rows.length === 0) return 0;
  const { error } = await requireSupabase().from('class_duty_entries').insert(rows);
  if (error) throw new Error(errorMessage(error));
  return rows.length;
}

export async function deleteClassDutyEntriesForClass(academicYearId: string, classId: string): Promise<void> {
  const { error } = await requireSupabase()
    .from('class_duty_entries')
    .delete()
    .eq('academic_year_id', academicYearId)
    .eq('class_id', classId);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteClassDutyEntry(id: string): Promise<void> {
  const { error } = await requireSupabase().from('class_duty_entries').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getTeacherConstraints(): Promise<TeacherConstraint[]> {
  return unwrap<TeacherConstraint[]>(
    requireSupabase().from('teacher_timetable_constraints').select('*').order('created_at', { ascending: true })
  );
}

export async function createTeacherConstraint(input: {
  academic_year_id: string;
  teacher_id: string;
  day_of_week: number | null;
  kind: TeacherConstraintKind;
  value: number | null;
}): Promise<TeacherConstraint> {
  return unwrap<TeacherConstraint>(
    requireSupabase().from('teacher_timetable_constraints').insert(input).select().single()
  );
}

export async function deleteTeacherConstraint(id: string): Promise<void> {
  const { error } = await requireSupabase().from('teacher_timetable_constraints').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

/** Pindah kelas massal lewat RPC (hanya mengubah class_id siswa aktif). */
export async function moveStudentsToClass(studentIds: string[], classId: string): Promise<number> {
  const { data, error } = await requireSupabase().rpc('move_students_to_class', {
    p_student_ids: studentIds,
    p_class_id: classId
  });
  if (error) throw new Error(errorMessage(error));
  return Number(data ?? 0);
}

export async function getAssessments(filter: {
  classId?: string;
  subjectId?: string;
  academicYearId?: string;
} = {}): Promise<Assessment[]> {
  let query = requireSupabase().from('assessments').select('*').order('assessed_on', { ascending: false });
  if (filter.classId) query = query.eq('class_id', filter.classId);
  if (filter.subjectId) query = query.eq('subject_id', filter.subjectId);
  if (filter.academicYearId) query = query.eq('academic_year_id', filter.academicYearId);
  return unwrap<Assessment[]>(query);
}

export async function createAssessment(input: {
  subject_id: string;
  class_id: string;
  academic_year_id: string;
  title: string;
  kind: AssessmentKind;
  weight: number;
  max_score: number;
  assessed_on: string;
}): Promise<Assessment> {
  return unwrap<Assessment>(requireSupabase().from('assessments').insert(input).select().single());
}

export async function deleteAssessment(id: string): Promise<void> {
  const { error } = await requireSupabase().from('assessments').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getAssessmentScores(assessmentIds: string[]): Promise<AssessmentScore[]> {
  if (assessmentIds.length === 0) return [];
  return unwrap<AssessmentScore[]>(
    requireSupabase().from('assessment_scores').select('*').in('assessment_id', assessmentIds)
  );
}

/** Simpan banyak nilai sekaligus (kosong = hapus nilai siswa tersebut). */
export async function saveAssessmentScores(
  assessmentId: string,
  rows: Array<{ student_id: string; score: number | null }>
): Promise<void> {
  const filled = rows.filter((row) => row.score !== null);
  const empty = rows.filter((row) => row.score === null).map((row) => row.student_id);
  if (empty.length > 0) {
    const { error } = await requireSupabase()
      .from('assessment_scores')
      .delete()
      .eq('assessment_id', assessmentId)
      .in('student_id', empty);
    if (error) throw new Error(errorMessage(error));
  }
  if (filled.length > 0) {
    const { error } = await requireSupabase()
      .from('assessment_scores')
      .upsert(
        filled.map((row) => ({ assessment_id: assessmentId, student_id: row.student_id, score: row.score })),
        { onConflict: 'assessment_id,student_id' }
      );
    if (error) throw new Error(errorMessage(error));
  }
}

// ---------------------------------------------------------------------------
// Manajemen ujian
// ---------------------------------------------------------------------------

export async function getExams(): Promise<Exam[]> {
  return unwrap<Exam[]>(requireSupabase().from('exams').select('*').order('created_at', { ascending: false }));
}

export async function createExam(input: {
  name: string;
  code: string;
  kind: ExamKind;
  academic_year_id: string;
  start_date: string | null;
  end_date: string | null;
}): Promise<Exam> {
  return unwrap<Exam>(requireSupabase().from('exams').insert(input).select().single());
}

export async function updateExam(
  id: string,
  input: Partial<Pick<Exam, 'name' | 'code' | 'kind' | 'academic_year_id' | 'start_date' | 'end_date' | 'is_active'>>
): Promise<Exam> {
  return unwrap<Exam>(requireSupabase().from('exams').update(input).eq('id', id).select().single());
}

export async function deleteExam(id: string): Promise<void> {
  const { error } = await requireSupabase().from('exams').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getExamSchedules(examId: string): Promise<ExamSchedule[]> {
  return unwrap<ExamSchedule[]>(
    requireSupabase()
      .from('exam_schedules')
      .select('*')
      .eq('exam_id', examId)
      .order('exam_date', { ascending: true })
      .order('start_time', { ascending: true })
  );
}

export async function createExamSchedule(input: Omit<ExamSchedule, 'id' | 'created_at'>): Promise<ExamSchedule> {
  return unwrap<ExamSchedule>(requireSupabase().from('exam_schedules').insert(input).select().single());
}

export async function deleteExamSchedule(id: string): Promise<void> {
  const { error } = await requireSupabase().from('exam_schedules').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getExamParticipants(examId: string): Promise<ExamParticipant[]> {
  return unwrap<ExamParticipant[]>(
    requireSupabase()
      .from('exam_participants')
      .select('*')
      .eq('exam_id', examId)
      .order('participant_number', { ascending: true })
  );
}

export async function generateExamParticipants(examId: string): Promise<number> {
  const { data, error } = await requireSupabase().rpc('generate_exam_participants', { p_exam_id: examId });
  if (error) throw new Error(errorMessage(error));
  return (data as number) ?? 0;
}

export async function renumberExamParticipants(examId: string): Promise<number> {
  const { data, error } = await requireSupabase().rpc('renumber_exam_participants', { p_exam_id: examId });
  if (error) throw new Error(errorMessage(error));
  return (data as number) ?? 0;
}

export async function updateExamParticipant(
  id: string,
  input: Partial<Pick<ExamParticipant, 'room' | 'seat' | 'participant_number'>>
): Promise<ExamParticipant> {
  return unwrap<ExamParticipant>(
    requireSupabase().from('exam_participants').update(input).eq('id', id).select().single()
  );
}

export async function deleteExamParticipant(id: string): Promise<void> {
  const { error } = await requireSupabase().from('exam_participants').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Manajemen kegiatan sekolah
// ---------------------------------------------------------------------------

export async function getActivities(): Promise<Activity[]> {
  return unwrap<Activity[]>(
    requireSupabase().from('activities').select('*').order('created_at', { ascending: false })
  );
}

export async function createActivity(input: {
  name: string;
  code: string;
  kind: ActivityKind;
  academic_year_id: string;
  start_date: string | null;
  end_date: string | null;
  location: string;
  description: string;
}): Promise<Activity> {
  return unwrap<Activity>(requireSupabase().from('activities').insert(input).select().single());
}

export async function updateActivity(
  id: string,
  input: Partial<
    Pick<
      Activity,
      | 'name'
      | 'code'
      | 'kind'
      | 'academic_year_id'
      | 'start_date'
      | 'end_date'
      | 'location'
      | 'description'
      | 'is_active'
      | 'attendance_config'
    >
  >
): Promise<Activity> {
  return unwrap<Activity>(requireSupabase().from('activities').update(input).eq('id', id).select().single());
}

export async function deleteActivity(id: string): Promise<void> {
  const { error } = await requireSupabase().from('activities').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getActivityParticipants(activityId: string): Promise<ActivityParticipant[]> {
  return unwrap<ActivityParticipant[]>(
    requireSupabase()
      .from('activity_participants')
      .select('*')
      .eq('activity_id', activityId)
      .order('participant_number', { ascending: true })
  );
}

export async function syncActivityParticipantGroups(activityId: string): Promise<number> {
  const { data, error } = await requireSupabase().rpc('sync_activity_participant_groups', {
    p_activity_id: activityId
  });
  if (error) throw new Error(errorMessage(error));
  return (data as number) ?? 0;
}

export async function generateActivityParticipants(activityId: string): Promise<number> {
  const { data, error } = await requireSupabase().rpc('generate_activity_participants', { p_activity_id: activityId });
  if (error) throw new Error(errorMessage(error));
  return (data as number) ?? 0;
}

export async function addActivityParticipant(input: {
  activityId: string;
  studentId?: string | null;
  externalName?: string | null;
  externalOrigin?: string;
  group?: string;
}): Promise<string> {
  const { data, error } = await requireSupabase().rpc('add_activity_participant', {
    p_activity_id: input.activityId,
    p_student_id: input.studentId ?? null,
    p_external_name: input.externalName ?? null,
    p_external_origin: input.externalOrigin ?? '',
    p_group: input.group ?? ''
  });
  if (error) throw new Error(errorMessage(error));
  return data as string;
}

export async function updateActivityParticipant(
  id: string,
  input: Partial<Pick<ActivityParticipant, 'group_name' | 'participant_number'>>
): Promise<ActivityParticipant> {
  return unwrap<ActivityParticipant>(
    requireSupabase().from('activity_participants').update(input).eq('id', id).select().single()
  );
}

export async function deleteActivityParticipant(id: string): Promise<void> {
  const { error } = await requireSupabase().from('activity_participants').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getActivityAttendance(activityId: string, date: string): Promise<ActivityAttendance[]> {
  return unwrap<ActivityAttendance[]>(
    requireSupabase()
      .from('activity_attendance')
      .select('*')
      .eq('activity_id', activityId)
      .eq('attendance_date', date)
  );
}

export async function getActivityAdminDocuments(activityId: string): Promise<ActivityAdminDocument[]> {
  return unwrap<ActivityAdminDocument[]>(
    requireSupabase()
      .from('activity_admin_documents')
      .select('*')
      .eq('activity_id', activityId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
  );
}

export async function insertActivityAdminDocuments(
  rows: Array<Omit<ActivityAdminDocument, 'id' | 'created_at' | 'updated_at'>>
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await requireSupabase().from('activity_admin_documents').insert(rows);
  if (error) throw new Error(errorMessage(error));
}

export async function updateActivityAdminDocument(
  id: string,
  patch: Partial<Pick<ActivityAdminDocument, 'category' | 'title' | 'status' | 'note' | 'sort_order'>>
): Promise<void> {
  const { error } = await requireSupabase()
    .from('activity_admin_documents')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteActivityAdminDocument(id: string): Promise<void> {
  const { error } = await requireSupabase().from('activity_admin_documents').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getActivityCommitteeMembers(activityId: string): Promise<ActivityCommitteeMember[]> {
  return unwrap<ActivityCommitteeMember[]>(
    requireSupabase()
      .from('activity_committee_members')
      .select('*')
      .eq('activity_id', activityId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
  );
}

export async function createActivityCommitteeMember(input: {
  activityId: string;
  position: string;
  name: string;
  duties: string;
}): Promise<ActivityCommitteeMember> {
  return unwrap<ActivityCommitteeMember>(
    requireSupabase()
      .from('activity_committee_members')
      .insert({
        activity_id: input.activityId,
        position: input.position,
        name: input.name,
        duties: input.duties
      })
      .select()
      .single()
  );
}

export async function updateActivityCommitteeMember(
  id: string,
  patch: Partial<Pick<ActivityCommitteeMember, 'position' | 'name' | 'duties' | 'sort_order'>>
): Promise<void> {
  const { error } = await requireSupabase()
    .from('activity_committee_members')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteActivityCommitteeMember(id: string): Promise<void> {
  const { error } = await requireSupabase().from('activity_committee_members').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getLegalReferences(): Promise<LegalReference[]> {
  return unwrap<LegalReference[]>(
    requireSupabase()
      .from('legal_references')
      .select('*')
      .order('kind', { ascending: true })
      .order('year', { ascending: false })
      .limit(500)
  );
}

export async function createLegalReference(input: {
  kind: string;
  number: string;
  year: string;
  title: string;
  about: string;
  institution: string;
  status: string;
  sourceUrl: string;
  verifiedOn: string | null;
  tags: string[];
  note: string;
  publishStatus?: 'draft' | 'published';
}): Promise<LegalReference> {
  return unwrap<LegalReference>(
    requireSupabase()
      .from('legal_references')
      .insert({
        kind: input.kind,
        number: input.number,
        year: input.year,
        title: input.title,
        about: input.about,
        institution: input.institution,
        status: input.status,
        source_url: input.sourceUrl,
        verified_on: input.verifiedOn,
        tags: input.tags,
        note: input.note,
        publish_status: input.publishStatus ?? 'draft'
      })
      .select()
      .single()
  );
}

export async function updateLegalReference(
  id: string,
  patch: Partial<
    Pick<
      LegalReference,
      | 'kind'
      | 'number'
      | 'year'
      | 'title'
      | 'about'
      | 'institution'
      | 'status'
      | 'source_url'
      | 'verified_on'
      | 'tags'
      | 'note'
      | 'publish_status'
    >
  >
): Promise<void> {
  const { error } = await requireSupabase()
    .from('legal_references')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteLegalReference(id: string): Promise<void> {
  const { error } = await requireSupabase().from('legal_references').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getActivityLegalReferences(activityId: string): Promise<ActivityLegalReference[]> {
  return unwrap<ActivityLegalReference[]>(
    requireSupabase()
      .from('activity_legal_references')
      .select('*')
      .eq('activity_id', activityId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
  );
}

export async function createActivityLegalReference(input: {
  activityId: string;
  kind: string;
  number: string;
  year: string;
  title: string;
  about: string;
  institution: string;
  status: string;
  sourceUrl: string;
  verifiedOn: string | null;
  note: string;
}): Promise<ActivityLegalReference> {
  return unwrap<ActivityLegalReference>(
    requireSupabase()
      .from('activity_legal_references')
      .insert({
        activity_id: input.activityId,
        kind: input.kind,
        number: input.number,
        year: input.year,
        title: input.title,
        about: input.about,
        institution: input.institution,
        status: input.status,
        source_url: input.sourceUrl,
        verified_on: input.verifiedOn,
        note: input.note
      })
      .select()
      .single()
  );
}

export async function updateActivityLegalReference(
  id: string,
  patch: Partial<
    Pick<
      ActivityLegalReference,
      'kind' | 'number' | 'year' | 'title' | 'about' | 'institution' | 'status' | 'source_url' | 'verified_on' | 'note'
    >
  >
): Promise<void> {
  const { error } = await requireSupabase()
    .from('activity_legal_references')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteActivityLegalReference(id: string): Promise<void> {
  const { error } = await requireSupabase().from('activity_legal_references').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getActivityAgenda(activityId: string): Promise<ActivityAgenda[]> {
  return unwrap<ActivityAgenda[]>(
    requireSupabase()
      .from('activity_agenda')
      .select('*')
      .eq('activity_id', activityId)
      .order('agenda_date', { ascending: true })
      .order('start_time', { ascending: true })
      .order('created_at', { ascending: true })
  );
}

export async function createActivityAgenda(input: {
  activityId: string;
  agendaDate: string;
  startTime: string;
  endTime: string;
  title: string;
  pic: string;
  subjectId: string | null;
  note: string;
}): Promise<ActivityAgenda> {
  return unwrap<ActivityAgenda>(
    requireSupabase()
      .from('activity_agenda')
      .insert({
        activity_id: input.activityId,
        agenda_date: input.agendaDate,
        start_time: input.startTime,
        end_time: input.endTime,
        title: input.title,
        pic: input.pic,
        subject_id: input.subjectId,
        note: input.note
      })
      .select()
      .single()
  );
}

export async function updateActivityAgenda(
  id: string,
  patch: {
    agendaDate: string;
    startTime: string;
    endTime: string;
    title: string;
    pic: string;
    subjectId: string | null;
    note: string;
  }
): Promise<void> {
  const { error } = await requireSupabase()
    .from('activity_agenda')
    .update({
      agenda_date: patch.agendaDate,
      start_time: patch.startTime,
      end_time: patch.endTime,
      title: patch.title,
      pic: patch.pic,
      subject_id: patch.subjectId,
      note: patch.note,
      updated_at: new Date().toISOString()
    })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteActivityAgenda(id: string): Promise<void> {
  const { error } = await requireSupabase().from('activity_agenda').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getActivityBudgetItems(activityId: string): Promise<ActivityBudgetItem[]> {
  return unwrap<ActivityBudgetItem[]>(
    requireSupabase()
      .from('activity_budget_items')
      .select('*')
      .eq('activity_id', activityId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
  );
}

export async function createActivityBudgetItem(input: {
  activityId: string;
  section: string;
  name: string;
  volume: number;
  unit: string;
  unitPrice: number;
  realized: number;
  source: string;
  note: string;
}): Promise<ActivityBudgetItem> {
  return unwrap<ActivityBudgetItem>(
    requireSupabase()
      .from('activity_budget_items')
      .insert({
        activity_id: input.activityId,
        section: input.section,
        name: input.name,
        volume: input.volume,
        unit: input.unit,
        unit_price: input.unitPrice,
        realized: input.realized,
        source: input.source,
        note: input.note
      })
      .select()
      .single()
  );
}

export async function updateActivityBudgetItem(
  id: string,
  patch: {
    section: string;
    name: string;
    volume: number;
    unit: string;
    unitPrice: number;
    realized: number;
    source: string;
    note: string;
  }
): Promise<void> {
  const { error } = await requireSupabase()
    .from('activity_budget_items')
    .update({
      section: patch.section,
      name: patch.name,
      volume: patch.volume,
      unit: patch.unit,
      unit_price: patch.unitPrice,
      realized: patch.realized,
      source: patch.source,
      note: patch.note,
      updated_at: new Date().toISOString()
    })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteActivityBudgetItem(id: string): Promise<void> {
  const { error } = await requireSupabase().from('activity_budget_items').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getActivityAttendanceAll(activityId: string, limit = 5000): Promise<ActivityAttendance[]> {
  return unwrap<ActivityAttendance[]>(
    requireSupabase()
      .from('activity_attendance')
      .select('*')
      .eq('activity_id', activityId)
      .order('attendance_date', { ascending: true })
      .limit(limit)
  );
}

export async function saveActivityAttendance(input: {
  activityId: string;
  participantId: string;
  date: string;
  status: ActivityAttendanceStatus;
  note?: string;
  meta?: Record<string, string>;
  recordedBy: string | null;
}): Promise<void> {
  const { error } = await requireSupabase()
    .from('activity_attendance')
    .upsert(
      {
        activity_id: input.activityId,
        participant_id: input.participantId,
        attendance_date: input.date,
        status: input.status,
        note: input.note ?? '',
        meta: input.meta ?? {},
        recorded_by: input.recordedBy
      },
      { onConflict: 'participant_id,attendance_date' }
    );
  if (error) throw new Error(errorMessage(error));
}

// ================= SIAS Dokumen: template, penomoran, arsip =================

export async function getDocCategories(): Promise<import('./siasDocuments').DocCategory[]> {
  return unwrap<import('./siasDocuments').DocCategory[]>(
    requireSupabase().from('sias_doc_categories').select('*').order('sort_order').order('name')
  );
}

export async function createDocCategory(input: {
  name: string;
  code: string;
  institution_code: string;
  number_format: string;
  description: string;
  sort_order: number;
}): Promise<import('./siasDocuments').DocCategory> {
  return unwrap<import('./siasDocuments').DocCategory>(
    requireSupabase().from('sias_doc_categories').insert(input).select('*').single()
  );
}

export async function updateDocCategory(
  id: string,
  input: Partial<import('./siasDocuments').DocCategory>
): Promise<import('./siasDocuments').DocCategory> {
  return unwrap<import('./siasDocuments').DocCategory>(
    requireSupabase()
      .from('sias_doc_categories')
      .update({ ...input, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single()
  );
}

export async function deleteDocCategory(id: string): Promise<void> {
  const { error } = await requireSupabase().from('sias_doc_categories').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getDocTemplates(): Promise<import('./siasDocuments').DocTemplate[]> {
  return unwrap<import('./siasDocuments').DocTemplate[]>(
    requireSupabase().from('sias_doc_templates').select('*').order('name')
  );
}

export type DocTemplateInput = Omit<
  import('./siasDocuments').DocTemplate,
  'id' | 'created_at' | 'updated_at' | 'created_by' | 'current_version'
>;

export async function createDocTemplate(
  input: DocTemplateInput,
  createdBy: string | null
): Promise<import('./siasDocuments').DocTemplate> {
  return unwrap<import('./siasDocuments').DocTemplate>(
    requireSupabase()
      .from('sias_doc_templates')
      .insert({ ...input, current_version: 1, created_by: createdBy })
      .select('*')
      .single()
  );
}

/** Simpan perubahan template sebagai versi baru (versi lama disimpan sebagai snapshot). */
export async function updateDocTemplateWithVersion(
  id: string,
  input: DocTemplateInput,
  actorId: string | null
): Promise<import('./siasDocuments').DocTemplate> {
  const client = requireSupabase();
  const current = await unwrap<import('./siasDocuments').DocTemplate>(
    client.from('sias_doc_templates').select('*').eq('id', id).single()
  );
  const { error: versionError } = await client.from('sias_doc_template_versions').insert({
    template_id: id,
    version: current.current_version,
    snapshot: current,
    created_by: actorId
  });
  if (versionError) throw new Error(errorMessage(versionError));
  return unwrap<import('./siasDocuments').DocTemplate>(
    client
      .from('sias_doc_templates')
      .update({ ...input, current_version: current.current_version + 1, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single()
  );
}

export async function deleteDocTemplate(id: string): Promise<void> {
  const { error } = await requireSupabase().from('sias_doc_templates').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function duplicateDocTemplate(
  id: string,
  createdBy: string | null
): Promise<import('./siasDocuments').DocTemplate> {
  const source = await unwrap<import('./siasDocuments').DocTemplate>(
    requireSupabase().from('sias_doc_templates').select('*').eq('id', id).single()
  );
  const { id: _ignored, created_at: _c, updated_at: _u, created_by: _b, current_version: _v, ...rest } = source;
  return unwrap<import('./siasDocuments').DocTemplate>(
    requireSupabase()
      .from('sias_doc_templates')
      .insert({
        ...rest,
        name: `${source.name} (Salinan)`,
        is_system: false,
        is_active: true,
        current_version: 1,
        created_by: createdBy
      })
      .select('*')
      .single()
  );
}

export async function getDocTemplateVersions(
  templateId: string
): Promise<import('./siasDocuments').DocTemplateVersion[]> {
  return unwrap<import('./siasDocuments').DocTemplateVersion[]>(
    requireSupabase()
      .from('sias_doc_template_versions')
      .select('*')
      .eq('template_id', templateId)
      .order('version', { ascending: false })
  );
}

/** Pulihkan versi lama sebagai versi baru (versi aktif saat ini tetap tersimpan di riwayat). */
export async function restoreDocTemplateVersion(
  versionId: string,
  actorId: string | null
): Promise<import('./siasDocuments').DocTemplate> {
  const client = requireSupabase();
  const version = await unwrap<import('./siasDocuments').DocTemplateVersion>(
    client.from('sias_doc_template_versions').select('*').eq('id', versionId).single()
  );
  const snapshot = version.snapshot as DocTemplateInput;
  return updateDocTemplateWithVersion(version.template_id, snapshot, actorId);
}

export async function getDocSequences(): Promise<import('./siasDocuments').DocSequence[]> {
  return unwrap<import('./siasDocuments').DocSequence[]>(
    requireSupabase().from('sias_doc_sequences').select('*').order('year', { ascending: false })
  );
}

/** Ambil nomor urut berikutnya secara atomik (tanpa duplikasi) lewat RPC. */
export async function nextLetterNumberSeq(categoryId: string, year: number): Promise<number> {
  const { data, error } = await requireSupabase().rpc('sias_next_letter_number', {
    p_category_id: categoryId,
    p_year: year
  });
  if (error) throw new Error(errorMessage(error));
  return Number(data);
}

/** Reset urutan tahunan sebuah kategori (nomor terbit lain tidak berubah). */
export async function resetDocSequence(categoryId: string, year: number): Promise<void> {
  const { error } = await requireSupabase()
    .from('sias_doc_sequences')
    .delete()
    .eq('category_id', categoryId)
    .eq('year', year);
  if (error) throw new Error(errorMessage(error));
}

export async function applySiasWorkflow(
  documentId: string,
  action: string,
  note = ''
): Promise<import('./siasDocuments').SiasDocument> {
  return unwrap<import('./siasDocuments').SiasDocument>(
    requireSupabase().rpc('sias_apply_workflow', {
      p_document_id: documentId,
      p_action: action,
      p_note: note
    })
  );
}

export async function getSiasDocuments(): Promise<import('./siasDocuments').SiasDocument[]> {
  return unwrap<import('./siasDocuments').SiasDocument[]>(
    requireSupabase().from('sias_documents').select('*').order('doc_date', { ascending: false }).limit(500)
  );
}

export async function getSiasDocumentsByActivity(
  activityId: string
): Promise<import('./siasDocuments').SiasDocument[]> {
  return unwrap<import('./siasDocuments').SiasDocument[]>(
    requireSupabase()
      .from('sias_documents')
      .select('*')
      .eq('activity_id', activityId)
      .order('created_at', { ascending: false })
  );
}

export async function createSiasDocument(
  input: Record<string, unknown>,
  createdBy: string | null
): Promise<import('./siasDocuments').SiasDocument> {
  return unwrap<import('./siasDocuments').SiasDocument>(
    requireSupabase()
      .from('sias_documents')
      .insert({ ...input, created_by: createdBy })
      .select('*')
      .single()
  );
}

export async function updateSiasDocument(
  id: string,
  input: Record<string, unknown>
): Promise<import('./siasDocuments').SiasDocument> {
  return unwrap<import('./siasDocuments').SiasDocument>(
    requireSupabase()
      .from('sias_documents')
      .update({ ...input, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single()
  );
}

export async function deleteSiasDocument(id: string): Promise<void> {
  const { error } = await requireSupabase().from('sias_documents').delete().eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function getDocAttachments(
  documentId: string
): Promise<import('./siasDocuments').DocAttachment[]> {
  return unwrap<import('./siasDocuments').DocAttachment[]>(
    requireSupabase()
      .from('sias_doc_attachments')
      .select('*')
      .eq('document_id', documentId)
      .order('created_at')
  );
}

export async function uploadDocAttachment(
  documentId: string,
  file: File,
  uploadedBy: string | null
): Promise<import('./siasDocuments').DocAttachment> {
  const client = requireSupabase();
  const safeName = file.name.replace(/[^\w.-]+/g, '_');
  const path = `${documentId}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await client.storage
    .from('sias-documents')
    .upload(path, file, { contentType: file.type || undefined });
  if (uploadError) throw new Error(errorMessage(uploadError));
  const attachment = await unwrap<import('./siasDocuments').DocAttachment>(
    client
      .from('sias_doc_attachments')
      .insert({
        document_id: documentId,
        file_name: file.name,
        file_path: path,
        file_size: file.size,
        mime_type: file.type,
        uploaded_by: uploadedBy
      })
      .select('*')
      .single()
  );
  try {
    const { data: doc } = await client
      .from('sias_documents')
      .select('doc_date, category_id')
      .eq('id', documentId)
      .maybeSingle();
    let categoryName = 'Umum';
    let year = new Date().getFullYear();
    if (doc) {
      year = Number(String(doc.doc_date ?? '').slice(0, 4)) || year;
      const { data: category } = await client
        .from('sias_doc_categories')
        .select('name')
        .eq('id', doc.category_id)
        .maybeSingle();
      if (category?.name) categoryName = String(category.name);
    }
    void enqueueDriveMirror({
      sourceSystem: 'epresensi-storage',
      sourceBucket: 'sias-documents',
      sourcePath: path,
      sourceRecordId: attachment.id,
      folderPath: siasFolderFor(categoryName, year, false),
      fileName: file.name,
      mimeType: file.type || null
    });
  } catch {
    // Antrean Drive bersifat best-effort; trigger database juga mengantrekan.
  }
  return attachment;
}

export async function deleteDocAttachment(attachment: import('./siasDocuments').DocAttachment): Promise<void> {
  const client = requireSupabase();
  await client.storage.from('sias-documents').remove([attachment.file_path]);
  const { error } = await client.from('sias_doc_attachments').delete().eq('id', attachment.id);
  if (error) throw new Error(errorMessage(error));
}

export async function getDocAttachmentUrl(filePath: string): Promise<string> {
  const { data, error } = await requireSupabase()
    .storage.from('sias-documents')
    .createSignedUrl(filePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}

export async function getDocAuditLogs(
  documentId?: string
): Promise<import('./siasDocuments').DocAuditLog[]> {
  let query = requireSupabase()
    .from('sias_doc_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (documentId) query = query.eq('document_id', documentId);
  return unwrap<import('./siasDocuments').DocAuditLog[]>(query);
}

export async function insertDocAudit(entry: {
  document_id?: string | null;
  template_id?: string | null;
  letter_number?: string;
  action: string;
  actor_id: string | null;
  actor_name: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const { error } = await requireSupabase().from('sias_doc_audit_logs').insert({
    document_id: entry.document_id ?? null,
    template_id: entry.template_id ?? null,
    letter_number: entry.letter_number ?? '',
    action: entry.action,
    actor_id: entry.actor_id,
    actor_name: entry.actor_name,
    details: entry.details ?? {}
  });
  if (error) throw new Error(errorMessage(error));
}

export async function getSiasStaffForDocs(): Promise<import('./sias').SiasStaff[]> {
  return unwrap<import('./sias').SiasStaff[]>(
    requireSupabase().from('sias_staff').select('*').order('full_name')
  );
}
