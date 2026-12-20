import { describe, expect, it } from 'vitest';
import {
  buildDocumentSnapshot,
  buildDocxBlob,
  composeSchoolIdentity,
  docxBytesContain,
  formatLetterNumber,
  formatTanggalPanjang,
  normalizeFieldsSchema,
  paginateDocPages,
  prefillTemplateFields,
  classifyOfficialLine,
  placeFromAddress,
  regencyFromPlace,
  renderBodyLines,
  schoolLevelLabel,
  slugifyFieldKey,
  snapshotToDocxLines,
  splitPostalCode,
  type DocTemplate
} from '../lib/siasDocuments';

const template: DocTemplate = {
  id: 'tpl-1',
  category_id: 'cat-1',
  name: 'Surat Tugas Guru',
  code: 'ST',
  description: '',
  paper_format: 'A4',
  paper_width_mm: 210,
  paper_height_mm: 297,
  margin_top_mm: 20,
  margin_right_mm: 20,
  margin_bottom_mm: 20,
  margin_left_mm: 20,
  font_family: "'Times New Roman', Times, serif",
  font_size: 12,
  line_spacing: 1.5,
  alignment: 'justify',
  header_enabled: true,
  header_line: true,
  header_line_width: 2,
  footer_text: '',
  show_page_numbers: true,
  show_stamp_area: false,
  signatory_position: 'right',
  date_format: 'long',
  body_template: 'Menugaskan {{nama_penerima}} untuk {{maksud}}.\n- Pertama\n- Kedua',
  fields_schema: [],
  is_system: true,
  is_active: true,
  current_version: 3,
  created_by: null,
  created_at: '',
  updated_at: ''
};

describe('penomoran surat', () => {
  it('format 001/SMP.45.3/XII/2026 dan varian kode kategori', () => {
    expect(
      formatLetterNumber('{seq:03}/{inst}/{roman}/{year}', { seq: 1, code: '', institution: 'SMP.45.3', year: 2026, month: 12 })
    ).toBe('001/SMP.45.3/XII/2026');
    expect(
      formatLetterNumber('{seq:03}/{code}/{inst}/{roman}/{year}', { seq: 12, code: 'SK', institution: 'SMP.45.3', year: 2026, month: 3 })
    ).toBe('012/SK/SMP.45.3/III/2026');
    expect(
      formatLetterNumber('{seq:03}/{code}/{inst}/{roman}/{year}', { seq: 5, code: '', institution: 'SMP.45.3', year: 2026, month: 1 })
    ).toBe('005/SMP.45.3/I/2026');
  });

  it('bulan Romawi dan lebar urutan mengikuti pola', () => {
    expect(formatLetterNumber('{seq}/{roman}/{year}', { seq: 7, code: '', institution: '', year: 2027, month: 9 })).toBe('7/IX/2027');
    expect(formatLetterNumber('{seq:02}', { seq: 123, code: '', institution: '', year: 2026, month: 2 })).toBe('123');
  });
});

describe('tanggal surat', () => {
  it('format panjang, dmy, dan iso', () => {
    expect(formatTanggalPanjang('2026-12-17', 'long')).toBe('17 Desember 2026');
    expect(formatTanggalPanjang('2026-01-05', 'dmy')).toBe('05/01/2026');
    expect(formatTanggalPanjang('2026-01-05', 'iso')).toBe('2026-01-05');
    expect(formatTanggalPanjang('', 'long')).toBe('-');
  });
});

describe('skema formulir template', () => {
  it('membersihkan kunci, tipe, dan opsi', () => {
    const fields = normalizeFieldsSchema([
      { label: 'Nama Penerima', type: 'text', required: true },
      { label: 'Nama Penerima', type: 'tidak-valid' },
      { key: 'jenis-cuti!', label: 'Jenis Cuti', type: 'select', options: ['Tahunan', '', 'Sakit'] },
      { label: '', type: 'text' }
    ]);
    expect(fields).toHaveLength(3);
    expect(fields[0]).toMatchObject({ key: 'nama_penerima', required: true });
    expect(fields[1].key).toBe('nama_penerima_2');
    expect(fields[1].type).toBe('text');
    expect(fields[2].options).toEqual(['Tahunan', 'Sakit']);
    expect(slugifyFieldKey('Tanggal Kegiatan!', ['tanggal_kegiatan'])).toBe('tanggal_kegiatan_2');
  });
});

describe('render badan dan snapshot', () => {
  it('variabel diganti dan baris - menjadi bullet', () => {
    const lines = renderBodyLines(template.body_template, { nama_penerima: 'Budi', maksud: 'mengawas' });
    expect(lines[0]).toEqual({ kind: 'p', text: 'Menugaskan Budi untuk mengawas.' });
    expect(lines[1]).toEqual({ kind: 'bullet', text: 'Pertama' });
    expect(lines[2]).toEqual({ kind: 'bullet', text: 'Kedua' });
  });

  it('penanda # menjadi judul tengah, ## subjudul tengah, [[PAGEBREAK]] pemisah halaman', () => {
    const lines = renderBodyLines('# JUDUL UTAMA\n## sub judul\nIsi biasa.\n[[PAGEBREAK]]\n# LAMPIRAN\n- poin', {});
    expect(lines).toEqual([
      { kind: 'title', text: 'JUDUL UTAMA' },
      { kind: 'heading', text: 'sub judul' },
      { kind: 'p', text: 'Isi biasa.' },
      { kind: 'pagebreak', text: '' },
      { kind: 'title', text: 'LAMPIRAN' },
      { kind: 'bullet', text: 'poin' }
    ]);
  });

  it('snapshot membekukan nomor, kop, dan variabel sistem', () => {
    const snap = buildDocumentSnapshot({
      template,
      categoryName: 'Surat Tugas',
      data: { nama_penerima: 'Budi', maksud: 'mengawas' },
      settings: { schoolName: 'SMP X', foundationName: 'Yayasan Y', address: 'Lamongan', principalName: 'Kepala Z', logoUrl: null },
      letterNumber: '001/ST/SMP.45.3/XII/2026',
      docDate: '2026-12-17',
      place: 'Lamongan',
      title: 'Tugas mengawas',
      attachment: '',
      recipient: 'Budi',
      signatory: { name: 'Kepala Z', role: 'Kepala Sekolah', nip: '123' }
    });
    expect(snap.letterNumber).toBe('001/ST/SMP.45.3/XII/2026');
    expect(snap.data.nomor_surat).toBe('001/ST/SMP.45.3/XII/2026');
    expect(snap.data.tanggal_surat).toBe('17 Desember 2026');
    expect(snap.data.nama_kepala_sekolah).toBe('Kepala Z');
    expect(snap.bodyLines[0].text).toContain('Budi');
    expect(snap.templateVersion).toBe(3);
  });

  it('kop menyertakan baris identitas dan kontak bila diisi', () => {
    const snap = buildDocumentSnapshot({
      template,
      categoryName: 'Surat Tugas',
      data: {},
      settings: {
        schoolName: 'SMP X',
        foundationName: 'Yayasan Y',
        identityLine: 'NPSN : 12345678',
        accreditation: 'TERAKREDITASI',
        address: 'Lamongan',
        phone: '0812 3456',
        email: 'smp@x.id',
        website: 'smp.x.id',
        principalName: 'Kepala Z',
        logoUrl: null
      },
      letterNumber: null,
      docDate: '2026-12-17',
      place: 'Lamongan',
      title: 'Uji kop',
      attachment: '',
      recipient: '',
      signatory: { name: 'Kepala Z', role: 'Kepala Sekolah', nip: '' }
    });
    expect(snap.kop.identityLine).toBe('NPSN : 12345678');
    expect(snap.kop.accreditation).toBe('TERAKREDITASI');
    expect(snap.kop.phone).toBe('0812 3456');
    const docxLines = snapshotToDocxLines(snap).map((line) => line.text);
    const docxObjs = snapshotToDocxLines(snap);
    expect(docxObjs.find((line) => line.text === 'Alamat : Lamongan')?.sizePt).toBe(9);
    expect(docxObjs.find((line) => line.text === 'Telp : 0812 3456')?.sizePt).toBe(9);
    expect(docxLines).toContain('NPSN : 12345678');
    expect(docxLines).toContain('TERAKREDITASI');
    expect(docxLines).toContain('Alamat : Lamongan');
    expect(docxLines).toContain('Telp : 0812 3456');
    expect(
      docxLines.some(
        (line) => line.includes('Email : smp@x.id') && line.includes('Website : smp.x.id') && !line.includes('Telp')
      )
    ).toBe(true);
    expect(docxLines.some((line) => line.includes('Alamat :') && line.includes('Telp'))).toBe(false);
  });

  it('tempat surat ringkas di atas tanda tangan, bukan alamat lengkap', () => {
    const fullPlace = 'Jl. Raya Waduk Gondang, Ds. Majenang, Kec. Kedungpring, Kab. Lamongan, Prov. Jawa Timur 62272';
    const baseInput = {
      categoryName: 'Surat Tugas',
      data: {},
      settings: {
        schoolName: 'SMP X',
        foundationName: '',
        address: 'Lamongan',
        principalName: 'Kepala Z',
        logoUrl: null
      },
      letterNumber: null,
      docDate: '2026-12-17',
      place: fullPlace,
      title: 'Uji tempat',
      attachment: '',
      recipient: '',
      signatory: { name: 'Kepala Z', role: 'Kepala Sekolah', nip: '' }
    };
    const docxLines = snapshotToDocxLines(buildDocumentSnapshot({ template, ...baseInput })).map((line) => line.text);
    expect(docxLines).toContain('Kedungpring, 17 Desember 2026');
    expect(docxLines.some((line) => line.includes(fullPlace))).toBe(false);

    const skLines = snapshotToDocxLines(
      buildDocumentSnapshot({ template: { ...template, body_template: 'MEMUTUSKAN:\n- Satu' }, ...baseInput })
    ).map((line) => line.text);
    expect(skLines).toContain('Ditetapkan di : Kab. Lamongan');
    expect(skLines).toContain('Pada tanggal : 17 Desember 2026');
  });
});

describe('pemenggalan halaman dokumen', () => {
  it('memuat semua dalam satu halaman bila cukup', () => {
    expect(
      paginateDocPages({ contentHeight: 100, preludeHeight: 20, recipientHeight: 10, bodyHeights: [20, 20], signatureHeight: 15 })
    ).toEqual([{ recipient: true, bodyStart: 0, bodyEnd: 2, signature: true }]);
  });

  it('mengalirkan baris berlebih ke halaman berikutnya mengikuti tinggi kertas', () => {
    expect(
      paginateDocPages({ contentHeight: 100, preludeHeight: 20, bodyHeights: [40, 40, 40], signatureHeight: 15 })
    ).toEqual([
      { recipient: false, bodyStart: 0, bodyEnd: 2, signature: false },
      { recipient: false, bodyStart: 2, bodyEnd: 3, signature: true }
    ]);
  });

  it('tidak memotong blok tanda tangan: pindah utuh bila halaman penuh', () => {
    expect(
      paginateDocPages({ contentHeight: 100, preludeHeight: 20, bodyHeights: [70], signatureHeight: 15 })
    ).toEqual([
      { recipient: false, bodyStart: 0, bodyEnd: 1, signature: false },
      { recipient: false, bodyStart: 1, bodyEnd: 1, signature: true }
    ]);
  });

  it('penerima ikut pindah bila ruang halaman pertama tidak cukup', () => {
    expect(
      paginateDocPages({ contentHeight: 100, preludeHeight: 80, recipientHeight: 30, bodyHeights: [10], signatureHeight: 10 })
    ).toEqual([
      { recipient: false, bodyStart: 0, bodyEnd: 0, signature: false },
      { recipient: true, bodyStart: 0, bodyEnd: 1, signature: true }
    ]);
  });

  it('penanda halaman memaksa pindah halaman walau ruang masih cukup', () => {
    expect(
      paginateDocPages({
        contentHeight: 100,
        preludeHeight: 10,
        bodyHeights: [10, 0, 10, 10],
        pageBreaks: [false, true, false, false],
        signatureHeight: 10
      })
    ).toEqual([
      { recipient: false, bodyStart: 0, bodyEnd: 1, signature: false },
      { recipient: false, bodyStart: 1, bodyEnd: 4, signature: true }
    ]);
    // Penanda berurutan tidak membuat halaman kosong.
    expect(
      paginateDocPages({
        contentHeight: 100,
        preludeHeight: 10,
        bodyHeights: [10, 0, 0, 10],
        pageBreaks: [false, true, true, false],
        signatureHeight: 10
      })
    ).toHaveLength(2);
  });

  it('baris tunggal selebar halaman tetap ditempatkan sendiri tanpa menggantung', () => {
    expect(
      paginateDocPages({ contentHeight: 100, preludeHeight: 10, bodyHeights: [150, 10], signatureHeight: 10 })
    ).toEqual([
      { recipient: false, bodyStart: 0, bodyEnd: 1, signature: false },
      { recipient: false, bodyStart: 1, bodyEnd: 2, signature: true }
    ]);
  });
});

describe('klasifikasi baris naskah dinas', () => {
  it('mengenali konsiderans, MEMUTUSKAN, dan diktum SK', () => {
    expect(classifyOfficialLine('Menimbang: bahwa ...')).toBe('label');
    expect(classifyOfficialLine('Mengingat: 1. Undang-Undang ...')).toBe('label');
    expect(classifyOfficialLine('Memperhatikan: surat ...')).toBe('label');
    expect(classifyOfficialLine('Menetapkan: KEPUTUSAN ...')).toBe('label');
    expect(classifyOfficialLine('MEMUTUSKAN:')).toBe('decision');
    expect(classifyOfficialLine('KESATU: Membentuk panitia ...')).toBe('diktum');
    expect(classifyOfficialLine('KEDUA: Panitia bertanggung jawab ...')).toBe('diktum');
    expect(classifyOfficialLine('Dengan hormat,')).toBe('normal');
    expect(classifyOfficialLine('- daftar biasa')).toBe('normal');
  });
});

describe('tempat surat', () => {
  it('mengambil kecamatan ringkas dari alamat sekolah', () => {
    expect(placeFromAddress('Desa Majenang, Kec. Kedungpring, Kab. Lamongan, Jawa Timur 62272')).toBe('Kedungpring');
    expect(placeFromAddress('Jl. Raya Waduk Gondang, Majenang')).toBe('Jl. Raya Waduk Gondang');
    expect(
      placeFromAddress('Jl. Raya Waduk Gondang, Ds. Majenang, Kec. Kedungpring, Kab. Lamongan, Prov. Jawa Timur 62272')
    ).toBe('Kedungpring');
    expect(placeFromAddress('')).toBe('');
    expect(regencyFromPlace('Jl. Raya Waduk Gondang, Ds. Majenang, Kec. Kedungpring, Kab. Lamongan')).toBe(
      'Kab. Lamongan'
    );
    expect(regencyFromPlace('Kab. Lamongan')).toBe('Kab. Lamongan');
    expect(regencyFromPlace('Kedungpring')).toBe('');
  });
});

describe('kode pos alamat', () => {
  it('memisahkan kode pos 5 digit di akhir alamat untuk baris kedua kop', () => {
    expect(
      splitPostalCode('Jl. Raya Waduk Gondang, Ds. Majenang, Kec. Kedungpring, Kab. Lamongan, Prov. Jawa Timur 62272')
    ).toEqual({
      mainAddress: 'Jl. Raya Waduk Gondang, Ds. Majenang, Kec. Kedungpring, Kab. Lamongan, Prov. Jawa Timur',
      postalCode: '62272'
    });
    expect(splitPostalCode('Lamongan')).toEqual({ mainAddress: 'Lamongan', postalCode: '' });
    expect(splitPostalCode('')).toEqual({ mainAddress: '', postalCode: '' });
  });
});

describe('jenjang sekolah', () => {
  it('mengenali jenjang dari nama sekolah', () => {
    expect(schoolLevelLabel('SMP Empat Lima 3 Kedungpring')).toBe('SEKOLAH MENENGAH PERTAMA');
    expect(schoolLevelLabel('SD Negeri 1 Majenang')).toBe('SEKOLAH DASAR');
    expect(schoolLevelLabel('MTs Al Ma arif')).toBe('MADRASAH TSANAWIYAH');
    expect(schoolLevelLabel('SMA 45 3')).toBe('SEKOLAH MENENGAH ATAS');
    expect(schoolLevelLabel('SMK Teknologi')).toBe('SEKOLAH MENENGAH KEJURUAN');
    expect(schoolLevelLabel('Sekolah Alam')).toBe('');
  });
});

describe('prefill template', () => {
  it('mengisi kolom yang dikenal, tanggal bawaan, dan pilihan pertama', () => {
    const tpl: DocTemplate = {
      ...template,
      fields_schema: [
        { key: 'nama_kegiatan', label: 'Nama kegiatan', type: 'text' },
        { key: 'tanggal_kegiatan', label: 'Tanggal kegiatan', type: 'date' },
        { key: 'tingkat', label: 'Tingkat', type: 'select', options: ['Sekolah', 'Kabupaten'] },
        { key: 'catatan', label: 'Catatan', type: 'text' }
      ]
    };
    expect(prefillTemplateFields(tpl, { nama_kegiatan: 'LDKS' }, '2026-12-17')).toEqual({
      nama_kegiatan: 'LDKS',
      tanggal_kegiatan: '2026-12-17',
      tingkat: 'Sekolah'
    });
  });
});

describe('identitas kop', () => {
  it('disusun dari data sekolah dan melewati bagian yang kosong', () => {
    expect(
      composeSchoolIdentity({ nss: '1', nds: '2', nisNumber: '3', npsn: '4', accreditation: 'TERAKREDITASI' })
    ).toBe('NSS : 1    NDS : 2    NIS : 3    NPSN : 4');
    expect(composeSchoolIdentity({ npsn: '4' })).toBe('NPSN : 4');
    expect(composeSchoolIdentity({})).toBe('');
  });
});

describe('ekspor DOCX', () => {
  it('menghasilkan ZIP dengan document.xml yang berisi teks', async () => {
    const blob = buildDocxBlob([
      { text: 'SMP X', bold: true, align: 'center' },
      { text: 'Isi surat & <uji>', align: 'justify' }
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    expect(docxBytesContain(bytes, 'word/document.xml')).toBe(true);
    expect(docxBytesContain(bytes, '[Content_Types].xml')).toBe(true);
    expect(docxBytesContain(bytes, 'Isi surat &amp; &lt;uji&gt;')).toBe(true);
  });

  it('judul template menjadi baris tengah tebal dan pemisah menjadi page break DOCX', async () => {
    const snap = buildDocumentSnapshot({
      template: { ...template, body_template: '# JUDUL DOKUMEN\nIsi paragraf.\n[[PAGEBREAK]]\n# LAMPIRAN' },
      categoryName: 'Umum',
      data: {},
      settings: { schoolName: 'SMP X', foundationName: '', address: 'Lamongan', principalName: 'Kepala Z', logoUrl: null },
      letterNumber: null,
      docDate: '2026-12-17',
      place: 'Lamongan',
      title: 'Uji judul',
      attachment: '',
      recipient: '',
      signatory: { name: 'Kepala Z', role: 'Kepala Sekolah', nip: '' }
    });
    const docxLines = snapshotToDocxLines(snap);
    const titleLine = docxLines.find((l) => l.text === 'JUDUL DOKUMEN');
    expect(titleLine?.align).toBe('center');
    expect(titleLine?.bold).toBe(true);
    expect(docxLines.some((l) => l.pageBreak === true)).toBe(true);
    const bytes = new Uint8Array(await buildDocxBlob(docxLines).arrayBuffer());
    expect(docxBytesContain(bytes, 'w:type="page"')).toBe(true);
    expect(docxBytesContain(bytes, 'JUDUL DOKUMEN')).toBe(true);
  });
});
