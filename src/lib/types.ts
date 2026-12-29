export type Role = 'administrator' | 'teacher';
export type SessionType = 'check_in' | 'check_out';
export type AttendanceStatus = 'present' | 'late' | 'absent' | 'sick' | 'excused';
export type AttendanceSource = 'scanner' | 'manual' | 'sync';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  phone: string | null;
  staff_category: string | null;
  extra_duties: string[];
  is_super_admin: boolean;
  created_at: string;
  updated_at: string;
}

export interface AcademicYear {
  id: string;
  name: string;
  semester: number;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export interface ClassRow {
  id: string;
  name: string;
  grade_level: number;
  academic_year_id: string;
  homeroom_teacher_id: string | null;
  /** Kuota isi rombel; null bila belum ditetapkan (UI memakai bawaan 32). */
  capacity: number | null;
}

export type CurriculumGroup = 'wajib' | 'pilihan' | 'mulok';

/** Satu baris struktur kurikulum: mapel per tingkat dengan JP per minggu. */
export interface CurriculumEntry {
  id: string;
  academic_year_id: string;
  grade_level: number;
  subject_id: string | null;
  subject_name: string;
  jp_per_week: number;
  group_kind: CurriculumGroup;
  sort_order: number;
  note: string;
  created_at: string;
  updated_at: string;
}

export type TimeSlotKind = 'kbm' | 'upacara' | 'istirahat' | 'pembiasaan';

/** Satu slot waktu dalam jadwal pelajaran mingguan (hari efektif sekolah). */
export interface TimeSlot {
  id: string;
  academic_year_id: string;
  /** 1 = Senin ... 6 = Sabtu, 7 = Minggu. */
  day_of_week: number;
  /** Urutan slot dalam sehari (termasuk slot non-KBM). */
  period_number: number;
  starts_at: string;
  ends_at: string;
  kind: TimeSlotKind;
  label: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Satu sel jadwal: slot x kelas x mapel x guru. */
export interface TimetableEntry {
  id: string;
  academic_year_id: string;
  time_slot_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string | null;
  teaching_assignment_id: string | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export type TeacherConstraintKind = 'day_off' | 'not_before' | 'not_after' | 'max_periods_per_day';

/** Kendala guru opsional untuk generator jadwal (hari libur / batas jam). */
export interface TeacherConstraint {
  id: string;
  academic_year_id: string;
  teacher_id: string;
  /** Null = berlaku semua hari efektif. */
  day_of_week: number | null;
  kind: TeacherConstraintKind;
  /** Jam ke- (not_before/not_after) atau jumlah maksimum JP per hari. */
  value: number | null;
  created_at: string;
  updated_at: string;
}

/** Satu hari piket guru (peran harian sekolah). */
export interface TeacherDutyEntry {
  id: string;
  academic_year_id: string;
  duty_date: string;
  teacher_id: string;
  role: string;
  note: string;
  created_at: string;
  updated_at: string;
}

/** Satu siswa piket kebersihan kelas pada tanggal tertentu. */
export interface ClassDutyEntry {
  id: string;
  academic_year_id: string;
  class_id: string;
  duty_date: string;
  student_id: string | null;
  student_name: string;
  note: string;
  created_at: string;
  updated_at: string;
}

/** Kewenangan mengampu mapel per guru (untuk penjadwalan & pembagian tugas). */
export interface TeacherSubject {
  teacher_id: string;
  subject_id: string;
  created_at?: string;
}

export interface Student {
  id: string;
  nis: string | null;
  nisn: string | null;
  portal_email: string | null;
  full_name: string;
  class_id: string | null;
  gender: 'male' | 'female' | null;
  date_of_birth: string | null;
  is_active: boolean;
  photo_path: string | null;
}

export type AssessmentKind = 'tugas' | 'praktik' | 'proyek' | 'formatif' | 'sumatif' | 'pts' | 'pas';

export interface Subject {
  id: string;
  name: string;
  code: string;
  created_at: string;
}

export interface TeachingAssignment {
  id: string;
  subject_id: string;
  class_id: string;
  teacher_id: string | null;
  academic_year_id: string;
  created_at: string;
}

export interface Assessment {
  id: string;
  subject_id: string;
  class_id: string;
  academic_year_id: string;
  title: string;
  kind: AssessmentKind;
  weight: number;
  max_score: number;
  assessed_on: string;
  created_at: string;
}

export interface AssessmentScore {
  id: string;
  assessment_id: string;
  student_id: string;
  score: number | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export type ExamKind = 'pts' | 'pas' | 'sumatif' | 'ujian_sekolah' | 'lainnya';

export interface Exam {
  id: string;
  name: string;
  code: string;
  kind: ExamKind;
  academic_year_id: string;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ExamSchedule {
  id: string;
  exam_id: string;
  subject_id: string;
  class_id: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  room: string;
  supervisor_id: string | null;
  created_at: string;
}

export interface ExamParticipant {
  id: string;
  exam_id: string;
  student_id: string;
  participant_number: string;
  room: string;
  seat: number | null;
  created_at: string;
}

/** Jenis kegiatan bebas diketik (saran bawaan disediakan di UI). */
export type ActivityKind = string;

export interface ActivityStatusOption {
  value: string;
  label: string;
}

export interface ActivityAttendanceField {
  id: string;
  label: string;
  type: 'text' | 'number' | 'select';
  options?: string[];
}

/** Pengaturan presensi per kegiatan (disimpan di activities.attendance_config). */
export interface ActivityAttendanceConfig {
  statuses?: ActivityStatusOption[];
  fields?: ActivityAttendanceField[];
  layout?: 'ringkas' | 'detail';
}

export interface Activity {
  id: string;
  name: string;
  code: string;
  kind: ActivityKind;
  academic_year_id: string;
  start_date: string | null;
  end_date: string | null;
  location: string;
  description: string;
  is_active: boolean;
  attendance_config: ActivityAttendanceConfig;
  created_at: string;
}

export interface ActivityParticipant {
  id: string;
  activity_id: string;
  student_id: string | null;
  external_name: string | null;
  external_origin: string;
  participant_number: string;
  group_name: string;
  created_at: string;
}

/** Satu baris agenda/jadwal kegiatan. */
export interface ActivityAgenda {
  id: string;
  activity_id: string;
  agenda_date: string;
  start_time: string;
  end_time: string;
  title: string;
  pic: string;
  subject_id: string | null;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Profil penandatangan dokumen yang disimpan di Pengaturan Dokumen. */
export interface DocSignerProfile {
  id: string;
  label: string;
  name: string;
  role: string;
  nip: string;
}

/** Referensi hukum global (perpustakaan regulasi) yang dapat dipakai ulang. */
export interface LegalReference {
  id: string;
  kind: string;
  number: string;
  year: string;
  title: string;
  about: string;
  institution: string;
  status: LegalReferenceStatus;
  source_url: string;
  verified_on: string | null;
  tags: string[];
  note: string;
  publish_status: 'draft' | 'published';
  owner_category: string;
  created_at: string;
  updated_at: string;
}

/** Agenda kalender pendidikan (draf atau terbit). */
export interface EducationCalendarRow {
  id: string;
  title: string;
  start_date: string;
  end_date: string | null;
  description: string;
  source: string;
  source_url: string;
  external_key: string;
  publish_status: 'draft' | 'published';
  academic_year_id: string | null;
  owner_category: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Sumber online terkonfigurasi administrator untuk pembaruan berkala. */
export interface OnlineSource {
  id: string;
  module: 'kalender' | 'kebijakan';
  label: string;
  url: string;
  format: 'auto' | 'ics' | 'json' | 'csv' | 'rss';
  is_active: boolean;
}

/** Satu baris RAB kegiatan: rencana (volume x harga) dan realisasi. */
export interface ActivityBudgetItem {
  id: string;
  activity_id: string;
  section: string;
  name: string;
  volume: number;
  unit: string;
  unit_price: number;
  realized: number;
  source: string;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Status checklist administrasi kegiatan. */
export type AdminDocStatus =
  | 'belum'
  | 'diisi'
  | 'draft'
  | 'periksa'
  | 'revisi'
  | 'disetujui'
  | 'ditandatangani'
  | 'selesai'
  | 'arsip';

export interface ActivityAdminDocument {
  id: string;
  activity_id: string;
  category: string;
  title: string;
  status: AdminDocStatus;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ActivityCommitteeMember {
  id: string;
  activity_id: string;
  position: string;
  name: string;
  duties: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export type LegalReferenceStatus = 'berlaku' | 'diubah' | 'dicabut' | 'perlu-verifikasi';

export interface ActivityLegalReference {
  id: string;
  activity_id: string;
  kind: string;
  number: string;
  year: string;
  title: string;
  about: string;
  institution: string;
  status: LegalReferenceStatus;
  source_url: string;
  verified_on: string | null;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Nilai status bisa kustom per kegiatan; bawaan: present, late, absent, sick, excused. */
export type ActivityAttendanceStatus = string;

export interface ActivityAttendance {
  id: string;
  activity_id: string;
  participant_id: string;
  attendance_date: string;
  status: ActivityAttendanceStatus;
  note: string;
  meta: Record<string, string>;
  recorded_at: string;
  recorded_by: string | null;
}

export interface CertificateRow {
  id: string;
  student_id: string;
  number: string;
  achievement: string;
  issued_on: string;
  payload: Record<string, unknown>;
  batch_id?: string | null;
  created_at: string;
}

/** Satu batch penerbitan piagam massal. */
export interface CertificateBatch {
  id: string;
  title: string;
  template_name: string;
  count: number;
  created_by: string | null;
  created_at: string;
}

export interface StudentGroupRow {
  id: string;
  name: string;
  description: string;
  created_at: string;
}

export interface StudentGroupMemberRow {
  id: string;
  group_id: string;
  student_id: string;
  created_at: string;
}

export interface StudentAchievementRow {
  id: string;
  student_id: string;
  title: string;
  description: string;
  level: string;
  issuer: string;
  achieved_on: string;
  created_at: string;
}

export interface QrCodeRow {
  id: string;
  student_id: string;
  payload: string;
  issued_at: string;
  revoked_at: string | null;
  is_active: boolean;
}

export interface AttendanceSchedule {
  id: string;
  academic_year_id: string;
  class_id: string;
  attendance_date: string;
  session_type: SessionType;
  expected_at: string;
  late_threshold_at: string | null;
  is_active: boolean;
}

export interface Device {
  id: string;
  device_identifier: string;
  label: string;
  registered_to: string | null;
  is_active: boolean;
  last_seen_at: string | null;
}

export interface AttendanceRecord {
  id: string;
  student_id: string;
  schedule_id: string | null;
  qr_code_id: string | null;
  session_type: SessionType;
  recorded_at: string;
  status: AttendanceStatus;
  source: AttendanceSource;
  sync_id: string | null;
  device_id: string | null;
  created_by: string | null;
  notes: string | null;
}

export interface AttendanceAuditLog {
  id: number;
  table_name: string;
  record_id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  actor_id: string | null;
  occurred_at: string;
}

export interface SchoolSettings {
  id: 'main';
  school_name: string;
  foundation_name: string;
  principal_name: string;
  doc_institution_code: string;
  doc_default_paper: string;
  doc_header_identity: string;
  doc_signers: DocSignerProfile[];
  nss: string | null;
  nds: string | null;
  nis_number: string | null;
  accreditation: string | null;
  npsn: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logo_path: string | null;
  school_lat: number | null;
  school_lng: number | null;
  geofence_radius_m: number;
  geofence_enabled: boolean;
  updated_by: string | null;
  updated_at: string;
}

export type SchoolSettingsInput = Pick<
  SchoolSettings,
  | 'foundation_name'
  | 'principal_name'
  | 'doc_institution_code'
  | 'doc_default_paper'
  | 'school_name'
  | 'nss'
  | 'nds'
  | 'nis_number'
  | 'accreditation'
  | 'npsn'
  | 'address'
  | 'phone'
  | 'email'
  | 'website'
  | 'logo_path'
  | 'school_lat'
  | 'school_lng'
  | 'geofence_radius_m'
  | 'geofence_enabled'
>;
