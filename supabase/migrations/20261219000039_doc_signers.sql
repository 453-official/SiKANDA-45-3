-- ===== Profil penandatangan dokumen =====
-- Aditif: daftar penandatangan tersimpan (kepala sekolah, panitia, komite,
-- pengawas, dll.) yang dapat dipilih saat membuat dokumen.
alter table public.school_settings
  add column if not exists doc_signers jsonb not null default '[]'::jsonb;

update public.school_settings
set doc_signers = '[{"id":"kepala-sekolah","label":"Kepala Sekolah","name":"Drs. H. SAFIUDDIN","role":"Kepala SMP Empat Lima 3 Kedungpring","nip":""}]'::jsonb
where id = 'main' and doc_signers = '[]'::jsonb;
