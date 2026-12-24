import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  parseDelimited,
  parseStudentImportFile,
  parseStudentRows,
  studentWriteRows,
  STUDENT_IMPORT_SAMPLE_CSV,
  type StudentImportOptions
} from '../lib/studentImport';
import type { ClassRow, Student } from '../lib/types';

const classes: ClassRow[] = [
  {
    id: 'class-7a',
    name: '7A',
    grade_level: 7,
    academic_year_id: 'year-1',
    homeroom_teacher_id: null,
    capacity: 32
  },
  {
    id: 'class-8b',
    name: '8B',
    grade_level: 8,
    academic_year_id: 'year-1',
    homeroom_teacher_id: null,
    capacity: 32
  }
];

const existing: Student[] = [
  {
    id: 'student-1',
    nis: '1001',
    nisn: '1234567890',
    full_name: 'Siswa Lama',
    class_id: 'class-7a',
    gender: 'male',
    date_of_birth: '2009-01-01',
    is_active: true,
    photo_path: null,
    portal_email: null
  }
];

const options = (overrides: Partial<StudentImportOptions> = {}): StudentImportOptions => ({
  classes,
  existing,
  updateExisting: false,
  ...overrides
});

describe('impor data siswa', () => {
  it('mengimpor email portal siswa (kolom opsional) dan mempertahankan yang lama saat kosong', () => {
    const existingWithPortal = [{ ...existing[0], portal_email: 'lama@siswa.sch.id' }];
    const withPortal = parseStudentRows(
      parseDelimited('NISN;Nama;Email Portal\n1234567890;Siswa Lama;Anak@Siswa.Sch.id\n'),
      options({ existing: existingWithPortal, updateExisting: true })
    );
    expect(withPortal.rows[0].action).toBe('update');
    expect(withPortal.rows[0].errors).toEqual([]);
    expect(withPortal.rows[0].portal_email).toBe('anak@siswa.sch.id');

    const withoutPortal = parseStudentRows(
      parseDelimited('NISN;Nama\n1234567890;Siswa Lama\n'),
      options({ existing: existingWithPortal, updateExisting: true })
    );
    expect(withoutPortal.rows[0].portal_email).toBe('lama@siswa.sch.id');

    const invalidPortal = parseStudentRows(
      parseDelimited('NISN;Nama;Email Portal\n1234567890;Siswa Lama;bukan-email\n'),
      options({ existing: existingWithPortal, updateExisting: true })
    );
    expect(invalidPortal.rows[0].errors.join(' ')).toMatch(/email/i);
  });

  it('mendeteksi pemisah koma, titik koma, tab, dan pipa', () => {
    expect(parseDelimited('NIS,Nama\n1001,"Nama, Lengkap"')).toEqual([
      ['NIS', 'Nama'],
      ['1001', 'Nama, Lengkap']
    ]);
    expect(parseDelimited('NIS;Nama\n1002;Dua')[1]).toEqual(['1002', 'Dua']);
    expect(parseDelimited('NIS\tNama\n1003\tTiga')[1]).toEqual(['1003', 'Tiga']);
    expect(parseDelimited('NIS|Nama\n1004|Empat')[1]).toEqual(['1004', 'Empat']);
  });

  it('membaca BOM, baris kosong, dan kutip ganda', () => {
    const rows = parseDelimited('\uFEFFNIS;Nama\r\n1005;"Nama ""Satu"""\r\n\r\n');
    expect(rows).toEqual([
      ['NIS', 'Nama'],
      ['1005', 'Nama "Satu"']
    ]);
  });

  it('menolak berkas tanpa kolom wajib', () => {
    expect(parseStudentRows([['NIS', 'Kelas'], ['1006', '7A']], options()).message).toContain('NISN');
    expect(parseStudentRows([['Nama'], ['Siswa']], options()).message).toContain('NISN');
    expect(parseStudentRows([['NISN'], ['1234567890']], options()).message).toContain('Nama');
  });

  it('menolak baris tanpa NISN dan membiarkan NIS kosong', () => {
    const rows = parseDelimited('NIS;NISN;Nama\n;1111111111;Siswa Tuju\n1008;;Siswa Tanpa NISN');
    const preview = parseStudentRows(rows, options());
    const writes = studentWriteRows(preview);
    expect(preview.rows[0].action).toBe('insert');
    expect(writes[0].payload.nis).toBeNull();
    expect(preview.rows[1].errors.join(' ')).toContain('NISN');
    expect(preview.rows[1].action).toBe('skip');
  });

  it('mengenali alias judul kolom bahasa Indonesia dan Inggris', () => {
    const rows = parseDelimited(
      'Nomor Induk Siswa;Nomor Induk Siswa Nasional;Nama Lengkap;Kelas;Jenis Kelamin;Tanggal Lahir;Status\n' +
        '2001;1234567899;Siswa Satu;Kelas 7 A;Perempuan;15/01/2009;Aktif'
    );
    const preview = parseStudentRows(rows, options());
    expect(preview.insertCount).toBe(1);
    expect(preview.rows[0]).toMatchObject({
      nis: '2001',
      nisn: '1234567899',
      full_name: 'Siswa Satu',
      class_id: 'class-7a',
      gender: 'female',
      date_of_birth: '2009-01-15',
      is_active: true
    });
  });

  it('mengenali judul kolom ekspor Dapodik (NIPD & Rombel)', () => {
    const rows = parseDelimited(
      'NIPD;NISN;NAMA;ROMBEL;JK;TANGGAL LAHIR\n' +
        '2002;1234567800;Siswa Dapodik;Kelas 7 A;L;20/02/2009'
    );
    const preview = parseStudentRows(rows, options());
    expect(preview.insertCount).toBe(1);
    expect(preview.rows[0]).toMatchObject({
      nis: '2002',
      full_name: 'Siswa Dapodik',
      class_id: 'class-7a',
      gender: 'male',
      date_of_birth: '2009-02-20'
    });
  });

  it('menandai siswa yang sudah ada untuk dilewati atau diperbarui', () => {
    const rows = parseDelimited('NIS;NISN;Nama\n1001;1234567890;Siswa Lama');
    expect(parseStudentRows(rows, options()).rows[0]).toMatchObject({
      action: 'skip',
      matchId: 'student-1'
    });
    expect(
      parseStudentRows(rows, options()).rows[0].warnings.join(' ').toLowerCase()
    ).toContain('sudah ada siswa');
    expect(parseStudentRows(rows, options({ updateExisting: true })).rows[0]).toMatchObject({
      action: 'update',
      matchId: 'student-1'
    });
  });

  it('menolak NIS/NISN yang cocok dengan dua siswa berbeda', () => {
    const other = { ...existing[0], id: 'student-2', nis: '1002', nisn: '9876543210' };
    const rows = parseDelimited('NIS;NISN;Nama\n1002;1234567890;Siswa Baru');
    const row = parseStudentRows(rows, options({ existing: [...existing, other] })).rows[0];
    expect(row.action).toBe('skip');
    expect(row.errors.join(' ')).toContain('dua siswa berbeda');
  });

  it('mendeteksi duplikat di dalam berkas', () => {
    const rows = parseDelimited('NIS;NISN;Nama\n2002;1111111111;Satu\n2002;2222222222;Dua');
    const preview = parseStudentRows(rows, options());
    expect(preview.insertCount).toBe(1);
    expect(preview.skipCount).toBe(1);
    expect(preview.rows[1].errors.join(' ')).toContain('duplikat di berkas');
  });

  it('memberi peringatan kelas yang tidak ditemukan tanpa membatalkan baris', () => {
    const preview = parseStudentRows(
      parseDelimited('NIS;NISN;Nama;Kelas\n2003;1111111111;Siswa Tiga;9C'),
      options()
    );
    expect(preview.insertCount).toBe(1);
    expect(preview.rows[0].class_id).toBeNull();
    expect(preview.rows[0].warnings.join(' ')).toContain('9C');
  });

  it('menolak tanggal, jenis kelamin, dan status yang tidak valid', () => {
    const preview = parseStudentRows(
      parseDelimited('NIS;NISN;Nama;Jenis Kelamin;Tanggal Lahir;Status\n2004;1111111111;Siswa Empat;X;31/02/2009;Mungkin'),
      options()
    );
    expect(preview.skipCount).toBe(1);
    const message = preview.rows[0].errors.join(' ');
    expect(message).toContain('Tanggal lahir tidak valid');
    expect(message).toContain('Jenis kelamin');
    expect(message).toContain('Status');
  });

  it('hanya menyiapkan baris yang valid untuk ditulis', () => {
    const preview = parseStudentRows(
      parseDelimited('NIS;NISN;Nama;Kelas;Jenis Kelamin;Tanggal Lahir;Status\n' +
        '1001;1234567890;Siswa Lama;7A;L;2009-01-01;Aktif\n' +
        '2005;1234567891;Siswa Baru;8B;;;Aktif\n' +
        '2006;1234567892;Siswa Dua;8B;P;;Nonaktif'),
      options({ updateExisting: true })
    );
    const writes = studentWriteRows(preview);
    expect(writes).toHaveLength(3);
    expect(writes[0]).toMatchObject({ matchId: 'student-1', payload: { nis: '1001' } });
    expect(writes[1]).toMatchObject({
      matchId: null,
      payload: { nis: '2005', class_id: 'class-8b', gender: null, date_of_birth: null }
    });
    expect(writes[2]).toMatchObject({
      matchId: null,
      payload: { nis: '2006', is_active: false, gender: 'female' }
    });
  });

  it('contoh CSV dapat langsung dipakai', () => {
    const preview = parseStudentRows(parseDelimited(STUDENT_IMPORT_SAMPLE_CSV), options());
    // Baris pertama contoh memakai NISN yang sama dengan data siswa lama dummy.
    expect(preview.total).toBe(2);
    expect(preview.insertCount).toBe(1);
    expect(preview.skipCount).toBe(1);
    expect(preview.message).toBeNull();
  });
});

describe('impor Excel', () => {
  it('membaca .xlsx lembar pertama menjadi teks terdelimitasi', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['nis', 'nama', 'kelas'],
      ['1001', 'Budi Santoso', '7A']
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Siswa');
    const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as Uint8Array;
    const file = new File([buffer as unknown as BlobPart], 'siswa.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const text = await parseStudentImportFile(file);
    expect(text).toContain('Budi Santoso');
    expect(text).toContain('nama');
  });
});
