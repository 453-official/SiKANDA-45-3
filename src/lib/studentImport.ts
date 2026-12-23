import type { ClassRow, Student } from './types';
import { contactEmailError, nameError, nisError, nisnError } from './validation';

/** Batas aman berkas yang dibaca di browser (2 MB, sekitar 2000 baris). */
export const STUDENT_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const STUDENT_IMPORT_MAX_ROWS = 2000;

export type StudentImportAction = 'insert' | 'update' | 'skip';

export interface StudentImportRow {
  /** Nomor baris pada spreadsheet (baris judul = 1). */
  rowNumber: number;
  nis: string;
  nisn: string | null;
  full_name: string;
  className: string;
  class_id: string | null;
  gender: Student['gender'];
  date_of_birth: string | null;
  is_active: boolean;
  portal_email: string | null;
  action: StudentImportAction;
  matchId: string | null;
  errors: string[];
  warnings: string[];
}

export interface StudentImportPreview {
  headers: string[];
  rows: StudentImportRow[];
  total: number;
  insertCount: number;
  updateCount: number;
  skipCount: number;
  /** Pesan untuk berkas kosong, judul kolom salah, atau terlalu banyak baris. */
  message: string | null;
}

/**
 * Baca berkas impor menjadi teks terdelimitasi. CSV/TSV dibaca sebagai teks;
 * .xlsx/.xls diparse dengan SheetJS (dimuat malas) dari lembar pertama.
 */
export async function parseStudentImportFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const XLSX = await import('xlsx');
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!firstSheet) throw new Error('Berkas Excel tidak memiliki lembar kerja.');
    return XLSX.utils.sheet_to_csv(firstSheet, { FS: '\t' });
  }
  return file.text();
}

export interface StudentImportOptions {
  classes: ClassRow[];
  existing: Student[];
  updateExisting: boolean;
}

type Column = 'nis' | 'nisn' | 'fullName' | 'className' | 'gender' | 'dob' | 'status' | 'portalEmail';

const HEADER_ALIASES: Record<Column, string[]> = {
  nis: ['nis', 'nipd', 'nomor_induk_siswa', 'nomor_induk', 'no_induk'],
  nisn: ['nisn', 'nomor_induk_siswa_nasional', 'no_induk_nasional'],
  fullName: ['nama', 'nama_lengkap', 'nama_siswa', 'full_name', 'fullname', 'name'],
  className: ['kelas', 'nama_kelas', 'rombel', 'rombongan_belajar', 'class', 'class_name'],
  gender: ['jenis_kelamin', 'jk', 'gender', 'sex'],
  dob: ['tanggal_lahir', 'tgl_lahir', 'date_of_birth', 'birth_date', 'dob'],
  status: ['status', 'aktif', 'is_active', 'active', 'keaktifan'],
  portalEmail: ['email_portal', 'portal_email', 'email_siswa', 'email']
};

const GENDERS = new Map<string, Student['gender']>([
  ['l', 'male'],
  ['laki-laki', 'male'],
  ['laki laki', 'male'],
  ['pria', 'male'],
  ['male', 'male'],
  ['m', 'male'],
  ['p', 'female'],
  ['perempuan', 'female'],
  ['wanita', 'female'],
  ['female', 'female'],
  ['f', 'female']
]);

const ACTIVE_VALUES = new Set(['1', 'true', 'aktif', 'active', 'ya', 'yes', 'y']);
const INACTIVE_VALUES = new Set(['0', 'false', 'nonaktif', 'tidak_aktif', 'inactive', 'no', 'n']);

function normalizeKey(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeClass(value: string): string {
  return normalizeKey(value).replace(/^kelas_/, '').replace(/_/g, '');
}

function detectDelimiter(text: string): string {
  const line = text.split(/\r?\n/, 1)[0] ?? '';
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = -1;
  for (const candidate of candidates) {
    const count = line.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return bestCount > 0 ? best : ',';
}

/** Parser CSV/TSV sederhana: mendukung kutip ganda, koma di dalam kutip, dan BOM. */
export function parseDelimited(text: string, delimiter?: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const separator = delimiter ?? detectDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < clean.length; index += 1) {
    const char = clean[index];
    if (quoted) {
      if (char === '"') {
        if (clean[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.trim() === '') {
      quoted = true;
      continue;
    }
    if (char === separator) {
      row.push(field);
      field = '';
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      continue;
    }
    field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows
    .map((cells) => cells.map((cell) => cell.trim()))
    .filter((cells) => cells.some((cell) => cell.length > 0));
}

function mapHeaders(headerRow: string[]): Partial<Record<Column, number>> {
  const columns: Partial<Record<Column, number>> = {};
  headerRow.forEach((header, index) => {
    const key = normalizeKey(header);
    (Object.keys(HEADER_ALIASES) as Column[]).forEach((column) => {
      if (columns[column] === undefined && HEADER_ALIASES[column].includes(key)) {
        columns[column] = index;
      }
    });
  });
  return columns;
}

function parseIsoDate(value: string): { value: string | null; error: string | null } {
  const raw = value.trim();
  if (!raw) return { value: null, error: null };

  let match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let year = 0;
  let month = 0;
  let day = 0;
  if (match) {
    [, year, month, day] = match.map(Number);
  } else {
    match = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (match) {
      day = Number(match[1]);
      month = Number(match[2]);
      year = Number(match[3]);
    }
  }
  if (!year) return { value: null, error: 'Tanggal lahir harus YYYY-MM-DD atau DD/MM/YYYY.' };

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    return { value: null, error: 'Tanggal lahir tidak valid.' };
  }
  return { value: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, error: null };
}

function emptyPreview(headers: string[] = [], message: string | null = null): StudentImportPreview {
  return { headers, rows: [], total: 0, insertCount: 0, updateCount: 0, skipCount: 0, message };
}

/**
 * Mengubah baris CSV/TSV menjadi pratinjau siswa yang siap disimpan.
 * NIS/NISN dipakai untuk mendeteksi duplikat di berkas dan di database.
 */
export function parseStudentRows(allRows: string[][], options: StudentImportOptions): StudentImportPreview {
  const rows = allRows.filter((cells) => cells.some((cell) => cell.trim().length > 0));
  if (rows.length === 0) return emptyPreview([], 'Berkas kosong atau tidak ada baris data.');

  const headers = rows[0].map((cell) => cell.trim());
  const columns = mapHeaders(headers);
  if (columns.nisn === undefined) {
    return emptyPreview(headers, 'Kolom "NISN" wajib ada pada baris pertama (NISN adalah identitas utama siswa).');
  }
  if (columns.fullName === undefined) {
    return emptyPreview(headers, 'Kolom "Nama" wajib ada pada baris pertama.');
  }

  const dataRows = rows.slice(1);
  if (dataRows.length === 0) return emptyPreview(headers, 'Tidak ada baris data setelah baris judul.');
  if (dataRows.length > STUDENT_IMPORT_MAX_ROWS) {
    return emptyPreview(headers, `Maksimal ${STUDENT_IMPORT_MAX_ROWS} siswa per berkas.`);
  }

  const classById = new Map(options.classes.map((item) => [normalizeClass(item.name), item.id]));
  const existingByNis = new Map(
    options.existing
      .map((item) => [(item.nis ?? '').trim().toUpperCase(), item.id] as const)
      .filter(([key]) => key)
  );
  const existingByNisn = new Map(
    options.existing
      .map((item) => [item.nisn?.trim() ?? '', item.id] as const)
      .filter(([key]) => key.length > 0)
  );
  const seenNis = new Map<string, number>();
  const seenNisn = new Map<string, number>();
  const preview = emptyPreview(headers);

  dataRows.forEach((cells, index) => {
    const read = (column: Column): string => {
      const position = columns[column];
      return position === undefined ? '' : (cells[position] ?? '').trim();
    };

    const nis = read('nis');
    const nisn = read('nisn');
    const fullName = read('fullName');
    const className = read('className');
    const genderRaw = read('gender').toLowerCase().replace(/\s+/g, ' ');
    const dobRaw = read('dob');
    const statusRaw = read('status').toLowerCase().replace(/\s+/g, '_');
    const portalEmailRaw = read('portalEmail').toLowerCase();

    if (!nis && !fullName && !nisn && !className) return;

    const errors: string[] = [];
    const warnings: string[] = [];

    const invalidNis = nisError(nis);
    if (invalidNis) errors.push(invalidNis);
    const invalidNisn = nisnError(nisn);
    if (invalidNisn) errors.push(invalidNisn);
    const invalidName = nameError(fullName);
    if (invalidName) errors.push(invalidName);

    if (portalEmailRaw) {
      const invalidPortalEmail = contactEmailError(portalEmailRaw);
      if (invalidPortalEmail) errors.push(invalidPortalEmail);
    }

    const date = parseIsoDate(dobRaw);
    if (date.error) errors.push(date.error);

    let gender: Student['gender'] = null;
    if (genderRaw) {
      gender = GENDERS.get(genderRaw) ?? null;
      if (!gender) errors.push(`Jenis kelamin "${genderRaw}" tidak dikenal (isi L/P).`);
    }

    let isActive = true;
    if (statusRaw) {
      if (ACTIVE_VALUES.has(statusRaw)) isActive = true;
      else if (INACTIVE_VALUES.has(statusRaw)) isActive = false;
      else errors.push(`Status "${statusRaw}" tidak dikenal (isi Aktif/Nonaktif).`);
    }

    let classId: string | null = null;
    if (className) {
      classId = classById.get(normalizeClass(className)) ?? null;
      if (!classId) warnings.push(`Kelas "${className}" tidak ditemukan; akan dikosongkan.`);
    }

    const nisKey = nis.toUpperCase();
    if (nisKey && seenNis.has(nisKey)) {
      errors.push(`NIS duplikat di berkas (baris ${seenNis.get(nisKey)}).`);
    } else if (nisKey) {
      seenNis.set(nisKey, index + 2);
    }
    const nisnKey = nisn;
    if (nisnKey && seenNisn.has(nisnKey)) {
      errors.push(`NISN duplikat di berkas (baris ${seenNisn.get(nisnKey)}).`);
    } else if (nisnKey) {
      seenNisn.set(nisnKey, index + 2);
    }

    const nisMatch = nisKey ? existingByNis.get(nisKey) : undefined;
    const nisnMatch = nisnKey ? existingByNisn.get(nisnKey) : undefined;
    // Utamakan NISN (identitas utama/jejak digital) bila tersedia, lalu NIS.
    const matchId = (nisnKey ? nisnMatch : undefined) ?? nisMatch ?? (nisnKey ? undefined : nisnMatch) ?? null;
    if (nisMatch && nisnMatch && nisMatch !== nisnMatch) {
      errors.push('NIS dan NISN cocok dengan dua siswa berbeda di database.');
    }

    // Untuk baris yang cocok (update), kolom kosong tidak menimpa data lama.
    const existingStudent = matchId ? options.existing.find((s) => s.id === matchId) : undefined;
    let outNis = nis;
    let outNisn = nisn || null;
    let outName = fullName;
    let outClassId = classId;
    let outGender = gender;
    let outDob = date.value;
    let outActive = isActive;
    let outPortalEmail: string | null = portalEmailRaw || null;
    if (existingStudent) {
      if (!nis) outNis = existingStudent.nis ?? '';
      if (!nisn) outNisn = existingStudent.nisn ?? null;
      if (!fullName) outName = existingStudent.full_name;
      if (!className) outClassId = existingStudent.class_id ?? null;
      if (!genderRaw) outGender = existingStudent.gender ?? null;
      if (!dobRaw) outDob = existingStudent.date_of_birth ?? null;
      if (!statusRaw) outActive = existingStudent.is_active;
      if (!portalEmailRaw) outPortalEmail = existingStudent.portal_email ?? null;
      // jika kelas ditulis tapi tidak ditemukan, jangan hapus kelas lama
      if (className && !classId) outClassId = existingStudent.class_id ?? null;
    }

    // Baris baru: NISN wajib (identitas utama), NIS opsional.
    if (!matchId) {
      if (!outNisn) errors.push('NISN wajib untuk siswa baru.');
      if (!outName) errors.push('Nama wajib untuk siswa baru.');
    }

    let action: StudentImportAction = errors.length > 0 ? 'skip' : matchId ? 'update' : 'insert';
    if (action === 'update' && !options.updateExisting) {
      action = 'skip';
      warnings.push('Sudah ada siswa dengan NIS/NISN ini di database; baris dilewati.');
    }
    preview.rows.push({
      rowNumber: index + 2,
      nis: outNis,
      nisn: outNisn,
      full_name: outName,
      className,
      class_id: outClassId,
      gender: outGender,
      date_of_birth: outDob,
      is_active: outActive,
      portal_email: outPortalEmail,
      action,
      matchId,
      errors,
      warnings
    });
    preview.total += 1;
    if (action === 'insert') preview.insertCount += 1;
    else if (action === 'update') preview.updateCount += 1;
    else preview.skipCount += 1;
  });

  if (preview.total === 0) preview.message = 'Tidak ada baris siswa yang bisa dibaca.';
  return preview;
}

export interface StudentWriteRow {
  rowNumber: number;
  matchId: string | null;
  payload: {
    nis: string | null;
    nisn: string | null;
    full_name: string;
    class_id: string | null;
    gender: Student['gender'];
    date_of_birth: string | null;
    is_active: boolean;
    portal_email: string | null;
  };
}

/** Baris yang lolos validasi, siap dikirim ke Supabase. NIS boleh kosong (null) bila tidak ada. */
export function studentWriteRows(preview: StudentImportPreview): StudentWriteRow[] {
  return preview.rows
    .filter((row) => row.action !== 'skip')
    .map((row) => ({
      rowNumber: row.rowNumber,
      matchId: row.matchId,
      payload: {
        nis: row.nis.trim() || null,
        nisn: row.nisn?.trim() || null,
        full_name: row.full_name.trim(),
        class_id: row.class_id,
        gender: row.gender,
        date_of_birth: row.date_of_birth,
        is_active: row.is_active,
        portal_email: row.portal_email?.trim().toLowerCase() || null
      }
    }));
}

export const STUDENT_IMPORT_SAMPLE_CSV = [
  'NISN;NIS;Nama;Kelas;Jenis Kelamin;Tanggal Lahir;Status',
  '1234567890;12345;Nama Siswa Contoh;7A;L;2009-01-15;Aktif',
  '1234567891;12346;Siswa Kedua;8B;P;02/03/2008;Nonaktif'
].join('\r\n');
