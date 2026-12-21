import { describe, expect, it } from 'vitest';
import {
  diffCalendarItems,
  mapCalendarToAcademicYear,
  parseCalendarFeed,
  parseCsvCalendar,
  parseIcsCalendar,
  parseJsonCalendar,
  parseRssCalendar,
  sanitizeText,
  sourceUrlAllowed,
  toIsoDate
} from '../lib/educationCalendar';

describe('tanggal dan sanitasi', () => {
  it('menyeragamkan tanggal ISO, d/m/y, dan teks tanggal', () => {
    expect(toIsoDate('2026-07-13')).toBe('2026-07-13');
    expect(toIsoDate('20260713T080000Z')).toBe('2026-07-13');
    expect(toIsoDate('13/07/2026')).toBe('2026-07-13');
    expect(toIsoDate('')).toBe('');
  });

  it('membersihkan tag HTML, karakter kontrol, dan membatasi panjang', () => {
    expect(sanitizeText('<b>MPLS</b>\u0000  2026')).toBe('MPLS 2026');
    expect(sanitizeText('x'.repeat(50), 10)).toHaveLength(10);
  });
});

describe('allowlist sumber (SSRF)', () => {
  const allowed = ['smp45-3kdp.web.id', 'kemdikbud.go.id'];
  it('menerima https pada domain yang diizinkan dan subdomainnya', () => {
    expect(sourceUrlAllowed('https://smp45-3kdp.web.id/kalender.ics', allowed)).toBe(true);
    expect(sourceUrlAllowed('https://kalender.kemdikbud.go.id/feed', allowed)).toBe(true);
  });
  it('menolak http, IP, localhost, kredensial, dan domain lain', () => {
    expect(sourceUrlAllowed('http://smp45-3kdp.web.id/a', allowed)).toBe(false);
    expect(sourceUrlAllowed('https://127.0.0.1/a', allowed)).toBe(false);
    expect(sourceUrlAllowed('https://10.0.0.5/a', allowed)).toBe(false);
    expect(sourceUrlAllowed('https://localhost/a', allowed)).toBe(false);
    expect(sourceUrlAllowed('https://user:pass@smp45-3kdp.web.id/a', allowed)).toBe(false);
    expect(sourceUrlAllowed('https://evil.example/a', allowed)).toBe(false);
    expect(sourceUrlAllowed('bukan-url', allowed)).toBe(false);
  });
});

describe('pembacaan sumber kalender', () => {
  it('ICS: satu VEVENT menjadi satu agenda, tanggal & deskripsi terbaca', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:mpls-2026',
      'DTSTART;VALUE=DATE:20260713',
      'DTEND;VALUE=DATE:20260715',
      'SUMMARY:MPLS Tahun Pelajaran 2026/2027',
      'DESCRIPTION:Masa Pengenalan Lingkungan Sekolah\\nUntuk siswa baru',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');
    const items = parseIcsCalendar(ics, 'Dinas', 'https://dinas.example/k.ics');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      externalKey: 'mpls-2026',
      title: 'MPLS Tahun Pelajaran 2026/2027',
      startDate: '2026-07-13',
      endDate: '2026-07-15',
      description: 'Masa Pengenalan Lingkungan Sekolah Untuk siswa baru'
    });
  });

  it('JSON: kunci fleksibel dan entri tanpa judul dilewati', () => {
    const items = parseJsonCalendar(
      JSON.stringify([
        { id: 'a1', nama: 'Libur Semester', tanggal_mulai: '2026-12-21', tanggal_selesai: '2026-12-31', keterangan: 'Libur' },
        { nama: '' }
      ])
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ externalKey: 'a1', title: 'Libur Semester', startDate: '2026-12-21', endDate: '2026-12-31' });
  });

  it('CSV: header judul kolom dikenali', () => {
    const csv = 'judul,mulai,selesai,keterangan\nUjian SAS,2026-12-01,2026-12-08,Sumatif Akhir Semester';
    const items = parseCsvCalendar(csv);
    expect(items[0]).toMatchObject({ title: 'Ujian SAS', startDate: '2026-12-01', endDate: '2026-12-08' });
  });

  it('RSS: entri menjadi agenda satu hari dan HTML dibersihkan', () => {
    const rss = `<rss><channel><item><title>Pengumuman Kalender</title><description><![CDATA[<p>Info <b>baru</b></p>]]></description><pubDate>Sun, 20 Dec 2026 08:00:00 GMT</pubDate><guid>r-1</guid></item></channel></rss>`;
    const items = parseRssCalendar(rss);
    expect(items[0]).toMatchObject({ externalKey: 'r-1', title: 'Pengumuman Kalender', startDate: '2026-12-20', description: 'Info baru' });
  });

  it('format otomatis mengenali isi, dan isi rusak menghasilkan daftar kosong', () => {
    expect(parseCalendarFeed('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:A\nDTSTART:20260101\nEND:VEVENT')).toHaveLength(1);
    expect(parseCalendarFeed('{rusak')).toEqual([]);
  });
});

describe('diff dan tahun ajaran', () => {
  const base = { externalKey: 'k1', title: 'MPLS', startDate: '2026-07-13', endDate: null, description: '', source: '', sourceUrl: '' };
  it('menandai baru, berubah, dan sudah ada', () => {
    const diff = diffCalendarItems(
      [{ externalKey: 'k1', title: 'MPLS', startDate: '2026-07-13', endDate: null }, { externalKey: 'k2', title: 'Lama', startDate: '2026-01-01', endDate: null }],
      [base, { ...base, externalKey: 'k2', title: 'Lama berubah', startDate: '2026-01-02' }, { ...base, externalKey: 'k3' }]
    );
    expect(diff.map((item) => [item.externalKey, item.state])).toEqual([
      ['k1', 'same'],
      ['k2', 'changed'],
      ['k3', 'new']
    ]);
    expect(diff[1].changes).toEqual(['judul', 'tanggal mulai']);
  });

  it('menandai agenda di luar tahun ajaran aktif tanpa membuangnya', () => {
    const year = { start_date: '2026-07-01', end_date: '2027-06-30' };
    expect(mapCalendarToAcademicYear(base, year).inRange).toBe(true);
    expect(mapCalendarToAcademicYear({ ...base, startDate: '2028-01-05' }, year).inRange).toBe(false);
    expect(mapCalendarToAcademicYear(base, null).inRange).toBe(true);
  });
});
