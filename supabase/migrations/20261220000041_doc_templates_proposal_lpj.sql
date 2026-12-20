-- ===== Template dokumen kegiatan lengkap: Proposal, LPJ, Laporan & Program Kerja utuh =====
-- Aditif dan aman dijalankan ulang: templat lama diperbarui isinya (update per nama),
-- templat baru ditambahkan dengan pola not exists. Judul diawali '# ' tampil rata tengah,
-- '## ' rata tengah biasa, dan baris [[PAGEBREAK]] berpindah halaman (sampul/isi/lampiran).

-- 1) Perkaya template yang sudah ada agar isinya lengkap (salam, bab, penutup, lampiran).
update public.sias_doc_templates
set description = 'Laporan pelaksanaan kegiatan sekolah: pendahuluan, pelaksanaan, hasil, kendala, penutup, dan lampiran.',
    body_template = $body$# LAPORAN KEGIATAN
## {{nama_kegiatan}}
## Tahun Pelajaran {{tahun_pelajaran}}

Dengan hormat,
Puji syukur kami panjatkan ke hadirat Tuhan Yang Maha Esa atas rahmat dan karunia-Nya sehingga kegiatan {{nama_kegiatan}} di {{nama_sekolah}} dapat terlaksana dengan baik.
Bersama ini kami sampaikan laporan pelaksanaan kegiatan sebagai berikut.

A. PENDAHULUAN:
1. Latar Belakang:
{{latar_belakang}}
2. Dasar Pelaksanaan:
{{dasar_pelaksanaan}}
3. Maksud dan Tujuan:
{{tujuan}}

B. PELAKSANAAN KEGIATAN:
Kegiatan dilaksanakan pada hari/tanggal {{tanggal_kegiatan}} pukul {{waktu_kegiatan}} bertempat di {{tempat_kegiatan}} dan diikuti oleh {{peserta}}.
{{uraian_kegiatan}}

C. HASIL KEGIATAN:
{{hasil_kegiatan}}

D. KENDALA DAN PENYELESAIAN:
{{kendala_dan_solusi}}

E. PENUTUP:
Demikian laporan ini kami sampaikan sebagai pertanggungjawaban pelaksanaan kegiatan. Besar harapan kami kegiatan berikutnya dapat terlaksana lebih baik. Atas perhatian dan kerja sama semua pihak, kami ucapkan terima kasih.
{{catatan_penutup}}

[[PAGEBREAK]]
# LAMPIRAN
## Laporan Kegiatan {{nama_kegiatan}}
{{lampiran}}$body$,
    fields_schema = '[{"key":"nama_kegiatan","label":"Nama kegiatan","type":"text","required":true},{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"},{"key":"tempat_kegiatan","label":"Tempat kegiatan","type":"text"},{"key":"tanggal_kegiatan","label":"Tanggal kegiatan","type":"date","required":true},{"key":"waktu_kegiatan","label":"Waktu kegiatan","type":"text","placeholder":"08.00 WIB"},{"key":"peserta","label":"Peserta / jumlah peserta","type":"text","placeholder":"Seluruh siswa kelas VII"},{"key":"latar_belakang","label":"Latar belakang","type":"textarea","required":true},{"key":"dasar_pelaksanaan","label":"Dasar pelaksanaan","type":"textarea","placeholder":"Satu dasar per baris; awali - untuk daftar berpoin"},{"key":"tujuan","label":"Maksud dan tujuan","type":"textarea"},{"key":"uraian_kegiatan","label":"Uraian pelaksanaan kegiatan","type":"textarea","required":true,"placeholder":"Satu tahap per baris; awali - untuk daftar berpoin"},{"key":"hasil_kegiatan","label":"Hasil kegiatan","type":"textarea"},{"key":"kendala_dan_solusi","label":"Kendala dan penyelesaian","type":"textarea"},{"key":"catatan_penutup","label":"Catatan penutup (opsional)","type":"textarea"},{"key":"lampiran","label":"Daftar lampiran","type":"textarea","placeholder":"- Surat undangan\n- Jadwal acara\n- Daftar hadir peserta\n- Dokumentasi kegiatan"}]'::jsonb
where name = 'Laporan Kegiatan';

update public.sias_doc_templates
set description = 'Program kerja sekolah/tahun pelajaran: sampul, dasar, tujuan, bidang, rencana kegiatan, jadwal, anggaran, penanggung jawab, dan lampiran.',
    body_template = $body$# PROGRAM KERJA
## {{nama_program}}
## Tahun Pelajaran {{tahun_pelajaran}}

[[PAGEBREAK]]
Dengan hormat,
Puji syukur kami panjatkan ke hadirat Tuhan Yang Maha Esa atas rahmat dan karunia-Nya sehingga program kerja ini dapat disusun.
Bersama ini kami sampaikan program kerja {{nama_program}} {{nama_sekolah}} Tahun Pelajaran {{tahun_pelajaran}} sebagai pedoman pelaksanaan berikut ini.

A. DASAR PELAKSANAAN:
{{dasar}}

B. TUJUAN DAN SASARAN:
{{tujuan}}

C. BIDANG DAN RUANG LINGKUP:
{{bidang}}

D. RENCANA KEGIATAN:
{{daftar_kegiatan}}

E. JADWAL PELAKSANAAN:
Waktu pelaksanaan: {{waktu_pelaksanaan}}
{{jadwal_kegiatan}}

F. SUMBER DANA DAN ANGGARAN:
Sumber dana: {{sumber_dana}}
Perkiraan anggaran: {{anggaran}}

G. PENANGGUNG JAWAB:
{{penanggung_jawab}}

H. PENUTUP:
Demikian program kerja ini disusun untuk dilaksanakan dengan penuh tanggung jawab dan dievaluasi secara berkala.
{{penutup}}

[[PAGEBREAK]]
# LAMPIRAN
## Program Kerja {{nama_program}}
{{lampiran}}$body$,
    fields_schema = '[{"key":"nama_program","label":"Nama program kerja","type":"text","required":true,"placeholder":"Program Kerja Bidang Kesiswaan"},{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"},{"key":"dasar","label":"Dasar pelaksanaan","type":"textarea","placeholder":"Landasan hukum / ketentuan / keputusan kepala sekolah"},{"key":"tujuan","label":"Tujuan dan sasaran","type":"textarea","required":true},{"key":"bidang","label":"Bidang / ruang lingkup","type":"text","placeholder":"Kesiswaan, Kurikulum, Sarpras, ..."},{"key":"daftar_kegiatan","label":"Rencana kegiatan","type":"textarea","required":true,"placeholder":"Satu kegiatan per baris; awali - untuk daftar berpoin"},{"key":"waktu_pelaksanaan","label":"Waktu pelaksanaan","type":"text","placeholder":"Januari - Juni 2027"},{"key":"jadwal_kegiatan","label":"Jadwal kegiatan","type":"textarea","placeholder":"Satu jadwal per baris; awali - untuk daftar berpoin"},{"key":"sumber_dana","label":"Sumber dana","type":"text","placeholder":"BOS / Komite / Hibah"},{"key":"anggaran","label":"Perkiraan anggaran","type":"text","placeholder":"Rp 12.500.000"},{"key":"penanggung_jawab","label":"Penanggung jawab","type":"text"},{"key":"penutup","label":"Catatan penutup","type":"textarea"},{"key":"lampiran","label":"Daftar lampiran","type":"textarea","placeholder":"- Jadwal kegiatan\n- Rencana anggaran biaya\n- Struktur penanggung jawab"}]'::jsonb
where name = 'Program Kerja Sekolah';

-- 2) Proposal Kegiatan dengan halaman sampul (tanpa kop surat).
insert into public.sias_doc_templates (category_id, name, code, description, header_enabled, header_line, show_page_numbers, body_template, fields_schema, is_system)
select c.id, 'Proposal Kegiatan', 'PROP', 'Proposal kegiatan dengan sampul, latar belakang, dasar, tujuan, sasaran, panitia, jadwal, anggaran, penutup, dan lampiran.', false, false, true,
$body$## {{nama_sekolah}}

# PROPOSAL KEGIATAN
## {{nama_kegiatan}}
## Tahun Pelajaran {{tahun_pelajaran}}

## {{tempat_kegiatan}}
[[PAGEBREAK]]
Dengan hormat,
Puji syukur kami panjatkan ke hadirat Tuhan Yang Maha Esa atas rahmat dan karunia-Nya sehingga kami dapat menyusun proposal kegiatan ini.
Sehubungan dengan rencana pelaksanaan {{nama_kegiatan}} di {{nama_sekolah}}, bersama ini kami sampaikan proposal kegiatan sebagai berikut.

A. LATAR BELAKANG:
{{latar_belakang}}

B. DASAR PELAKSANAAN:
{{dasar_pelaksanaan}}

C. MAKSUD DAN TUJUAN:
{{tujuan}}

D. SASARAN DAN PESERTA:
{{sasaran_peserta}}

E. SUSUNAN PANITIA:
{{susunan_panitia}}

F. RENCANA PELAKSANAAN:
- Hari/Tanggal: {{tanggal_kegiatan}}
- Waktu: {{waktu_kegiatan}}
- Tempat: {{tempat_kegiatan}}
{{jadwal}}

G. RENCANA ANGGARAN BIAYA:
{{rencana_anggaran}}

H. PENUTUP:
Demikian proposal ini kami sampaikan. Besar harapan kami proposal ini dapat disetujui dan kegiatan dapat terlaksana dengan baik. Atas perhatian dan kerja sama semua pihak, kami ucapkan terima kasih.
{{catatan_penutup}}

[[PAGEBREAK]]
# LAMPIRAN
## Proposal Kegiatan {{nama_kegiatan}}
{{lampiran}}$body$,
'[{"key":"nama_kegiatan","label":"Nama kegiatan","type":"text","required":true},{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"},{"key":"tempat_kegiatan","label":"Tempat kegiatan","type":"text","required":true},{"key":"tanggal_kegiatan","label":"Tanggal kegiatan","type":"date","required":true},{"key":"waktu_kegiatan","label":"Waktu kegiatan","type":"text","placeholder":"08.00 WIB"},{"key":"latar_belakang","label":"Latar belakang","type":"textarea","required":true},{"key":"dasar_pelaksanaan","label":"Dasar pelaksanaan","type":"textarea","placeholder":"Satu dasar per baris; awali - untuk daftar berpoin"},{"key":"tujuan","label":"Maksud dan tujuan","type":"textarea","required":true},{"key":"sasaran_peserta","label":"Sasaran dan peserta","type":"textarea","placeholder":"Sasaran kegiatan dan jumlah peserta"},{"key":"susunan_panitia","label":"Susunan panitia","type":"textarea","required":true,"placeholder":"- Pelindung: Kepala Sekolah\n- Penanggung jawab: ...\n- Ketua panitia: ...\n- Sekretaris: ...\n- Bendahara: ...\n- Seksi-seksi: ..."},{"key":"jadwal","label":"Jadwal / susunan acara","type":"textarea","placeholder":"Satu acara per baris; awali - untuk daftar berpoin"},{"key":"rencana_anggaran","label":"Rencana anggaran biaya","type":"textarea","required":true,"placeholder":"- Konsumsi: ...\n- ATK: ...\n- Transport: ... (tuliskan perkiraan biaya)"},{"key":"catatan_penutup","label":"Catatan penutup (opsional)","type":"textarea"},{"key":"lampiran","label":"Daftar lampiran","type":"textarea","placeholder":"- Surat undangan\n- Jadwal acara\n- Rencana anggaran biaya\n- Daftar hadir peserta"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Program Kerja & Rencana Kerja'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Proposal Kegiatan');

-- 3) LPJ Kegiatan dengan halaman sampul (tanpa kop surat).
insert into public.sias_doc_templates (category_id, name, code, description, header_enabled, header_line, show_page_numbers, body_template, fields_schema, is_system)
select c.id, 'LPJ Kegiatan', 'LPJ', 'Laporan pertanggungjawaban kegiatan dengan sampul, pelaksanaan, hasil, kendala, realisasi anggaran, penutup, dan lampiran.', false, false, true,
$body$## {{nama_sekolah}}

# LAPORAN PERTANGGUNGJAWABAN
## {{nama_kegiatan}}
## Tahun Pelajaran {{tahun_pelajaran}}

[[PAGEBREAK]]
Dengan hormat,
Puji syukur kami panjatkan ke hadirat Tuhan Yang Maha Esa atas rahmat dan karunia-Nya sehingga kegiatan {{nama_kegiatan}} di {{nama_sekolah}} dapat terlaksana dengan baik.
Bersama ini kami sampaikan laporan pertanggungjawaban pelaksanaan kegiatan sebagai berikut.

A. LATAR BELAKANG:
{{latar_belakang}}

B. DASAR PELAKSANAAN:
{{dasar_pelaksanaan}}

C. PELAKSANAAN KEGIATAN:
Kegiatan dilaksanakan pada hari/tanggal {{tanggal_kegiatan}} bertempat di {{tempat_kegiatan}}.
{{uraian_kegiatan}}

D. HASIL KEGIATAN:
{{hasil_kegiatan}}

E. KENDALA DAN PENYELESAIAN:
{{kendala_dan_solusi}}

F. REALISASI ANGGARAN:
{{realisasi_anggaran}}

G. PENUTUP:
Demikian laporan pertanggungjawaban ini kami sampaikan. Atas perhatian dan kerja sama semua pihak, kami ucapkan terima kasih.
{{catatan_penutup}}

[[PAGEBREAK]]
# LAMPIRAN
## LPJ Kegiatan {{nama_kegiatan}}
{{lampiran}}$body$,
'[{"key":"nama_kegiatan","label":"Nama kegiatan","type":"text","required":true},{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"},{"key":"tempat_kegiatan","label":"Tempat kegiatan","type":"text"},{"key":"tanggal_kegiatan","label":"Tanggal kegiatan","type":"date","required":true},{"key":"latar_belakang","label":"Latar belakang","type":"textarea"},{"key":"dasar_pelaksanaan","label":"Dasar pelaksanaan","type":"textarea","placeholder":"Satu dasar per baris; awali - untuk daftar berpoin"},{"key":"uraian_kegiatan","label":"Uraian pelaksanaan kegiatan","type":"textarea","required":true,"placeholder":"Satu tahap per baris; awali - untuk daftar berpoin"},{"key":"hasil_kegiatan","label":"Hasil kegiatan","type":"textarea"},{"key":"kendala_dan_solusi","label":"Kendala dan penyelesaian","type":"textarea"},{"key":"realisasi_anggaran","label":"Realisasi anggaran","type":"textarea","placeholder":"- Uraian: Rp ... (anggaran) / Rp ... (realisasi)"},{"key":"catatan_penutup","label":"Catatan penutup (opsional)","type":"textarea"},{"key":"lampiran","label":"Daftar lampiran","type":"textarea","placeholder":"- Daftar hadir peserta\n- Dokumentasi kegiatan\n- Bukti pengeluaran / kwitansi"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Berita Acara & Kegiatan'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'LPJ Kegiatan');
