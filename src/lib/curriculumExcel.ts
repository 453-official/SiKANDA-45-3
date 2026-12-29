import { normalizeSubjectName } from './curriculum';
import { classNameError } from './validation';
import { validateClassCapacity } from './curriculum';
import type { ClassRow, Profile, Subject, TeachingAssignment } from './types';

/**
 * Kurikulum K3: template & impor Excel untuk data kurikulum dasar.
 * Impor jadwal sudah ada di modul Jadwal (tab Jadwal Pelajaran) dan tidak
 * diduplikasi di sini. Fungsi di berkas ini murni: mengubah baris lembar
 * pertama menjadi rencana simpan + daftar kesalahan berbahasa Indonesia;
 * penyimpanan dilakukan panel setelah pengguna melihat pratinjau.
 */

type Cell = string;

function normalizeCell(value: unknown): Cell {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(value);
  return String(value).trim();
}

function toRows(rawRows: unknown[][]): Cell[][] {
  return rawRows.map((row) => (Array.isArray(row) ? row : []).map(normalizeCell));
}

function findHeader(rows: Cell[][], mustInclude: string[]): number {
  return rows.findIndex((row) =>
    mustInclude.every((needle) =>
      row.some((c) => c.toLowerCase().includes(needle))
    )
  );
}

function colIndex(header: Cell[], ...needles: string[]): number {
  return header.findIndex((c) => needles.some((n) => c.toLowerCase().includes(n)));
}

function findByName<T>(items: T[], wanted: string, getName: (item: T) => string): T | null {
  const target = wanted.trim().toLowerCase();
  if (!target) return null;
  return items.find((item) => getName(item).trim().toLowerCase() === target) ?? null;
}

// ---------------------------------------------------------------------------
// Template mapel
// ---------------------------------------------------------------------------

export const SUBJECT_TEMPLATE_HEADERS = ['Nama Mata Pelajaran', 'Kode'];
export const SUBJECT_TEMPLATE_EXAMPLES: string[][] = [
  ['Matematika', 'MTK'],
  ['Bahasa Indonesia', 'BIN']
];

export interface SubjectImportPlan {
  toCreate: Array<{ name: string; code: string }>;
  errors: string[];
  skipped: string[];
}

export function parseSubjectImportRows(rawRows: unknown[][], existing: Subject[]): SubjectImportPlan {
  const errors: string[] = [];
  const skipped: string[] = [];
  const rows = toRows(rawRows);
  const headerIndex = findHeader(rows, ['mata pelajaran']);
  if (headerIndex < 0) {
    return {
      toCreate: [],
      errors: ['Baris judul tidak ditemukan. Sediakan kolom: Nama Mata Pelajaran, Kode.'],
      skipped: []
    };
  }
  const header = rows[headerIndex].map((c) => c.toLowerCase());
  const nameCol = header.findIndex((c) => c.includes('mata pelajaran') || c.includes('nama'));
  const codeCol = header.findIndex((c) => c.includes('kode'));
  if (nameCol < 0) {
    return { toCreate: [], errors: ['Kolom Nama Mata Pelajaran tidak ditemukan.'], skipped: [] };
  }
  const existingNames = new Map(existing.map((s) => [normalizeSubjectName(s.name), s.name]));
  const seen = new Set<string>();
  const toCreate: SubjectImportPlan['toCreate'] = [];
  rows.forEach((row, index) => {
    if (index <= headerIndex) return;
    if (row.every((c) => c === '')) return;
    const line = index + 1;
    const name = (row[nameCol] ?? '').trim();
    const code = codeCol >= 0 ? (row[codeCol] ?? '').trim() : '';
    if (name.length < 2 || name.length > 80) {
      errors.push(`Baris ${line}: nama mata pelajaran harus 2–80 karakter.`);
      return;
    }
    if (code.length > 20) {
      errors.push(`Baris ${line}: kode "${name}" melebihi 20 karakter.`);
      return;
    }
    const key = normalizeSubjectName(name);
    if (seen.has(key)) {
      errors.push(`Baris ${line}: mata pelajaran "${name}" tertulis dua kali dalam berkas.`);
      return;
    }
    seen.add(key);
    if (existingNames.has(key)) {
      skipped.push(`"${name}" sudah ada sebagai ${existingNames.get(key)}, dilewati.`);
      return;
    }
    toCreate.push({ name, code });
  });
  return { toCreate, errors, skipped };
}

// ---------------------------------------------------------------------------
// Template penugasan guru
// ---------------------------------------------------------------------------

export const ASSIGNMENT_TEMPLATE_HEADERS = ['Kelas', 'Mata Pelajaran', 'Guru', 'Tahun Pelajaran'];
export const ASSIGNMENT_TEMPLATE_EXAMPLES: string[][] = [
  ['7A', 'Matematika', 'Nama Guru', '2026/2027']
];

export interface AssignmentImportRow {
  class_id: string;
  subject_id: string;
  teacher_id: string | null;
  academic_year_id: string;
  existingId: string | null;
  /** guru dari berkas berbeda dengan penugasan yang sudah ada */
  changesTeacher: boolean;
}

export interface AssignmentImportPlan {
  rows: AssignmentImportRow[];
  errors: string[];
}

export function parseAssignmentImportRows(
  rawRows: unknown[][],
  ctx: {
    classes: ClassRow[];
    subjects: Subject[];
    teachers: Profile[];
    assignments: TeachingAssignment[];
    /** id tahun pelajaran -> nama, mis. "2026/2027" */
    yearsByName: Array<{ id: string; name: string }>;
    defaultYearId: string;
  }
): AssignmentImportPlan {
  const errors: string[] = [];
  const rowsOut: AssignmentImportRow[] = [];
  const rows = toRows(rawRows);
  const headerIndex = findHeader(rows, ['kelas', 'mata pelajaran']);
  if (headerIndex < 0) {
    return {
      rows: [],
      errors: ['Baris judul tidak ditemukan. Sediakan kolom: Kelas, Mata Pelajaran, Guru, Tahun Pelajaran.']
    };
  }
  const header = rows[headerIndex].map((c) => c.toLowerCase());
  const classCol = colIndex(header, 'kelas', 'rombel');
  const subjectCol = colIndex(header, 'mata pelajaran', 'mapel');
  const teacherCol = colIndex(header, 'guru', 'pengampu');
  const yearCol = colIndex(header, 'tahun');
  if (classCol < 0 || subjectCol < 0) {
    return { rows: [], errors: ['Kolom Kelas dan Mata Pelajaran wajib ada.'] };
  }
  const seenKeys = new Set<string>();
  rows.forEach((row, index) => {
    if (index <= headerIndex) return;
    if (row.every((c) => c === '')) return;
    const line = index + 1;
    const className = row[classCol] ?? '';
    const subjectName = row[subjectCol] ?? '';
    const teacherName = teacherCol >= 0 ? row[teacherCol] ?? '' : '';
    const yearName = yearCol >= 0 ? row[yearCol] ?? '' : '';
    const year = yearName
      ? ctx.yearsByName.find((y) => y.name.trim().toLowerCase() === yearName.toLowerCase())
      : ctx.yearsByName.find((y) => y.id === ctx.defaultYearId);
    if (!year) {
      errors.push(`Baris ${line}: tahun pelajaran "${yearName}" tidak ditemukan.`);
      return;
    }
    const kelas = findByName(
      ctx.classes.filter((c) => c.academic_year_id === year.id),
      className,
      (c) => c.name
    );
    if (!kelas) {
      errors.push(`Baris ${line}: kelas "${className}" tidak ditemukan pada tahun ${year.name}.`);
      return;
    }
    const subject = findByName(ctx.subjects, subjectName, (s) => s.name);
    if (!subject) {
      errors.push(`Baris ${line}: mata pelajaran "${subjectName}" tidak ditemukan.`);
      return;
    }
    let teacherId: string | null = null;
    if (teacherName) {
      const teacher = findByName(ctx.teachers, teacherName, (t) => t.full_name);
      if (!teacher) {
        errors.push(`Baris ${line}: guru "${teacherName}" tidak ditemukan.`);
        return;
      }
      teacherId = teacher.id;
    }
    const key = `${kelas.id}|${subject.id}|${year.id}`;
    if (seenKeys.has(key)) {
      errors.push(`Baris ${line}: penugasan ${kelas.name} + ${subject.name} tertulis dua kali.`);
      return;
    }
    seenKeys.add(key);
    const existing = ctx.assignments.find(
      (a) =>
        a.class_id === kelas.id && a.subject_id === subject.id && a.academic_year_id === year.id
    );
    rowsOut.push({
      class_id: kelas.id,
      subject_id: subject.id,
      teacher_id: teacherId,
      academic_year_id: year.id,
      existingId: existing?.id ?? null,
      changesTeacher: Boolean(existing && (existing.teacher_id ?? null) !== teacherId)
    });
  });
  return { rows: rowsOut, errors };
}

// ---------------------------------------------------------------------------
// Template rombel
// ---------------------------------------------------------------------------

export const CLASS_TEMPLATE_HEADERS = ['Nama Kelas', 'Tingkat', 'Kapasitas', 'Wali Kelas'];
export const CLASS_TEMPLATE_EXAMPLES: string[][] = [['7A', '7', '32', 'Nama Wali Kelas']];

export interface ClassImportRow {
  name: string;
  capacity: number;
  homeroom_teacher_id: string | null;
  existingId: string | null;
}

export interface ClassImportPlan {
  rows: ClassImportRow[];
  errors: string[];
}

export function parseClassImportRows(
  rawRows: unknown[][],
  ctx: { classes: ClassRow[]; teachers: Profile[]; academicYearId: string }
): ClassImportPlan {
  const errors: string[] = [];
  const rowsOut: ClassImportRow[] = [];
  const rows = toRows(rawRows);
  const headerIndex = findHeader(rows, ['kelas']);
  if (headerIndex < 0) {
    return {
      rows: [],
      errors: ['Baris judul tidak ditemukan. Sediakan kolom: Nama Kelas, Tingkat, Kapasitas, Wali Kelas.']
    };
  }
  const header = rows[headerIndex].map((c) => c.toLowerCase());
  const nameCol = colIndex(header, 'nama kelas', 'kelas');
  const capacityCol = colIndex(header, 'kapasitas', 'kuota');
  const homeroomCol = colIndex(header, 'wali');
  if (nameCol < 0) {
    return { rows: [], errors: ['Kolom Nama Kelas tidak ditemukan.'] };
  }
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    if (index <= headerIndex) return;
    if (row.every((c) => c === '')) return;
    const line = index + 1;
    const name = (row[nameCol] ?? '').trim().toUpperCase();
    const nameError = classNameError(name);
    if (nameError) {
      errors.push(`Baris ${line}: ${nameError}`);
      return;
    }
    if (seen.has(name)) {
      errors.push(`Baris ${line}: kelas "${name}" tertulis dua kali.`);
      return;
    }
    seen.add(name);
    const capacityRaw = capacityCol >= 0 ? row[capacityCol] ?? '' : '';
    const capacity = capacityRaw === '' ? 32 : Number(capacityRaw);
    const capacityError = validateClassCapacity(capacity);
    if (capacityError) {
      errors.push(`Baris ${line}: kapasitas kelas ${name} — ${capacityError}`);
      return;
    }
    const homeroomName = homeroomCol >= 0 ? row[homeroomCol] ?? '' : '';
    let homeroomId: string | null = null;
    if (homeroomName) {
      const teacher = findByName(ctx.teachers, homeroomName, (t) => t.full_name);
      if (!teacher) {
        errors.push(`Baris ${line}: wali kelas "${homeroomName}" tidak ditemukan.`);
        return;
      }
      homeroomId = teacher.id;
    }
    const existing = ctx.classes.find(
      (c) => c.academic_year_id === ctx.academicYearId && c.name.toUpperCase() === name
    );
    rowsOut.push({
      name,
      capacity,
      homeroom_teacher_id: homeroomId,
      existingId: existing?.id ?? null
    });
  });
  return { rows: rowsOut, errors };
}
