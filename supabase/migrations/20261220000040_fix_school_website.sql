-- ===== Perbaiki URL website sekolah pada kop surat =====
-- URL lama https://smp.45-3kdp.web.id tidak memiliki DNS; yang benar
-- https://smp45-3kdp.web.id. Perbaiki pengaturan sekolah dan snapshot
-- kop pada dokumen SIAS yang sudah dibuat sebelumnya.
update public.school_settings
set website = 'https://smp45-3kdp.web.id'
where id = 'main' and website = 'https://smp.45-3kdp.web.id';

update public.sias_documents
set snapshot = jsonb_set(snapshot, '{kop,website}', '"https://smp45-3kdp.web.id"'::jsonb)
where snapshot is not null
  and snapshot->'kop'->>'website' = 'https://smp.45-3kdp.web.id';
