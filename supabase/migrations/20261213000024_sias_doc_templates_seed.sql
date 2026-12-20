-- ===== SIAS Dokumen: kategori & template bawaan awal =====
-- Template tidak tertanam di kode aplikasi; semua baris ini dapat diedit,
-- dinonaktifkan, diduplikasi, atau dihapus melalui panel administrasi.

insert into public.sias_doc_categories (name, code, description, sort_order)
select v.name, v.code, v.description, v.sort_order
from (values
  ('Surat Keluar', '', 'Surat resmi keluar sekolah: undangan, pemberitahuan, permohonan, dan keterangan umum.', 1),
  ('Surat Keputusan (SK)', 'SK', 'Keputusan Kepala Sekolah: pembagian tugas, panitia, dan penetapan.', 2),
  ('Surat Tugas & Perjalanan Dinas', 'ST', 'Penugasan guru/tenaga kependidikan dan perjalanan dinas.', 3),
  ('Administrasi Kepegawaian', 'KEP', 'Dokumen kepegawaian guru dan tenaga kependidikan.', 4),
  ('Administrasi Peserta Didik', 'SIS', 'Dokumen peserta didik: keterangan, panggilan orang tua, dan mutasi.', 5),
  ('Berita Acara & Kegiatan', 'BA', 'Berita acara, laporan, daftar hadir, dan dokumen kegiatan.', 6)
) as v(name, code, description, sort_order)
where not exists (
  select 1 from public.sias_doc_categories c where c.name = v.name
);

-- ===== Surat Keluar =====
insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Undangan', 'UND', 'Undangan menghadiri kegiatan atau rapat di sekolah.',
'Dengan hormat,
Bersama ini kami mengundang Bapak/Ibu/Saudara {{nama_penerima}} {{jabatan_penerima}} untuk hadir pada:
- Acara: {{perihal}}
- Hari/Tanggal: {{tanggal_kegiatan}}
- Waktu: {{waktu_kegiatan}}
- Tempat: {{tempat_kegiatan}}
{{isi_surat}}
Demikian undangan ini kami sampaikan. Atas kehadiran dan perhatian Bapak/Ibu/Saudara, kami ucapkan terima kasih.',
'[{"key":"nama_penerima","label":"Nama penerima undangan","type":"text","required":true},{"key":"jabatan_penerima","label":"Jabatan penerima (opsional)","type":"text"},{"key":"perihal","label":"Perihal / nama acara","type":"text","required":true},{"key":"isi_surat","label":"Isi undangan","type":"textarea","required":true},{"key":"tempat_kegiatan","label":"Tempat kegiatan","type":"text","required":true},{"key":"tanggal_kegiatan","label":"Tanggal kegiatan","type":"date","required":true},{"key":"waktu_kegiatan","label":"Waktu kegiatan","type":"text","placeholder":"08.00 WIB"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keluar'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Undangan');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Pemberitahuan', '', 'Pemberitahuan resmi kepada penerima terkait suatu hal.',
'Dengan hormat,
Bersama ini kami sampaikan pemberitahuan bahwa {{isi_surat}}
Demikian pemberitahuan ini kami sampaikan untuk dapat diketahui dan dilaksanakan sebagaimana mestinya. Atas perhatiannya, kami ucapkan terima kasih.',
'[{"key":"nama_penerima","label":"Nama penerima","type":"text","required":true},{"key":"perihal","label":"Perihal","type":"text","required":true},{"key":"isi_surat","label":"Isi pemberitahuan","type":"textarea","required":true},{"key":"tanggal_berlaku","label":"Berlaku mulai tanggal","type":"date"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keluar'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Pemberitahuan');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Permohonan Bantuan', '', 'Permohonan bantuan kepada instansi atau pihak lain.',
'Kepada Yth.
Pimpinan {{nama_instansi}}
di tempat
Dengan hormat,
Dalam rangka {{perihal}}, kami memohon bantuan {{isi_surat}}
Atas perhatian dan bantuan Bapak/Ibu, kami menyampaikan terima kasih.',
'[{"key":"nama_instansi","label":"Instansi yang dituju","type":"text","required":true},{"key":"perihal","label":"Perihal permohonan","type":"text","required":true},{"key":"isi_surat","label":"Isi permohonan (bantuan yang diminta)","type":"textarea","required":true},{"key":"tanggal_kegiatan","label":"Tanggal kegiatan terkait","type":"date"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keluar'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Permohonan Bantuan');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Keterangan Aktif Sekolah', '', 'Keterangan bahwa siswa/guru masih aktif di sekolah.',
'Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, dengan ini menerangkan bahwa:
- Nama: {{nama_siswa}}
- NIS/NIP: {{nis}}
- Kelas/Jabatan: {{kelas}}
- Keterangan: yang bersangkutan benar masih aktif di {{nama_sekolah}}.
Surat keterangan ini dibuat untuk keperluan {{keperluan_surat}}.
Demikian surat keterangan ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
'[{"key":"nama_siswa","label":"Nama yang menerangkan (siswa/guru)","type":"student","required":true},{"key":"nis","label":"NIS / NIP","type":"text"},{"key":"kelas","label":"Kelas / jabatan","type":"text"},{"key":"keperluan_surat","label":"Keperluan surat","type":"text","required":true}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keluar'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Keterangan Aktif Sekolah');

-- ===== Surat Keputusan =====
insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'SK Pembagian Tugas Mengajar', 'SK', 'Penetapan pembagian tugas mengajar guru tahun pelajaran berjalan.',
'KEPALA {{nama_sekolah}}
Menimbang: bahwa untuk kelancaran penyelenggaraan pendidikan dan pembagian tugas mengajar perlu diterbitkan keputusan ini.
Mengingat: peraturan perundang-undangan dan ketentuan yang berlaku di bidang pendidikan.
MEMUTUSKAN:
Menetapkan pembagian tugas mengajar tahun pelajaran {{tahun_pelajaran}} sebagai berikut:
{{daftar_tugas}}
Keputusan ini berlaku sejak tanggal ditetapkan dan apabila terdapat kekeliruan akan diperbaiki sebagaimana mestinya.',
'[{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"},{"key":"daftar_tugas","label":"Daftar tugas (satu baris per guru, awali tanda - )","type":"textarea","required":true,"placeholder":"- Nama guru — mapel — kelas"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keputusan (SK)'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'SK Pembagian Tugas Mengajar');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'SK Pengangkatan Wali Kelas', 'SK', 'Pengangkatan wali kelas untuk kelas tertentu.',
'KEPALA {{nama_sekolah}}
Menimbang: bahwa untuk kelancaran pembinaan peserta didik perlu diangkat wali kelas.
MEMUTUSKAN:
Mengangkat {{nama_guru}} sebagai Wali Kelas {{kelas}} tahun pelajaran {{tahun_pelajaran}}.
Wali kelas bertugas membina peserta didik, mengelola administrasi kelas, dan berkoordinasi dengan orang tua/wali serta guru mata pelajaran.
Keputusan ini berlaku sejak ditetapkan.',
'[{"key":"nama_guru","label":"Nama guru (wali kelas)","type":"teacher","required":true},{"key":"kelas","label":"Kelas","type":"text","required":true},{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keputusan (SK)'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'SK Pengangkatan Wali Kelas');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'SK Panitia Kegiatan Sekolah', 'SK', 'Pembentukan panitia kegiatan sekolah.',
'KEPALA {{nama_sekolah}}
Menimbang: bahwa untuk kesuksesan pelaksanaan {{nama_kegiatan}} perlu dibentuk panitia.
MEMUTUSKAN:
Menetapkan susunan panitia {{nama_kegiatan}} sebagai berikut:
{{daftar_panitia}}
Panitia bertugas merencanakan, melaksanakan, dan mempertanggungjawabkan kegiatan sesuai ketentuan yang berlaku.
Keputusan ini berlaku sejak ditetapkan.',
'[{"key":"nama_kegiatan","label":"Nama kegiatan","type":"text","required":true},{"key":"daftar_panitia","label":"Daftar panitia (satu baris per orang, awali tanda - )","type":"textarea","required":true,"placeholder":"- Nama — ketua"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keputusan (SK)'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'SK Panitia Kegiatan Sekolah');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'SK Penetapan Kelulusan', 'SK', 'Penetapan peserta didik yang lulus pada tingkat tertentu.',
'KEPALA {{nama_sekolah}}
Menimbang: bahwa berdasarkan hasil rapat penentuan kelulusan perlu diterbitkan keputusan ini.
MEMUTUSKAN:
Menetapkan peserta didik tingkat {{tingkat_kelas}} tahun pelajaran {{tahun_pelajaran}} yang dinyatakan lulus sebagai berikut:
{{daftar_lulusan}}
Keputusan ini berlaku sejak ditetapkan.',
'[{"key":"tingkat_kelas","label":"Tingkat/kelas","type":"text","required":true},{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"},{"key":"daftar_lulusan","label":"Daftar lulusan (satu baris per siswa, awali tanda - )","type":"textarea","required":true}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Keputusan (SK)'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'SK Penetapan Kelulusan');

-- ===== Surat Tugas & Perjalanan Dinas =====
insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Tugas Guru', 'ST', 'Penugasan guru untuk melaksanakan suatu tugas.',
'Memerintahkan kepada:
- Nama: {{nama_penerima}}
- Jabatan: {{jabatan}}
Untuk melaksanakan tugas: {{maksud_penugasan}}
- Tempat tugas: {{tempat_tugas}}
- Tanggal pelaksanaan: {{tanggal_kegiatan}} ({{lama_penugasan}})
Kepada yang bersangkutan agar melaksanakan tugas ini dengan penuh tanggung jawab dan menyampaikan laporan setelah selesai melaksanakan tugas.',
'[{"key":"nama_penerima","label":"Nama penerima tugas","type":"teacher","required":true},{"key":"jabatan","label":"Jabatan","type":"text"},{"key":"maksud_penugasan","label":"Maksud penugasan","type":"textarea","required":true},{"key":"tempat_tugas","label":"Tempat tugas","type":"text","required":true},{"key":"tanggal_kegiatan","label":"Tanggal pelaksanaan","type":"date","required":true},{"key":"lama_penugasan","label":"Lama penugasan","type":"text","placeholder":"1 hari"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Tugas & Perjalanan Dinas'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Tugas Guru');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Tugas Mengikuti Pelatihan', 'ST', 'Tugas mengikuti pelatihan/workshop di luar sekolah.',
'Menugaskan kepada:
- Nama: {{nama_peserta}}
Untuk mengikuti pelatihan {{nama_pelatihan}} yang diselenggarakan oleh {{penyelenggara}} bertempat di {{tempat_kegiatan}} pada tanggal {{tanggal_mulai}} s.d. {{tanggal_akhir}}.
Setelah selesai mengikuti pelatihan, yang bersangkutan wajib menyampaikan laporan dan/atau menyebarluaskan hasil pelatihan di sekolah.',
'[{"key":"nama_peserta","label":"Nama peserta","type":"teacher","required":true},{"key":"nama_pelatihan","label":"Nama pelatihan","type":"text","required":true},{"key":"penyelenggara","label":"Penyelenggara","type":"text"},{"key":"tempat_kegiatan","label":"Tempat pelatihan","type":"text","required":true},{"key":"tanggal_mulai","label":"Tanggal mulai","type":"date","required":true},{"key":"tanggal_akhir","label":"Tanggal akhir","type":"date","required":true}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Tugas & Perjalanan Dinas'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Tugas Mengikuti Pelatihan');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Perintah Perjalanan Dinas', 'SPD', 'Perintah perjalanan dinas bagi pegawai.',
'MEMERINTAHKAN kepada:
- Nama: {{nama_pelaksana}}
- Jabatan: {{jabatan}}
Untuk melaksanakan perjalanan dinas dalam rangka {{maksud_perjalanan}} ke {{tempat_tujuan}} pada tanggal {{tanggal_mulai}} s.d. {{tanggal_akhir}} dengan menggunakan {{alat_transportasi}}.
Selesai melaksanakan perjalanan dinas, yang bersangkutan wajib melaporkan hasilnya kepada pimpinan.',
'[{"key":"nama_pelaksana","label":"Nama pelaksana","type":"teacher","required":true},{"key":"jabatan","label":"Jabatan","type":"text"},{"key":"maksud_perjalanan","label":"Maksud perjalanan dinas","type":"textarea","required":true},{"key":"tempat_tujuan","label":"Tempat tujuan","type":"text","required":true},{"key":"tanggal_mulai","label":"Tanggal berangkat","type":"date","required":true},{"key":"tanggal_akhir","label":"Tanggal kembali","type":"date","required":true},{"key":"alat_transportasi","label":"Alat transportasi","type":"text","placeholder":"Kendaraan dinas"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Surat Tugas & Perjalanan Dinas'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Perintah Perjalanan Dinas');

-- ===== Kepegawaian =====
insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Keterangan Masa Kerja', '', 'Keterangan masa kerja guru/tenaga kependidikan.',
'Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, dengan ini menerangkan bahwa:
- Nama: {{nama_pegawai}}
- NIP: {{nip}}
- Jabatan: {{jabatan}}
- Mulai tugas: {{tanggal_mulai_tugas}}
- Status: {{status_kepegawaian}}
Yang bersangkutan benar telah melaksanakan tugas di {{nama_sekolah}} sejak tanggal tersebut sampai dengan surat ini diterbitkan.
Demikian surat keterangan ini dibuat untuk dapat dipergunakan sebagaimana mestinya.',
'[{"key":"nama_pegawai","label":"Nama pegawai","type":"teacher","required":true},{"key":"nip","label":"NIP (opsional)","type":"text"},{"key":"jabatan","label":"Jabatan","type":"text"},{"key":"tanggal_mulai_tugas","label":"Mulai tugas","type":"date","required":true},{"key":"status_kepegawaian","label":"Status kepegawaian","type":"select","options":["PNS","PPPK","Honorer","GTT","PTT","Lainnya"]}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Administrasi Kepegawaian'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Keterangan Masa Kerja');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Izin Cuti', '', 'Pemberian izin cuti bagi guru/tenaga kependidikan.',
'Memberikan izin cuti kepada:
- Nama: {{nama_pegawai}}
- Jabatan: {{jabatan}}
- Jenis cuti: {{jenis_cuti}}
- Tanggal: {{tanggal_mulai}} s.d. {{tanggal_akhir}}
- Alamat selama cuti: {{alamat_selama_cuti}}
Alasan cuti: {{alasan_cuti}}
Selama cuti, yang bersangkutan dibebaskan dari tugas kedinasan dan setelah cuti berakhir wajib melaporkan diri kembali.',
'[{"key":"nama_pegawai","label":"Nama pegawai","type":"teacher","required":true},{"key":"jabatan","label":"Jabatan","type":"text"},{"key":"jenis_cuti","label":"Jenis cuti","type":"select","options":["Cuti Tahunan","Cuti Sakit","Cuti Melahirkan","Cuti Alasan Penting","Lainnya"]},{"key":"tanggal_mulai","label":"Tanggal mulai","type":"date","required":true},{"key":"tanggal_akhir","label":"Tanggal akhir","type":"date","required":true},{"key":"alamat_selama_cuti","label":"Alamat selama cuti","type":"text"},{"key":"alasan_cuti","label":"Alasan cuti","type":"textarea"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Administrasi Kepegawaian'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Izin Cuti');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Keterangan Guru dan Tendik', '', 'Keterangan aktif guru/tenaga kependidikan untuk berbagai keperluan.',
'Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, dengan ini menerangkan bahwa:
- Nama: {{nama_pegawai}}
- NIP: {{nip}}
- Jabatan: {{jabatan}}
Yang bersangkutan benar merupakan guru/tenaga kependidikan aktif di {{nama_sekolah}}.
Surat keterangan ini dibuat untuk keperluan {{keperluan_surat}}.
Demikian surat keterangan ini dibuat dengan sebenarnya.',
'[{"key":"nama_pegawai","label":"Nama guru/tendik","type":"teacher","required":true},{"key":"nip","label":"NIP (opsional)","type":"text"},{"key":"jabatan","label":"Jabatan","type":"text"},{"key":"keperluan_surat","label":"Keperluan surat","type":"text","required":true}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Administrasi Kepegawaian'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Keterangan Guru dan Tendik');

-- ===== Peserta Didik =====
insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Keterangan Siswa', '', 'Keterangan peserta didik aktif di sekolah.',
'Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, dengan ini menerangkan bahwa:
- Nama: {{nama_siswa}}
- NIS: {{nis}}
- Kelas: {{kelas}}
- Tempat, tanggal lahir: {{tempat_tanggal_lahir}}
- Alamat: {{alamat_siswa}}
Yang bersangkutan benar merupakan peserta didik aktif di kelas tersebut.
Surat keterangan ini dibuat untuk keperluan {{keperluan_surat}} dan untuk dapat dipergunakan sebagaimana mestinya.',
'[{"key":"nama_siswa","label":"Nama siswa","type":"student","required":true},{"key":"nis","label":"NIS","type":"text"},{"key":"kelas","label":"Kelas","type":"text"},{"key":"tempat_tanggal_lahir","label":"Tempat, tanggal lahir","type":"text","placeholder":"Lamongan, 1 Januari 2012"},{"key":"alamat_siswa","label":"Alamat siswa","type":"textarea"},{"key":"keperluan_surat","label":"Keperluan surat","type":"text"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Administrasi Peserta Didik'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Keterangan Siswa');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Panggilan Orang Tua', '', 'Pemanggilan orang tua/wali murid ke sekolah.',
'Kepada Yth.
Bapak/Ibu orang tua/wali dari {{nama_siswa}} kelas {{kelas}}
di tempat
Dengan hormat,
Sehubungan dengan {{keperluan_panggilan}}, kami mengundang Bapak/Ibu untuk hadir pada:
- Hari/Tanggal: {{tanggal_panggilan}}
- Waktu: {{waktu_panggilan}}
- Tempat: {{tempat_panggilan}}
Demikian surat panggilan ini kami sampaikan. Atas perhatian Bapak/Ibu, kami ucapkan terima kasih.',
'[{"key":"nama_siswa","label":"Nama siswa","type":"student","required":true},{"key":"kelas","label":"Kelas","type":"text"},{"key":"keperluan_panggilan","label":"Keperluan panggilan","type":"textarea","required":true},{"key":"tanggal_panggilan","label":"Tanggal panggilan","type":"date","required":true},{"key":"waktu_panggilan","label":"Waktu panggilan","type":"text","placeholder":"09.00 WIB"},{"key":"tempat_panggilan","label":"Tempat panggilan","type":"text","placeholder":"Ruang guru"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Administrasi Peserta Didik'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Panggilan Orang Tua');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Surat Keterangan Pindah Sekolah', '', 'Keterangan pindah sekolah bagi peserta didik.',
'Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, dengan ini menerangkan bahwa:
- Nama: {{nama_siswa}}
- NIS: {{nis}}
- Kelas asal: {{kelas}}
- Sekolah tujuan: {{sekolah_tujuan}}
Yang bersangkutan benar telah pindah dari sekolah kami terhitung sejak surat ini diterbitkan, dengan alasan {{alasan_pindah}}.
Surat keterangan ini dibuat untuk keperluan administrasi kepindahannya.',
'[{"key":"nama_siswa","label":"Nama siswa","type":"student","required":true},{"key":"nis","label":"NIS","type":"text"},{"key":"kelas","label":"Kelas asal","type":"text"},{"key":"sekolah_tujuan","label":"Sekolah tujuan","type":"text","required":true},{"key":"alasan_pindah","label":"Alasan pindah","type":"textarea"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Administrasi Peserta Didik'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Surat Keterangan Pindah Sekolah');

-- ===== Berita Acara & Kegiatan =====
insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Berita Acara Rapat', 'BA', 'Berita acara hasil rapat sekolah.',
'Pada hari ini {{tanggal_rapat}}, bertempat di {{tempat_rapat}}, telah dilaksanakan rapat {{nama_rapat}}.
Rapat dihadiri oleh:
{{daftar_hadir}}
Hasil rapat dan keputusan:
{{isi_keputusan}}
Demikian berita acara ini dibuat untuk dapat dipergunakan sebagaimana mestinya.',
'[{"key":"nama_rapat","label":"Nama rapat","type":"text","required":true},{"key":"tempat_rapat","label":"Tempat rapat","type":"text"},{"key":"tanggal_rapat","label":"Tanggal rapat","type":"date","required":true},{"key":"waktu_rapat","label":"Waktu rapat","type":"text"},{"key":"daftar_hadir","label":"Daftar hadir (satu baris per nama, awali tanda - )","type":"textarea"},{"key":"isi_keputusan","label":"Isi keputusan (satu baris per poin, awali tanda - )","type":"textarea","required":true}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Berita Acara & Kegiatan'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Berita Acara Rapat');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Berita Acara Serah Terima', 'BA', 'Berita acara serah terima barang/tugas.',
'Pada hari ini {{tanggal_serah_terima}}, bertempat di {{tempat_serah_terima}}, kami yang bertanda tangan di bawah ini:
- Pihak pertama (menyerahkan): {{pihak_menyerahkan}}
- Pihak kedua (menerima): {{pihak_menerima}} ({{jabatan_menerima}})
Telah melaksanakan serah terima sebagai berikut:
{{barang_diserahkan}}
Dengan berita acara ini, tanggung jawab atas hal di atas berpindah dari pihak pertama kepada pihak kedua.',
'[{"key":"pihak_menyerahkan","label":"Pihak yang menyerahkan","type":"text","required":true},{"key":"pihak_menerima","label":"Pihak yang menerima","type":"text","required":true},{"key":"jabatan_menerima","label":"Jabatan penerima","type":"text"},{"key":"barang_diserahkan","label":"Yang diserahkan (satu baris per item, awali tanda - )","type":"textarea","required":true},{"key":"tanggal_serah_terima","label":"Tanggal serah terima","type":"date","required":true},{"key":"tempat_serah_terima","label":"Tempat serah terima","type":"text"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Berita Acara & Kegiatan'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Berita Acara Serah Terima');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Laporan Kegiatan', 'LAP', 'Laporan pelaksanaan kegiatan sekolah: pendahuluan, pelaksanaan, hasil, kendala, penutup, dan lampiran.',
$body$# LAPORAN KEGIATAN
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
'[{"key":"nama_kegiatan","label":"Nama kegiatan","type":"text","required":true},{"key":"tahun_pelajaran","label":"Tahun pelajaran","type":"text","required":true,"placeholder":"2026/2027"},{"key":"tempat_kegiatan","label":"Tempat kegiatan","type":"text"},{"key":"tanggal_kegiatan","label":"Tanggal kegiatan","type":"date","required":true},{"key":"waktu_kegiatan","label":"Waktu kegiatan","type":"text","placeholder":"08.00 WIB"},{"key":"peserta","label":"Peserta / jumlah peserta","type":"text","placeholder":"Seluruh siswa kelas VII"},{"key":"latar_belakang","label":"Latar belakang","type":"textarea","required":true},{"key":"dasar_pelaksanaan","label":"Dasar pelaksanaan","type":"textarea","placeholder":"Satu dasar per baris; awali - untuk daftar berpoin"},{"key":"tujuan","label":"Maksud dan tujuan","type":"textarea"},{"key":"uraian_kegiatan","label":"Uraian pelaksanaan kegiatan","type":"textarea","required":true,"placeholder":"Satu tahap per baris; awali - untuk daftar berpoin"},{"key":"hasil_kegiatan","label":"Hasil kegiatan","type":"textarea"},{"key":"kendala_dan_solusi","label":"Kendala dan penyelesaian","type":"textarea"},{"key":"catatan_penutup","label":"Catatan penutup (opsional)","type":"textarea"},{"key":"lampiran","label":"Daftar lampiran","type":"textarea","placeholder":"- Surat undangan\n- Jadwal acara\n- Daftar hadir peserta\n- Dokumentasi kegiatan"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Berita Acara & Kegiatan'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Berita Acara & Kegiatan')
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Laporan Kegiatan');

insert into public.sias_doc_templates (category_id, name, code, description, body_template, fields_schema, is_system)
select c.id, 'Daftar Hadir', 'BA', 'Daftar hadir peserta kegiatan/rapat.',
'DAFTAR HADIR {{nama_kegiatan}}
Hari/Tanggal: {{tanggal_kegiatan}}
Tempat: {{tempat_kegiatan}}
{{daftar_hadir}}',
'[{"key":"nama_kegiatan","label":"Nama kegiatan/rapat","type":"text","required":true},{"key":"tanggal_kegiatan","label":"Tanggal","type":"date","required":true},{"key":"tempat_kegiatan","label":"Tempat","type":"text"},{"key":"daftar_hadir","label":"Daftar hadir (satu baris per nama, awali tanda - )","type":"textarea","required":true,"placeholder":"- Nama peserta"}]'::jsonb, true
from public.sias_doc_categories c
where c.name = 'Berita Acara & Kegiatan'
  and not exists (select 1 from public.sias_doc_templates t where t.name = 'Daftar Hadir');
