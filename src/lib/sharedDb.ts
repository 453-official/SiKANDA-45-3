import { requireSupabase } from './supabase';
import type { AcademicYear, ClassRow, Profile, Role, Student } from './types';

/**
 * Lapisan pemetaan database bersama (Portal) vs database E-PRESENSI lama.
 *
 * Setelah penggabungan, E-PRESENSI memakai project Supabase portal:
 * tabel siswa/kelas/tahun/profil adalah tabel portal (name/active/label),
 * sedangkan tabel presensi kini ada di project yang sama.
 * Helper di sini menerjemahkan bentuk baris kedua database menjadi bentuk
 * yang dipakai UI E-PRESENSI, dan sebaliknya untuk payload tulis.
 * Bentuk terdeteksi sekali per sesi dari baris contoh tabel students.
 */
export type DbShape = 'ep' | 'shared';

type Row = Record<string, unknown>;

let shapePromise: Promise<DbShape> | null = null;

export function dbShape(): Promise<DbShape> {
  if (!shapePromise) {
    shapePromise = (async (): Promise<DbShape> => {
      try {
        const client = requireSupabase();
        const { data } = await client.from('students').select('*').limit(1);
        const row = (data?.[0] ?? null) as Row | null;
        if (row) return 'full_name' in row ? 'ep' : 'shared';
        const { data: years } = await client.from('academic_years').select('*').limit(1);
        const y = (years?.[0] ?? null) as Row | null;
        if (y) return 'label' in y ? 'shared' : 'ep';
      } catch {
        /* jatuh ke bentuk lama */
      }
      return 'ep';
    })();
  }
  return shapePromise;
}

const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

export function mapStudentRow(row: Row): Student {
  const gender = row.gender === 'male' || row.gender === 'female' ? row.gender : null;
  return {
    id: s(row.id),
    nis: (row.nis as string | null) ?? null,
    nisn: (row.nisn as string | null) ?? null,
    portal_email: (row.portal_email as string | null) ?? null,
    full_name: s(row.full_name ?? row.name),
    class_id: (row.class_id as string | null) ?? null,
    gender,
    date_of_birth: (row.date_of_birth as string | null) ?? null,
    is_active: Boolean(row.is_active ?? row.active ?? true),
    photo_path: (row.photo_path as string | null) ?? null,
  };
}

export async function studentDbPayload(input: {
  nis: string | null;
  nisn: string | null;
  portal_email?: string | null;
  full_name: string;
  class_id: string | null;
  gender: string | null;
  date_of_birth: string | null;
  is_active: boolean;
}): Promise<Record<string, unknown>> {
  const shape = await dbShape();
  const gender = (input.gender === 'male' || input.gender === 'female' ? input.gender : null) as Student['gender'];
  if (shape === 'ep') return { ...input, gender };
  return {
    nis: input.nis,
    nisn: input.nisn,
    portal_email: input.portal_email ?? null,
    name: input.full_name,
    class_id: input.class_id,
    gender,
    date_of_birth: input.date_of_birth,
    active: input.is_active,
  };
}

function gradeFromName(name: string): number {
  const roman: Record<string, number> = { VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
  if (roman[name]) return roman[name];
  const first = name.charAt(0);
  return /^[7-9]$/.test(first) ? Number(first) : 0;
}

export function mapClassRow(row: Row): ClassRow {
  const name = s(row.name);
  return {
    id: s(row.id),
    name,
    grade_level: Number(row.grade_level ?? gradeFromName(name) ?? 0),
    academic_year_id: s(row.academic_year_id),
    homeroom_teacher_id: (row.homeroom_teacher_id as string | null) ?? null,
    capacity:
      row.capacity === null || row.capacity === undefined || row.capacity === ''
        ? null
        : Number(row.capacity),
  };
}

export function mapAcademicYearRow(row: Row): AcademicYear {
  return {
    id: s(row.id),
    name: s(row.name ?? row.label),
    semester: Number(row.semester ?? 1),
    start_date: s(row.start_date ?? row.starts_on),
    end_date: s(row.end_date ?? row.ends_on),
    is_active: Boolean(row.is_active ?? row.active ?? false),
  };
}

export async function academicYearDbPayload(input: {
  name: string;
  semester: number;
  start_date: string;
  end_date: string;
}): Promise<Record<string, unknown>> {
  const shape = await dbShape();
  if (shape === 'ep') return { ...input };
  return {
    label: input.name,
    semester: input.semester,
    starts_on: input.start_date,
    ends_on: input.end_date,
  };
}

/** Petakan role portal/ep menjadi role E-PRESENSI; null bila tak berhak (mis. siswa). */
export function mappedEpresensiRole(rawRole: unknown): Role | null {
  const r = s(rawRole);
  if (r === 'administrator') return 'administrator';
  if (['teacher', 'admin_pengelola', 'guru', 'wali_kelas', 'kepala_sekolah'].includes(r)) return 'teacher';
  return null;
}

export function mapProfileRow(row: Row): Profile {
  return {
    id: s(row.id),
    email: s(row.email),
    full_name: s(row.full_name ?? row.name),
    role: (mappedEpresensiRole(row.role) ?? 'teacher') as Role,
    is_active: Boolean(row.is_active ?? row.active ?? true),
    phone: (row.phone as string | null) ?? (row.whatsapp as string | null) ?? null,
    staff_category: typeof row.staff_category === 'string' ? row.staff_category : null,
    extra_duties: Array.isArray(row.extra_duties) ? (row.extra_duties as string[]) : [],
    is_super_admin: row.is_super_admin === true,
    created_at: s(row.created_at),
    updated_at: s(row.updated_at),
  };
}

export async function profileDbPayload(input: { full_name: string; phone: string | null }): Promise<Record<string, unknown>> {
  const shape = await dbShape();
  if (shape === 'ep') return { full_name: input.full_name, phone: input.phone };
  return { full_name: input.full_name, name: input.full_name, phone: input.phone };
}
