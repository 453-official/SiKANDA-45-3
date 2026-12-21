-- ===== Modul per peran: program kerja, kalender pendidikan, dan kebijakan =====
-- Aditif dan aman dijalankan ulang. RLS baru hanya untuk tabel/kolom baru;
-- kebijakan lama tidak dilonggarkan.

-- 1) Matriks tulis terbaru (menambah modul kalender) ----------------------
create or replace function public.can_write_module(p_module text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active
      and (
        (p_module = 'settings' and p.role = 'administrator' and coalesce(p.is_super_admin, false))
        or (
          p_module <> 'settings'
          and (
            p.role = 'administrator'
            or exists (
              select 1
              from (values
                ('guru', 'presensi'),
                ('guru', 'studio'),
                ('wali_kelas', 'presensi'),
                ('wali_kelas', 'recap'),
                ('wali_kelas', 'studio'),
                ('waka_kurikulum', 'academic'),
                ('waka_kurikulum', 'kegiatan'),
                ('waka_kurikulum', 'presensi'),
                ('waka_kurikulum', 'recap'),
                ('waka_kurikulum', 'studio'),
                ('waka_kurikulum', 'kalender'),
                ('waka_kesiswaan', 'kegiatan'),
                ('waka_kesiswaan', 'presensi'),
                ('waka_kesiswaan', 'recap'),
                ('waka_kesiswaan', 'sias'),
                ('waka_kesiswaan', 'studio'),
                ('wakil_kepala', 'data'),
                ('wakil_kepala', 'sias'),
                ('wakil_kepala', 'administrasi'),
                ('wakil_kepala', 'siproks'),
                ('wakil_kepala', 'academic'),
                ('wakil_kepala', 'presensi'),
                ('wakil_kepala', 'kegiatan'),
                ('wakil_kepala', 'recap'),
                ('wakil_kepala', 'studio'),
                ('wakil_kepala', 'kalender'),
                ('kepala_sekolah', 'kalender'),
                ('kepala_tu', 'data'),
                ('kepala_tu', 'sias'),
                ('kepala_tu', 'administrasi'),
                ('kepala_tu', 'studio'),
                ('kepala_tu', 'kalender'),
                ('kepala_lab', 'sias'),
                ('kepala_lab', 'studio'),
                ('kepala_perpus', 'sias'),
                ('kepala_perpus', 'studio'),
                ('operator', 'data'),
                ('operator', 'administrasi'),
                ('operator', 'studio'),
                ('operator', 'kalender'),
                ('tendik', 'sias'),
                ('tendik', 'studio'),
                ('admin', 'data'),
                ('admin', 'sias'),
                ('admin', 'administrasi'),
                ('admin', 'siproks'),
                ('admin', 'academic'),
                ('admin', 'presensi'),
                ('admin', 'kegiatan'),
                ('admin', 'recap'),
                ('admin', 'studio'),
                ('admin', 'kalender')
              ) as v(category, module)
              where v.category = coalesce(p.staff_category, 'guru')
                and v.module = p_module
            )
          )
        )
      )
  );
$$;

revoke all on function public.can_write_module(text) from public, anon;
grant execute on function public.can_write_module(text) to authenticated;

-- 2) Kategori staf aktif (untuk kepemilikan program kerja) ----------------
create or replace function public.current_staff_category()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p.staff_category, 'guru')
  from public.profiles p
  where p.id = auth.uid() and p.is_active;
$$;

revoke all on function public.current_staff_category() from public, anon;
grant execute on function public.current_staff_category() to authenticated;

-- 3) SIPROKS: pemilik, status terbit, dan periode -------------------------
alter table public.siproks_programs
  add column if not exists owner_category text not null default 'admin',
  add column if not exists publish_status text not null default 'published',
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete set null,
  add column if not exists semester text not null default '';

alter table public.siproks_programs drop constraint if exists siproks_programs_publish_status_check;
alter table public.siproks_programs
  add constraint siproks_programs_publish_status_check
  check (publish_status in ('draft', 'submitted', 'published'));

create index if not exists siproks_programs_owner_idx on public.siproks_programs (owner_category, publish_status);

-- Pemilik kategori mengelola programnya sendiri saat masih draf/terkirim.
drop policy if exists siproks_programs_owner_insert on public.siproks_programs;
create policy siproks_programs_owner_insert on public.siproks_programs
  for insert to authenticated with check (
    owner_category = public.current_staff_category() and publish_status = 'draft'
  );
drop policy if exists siproks_programs_owner_update on public.siproks_programs;
create policy siproks_programs_owner_update on public.siproks_programs
  for update to authenticated
  using (owner_category = public.current_staff_category() and publish_status = 'draft')
  with check (owner_category = public.current_staff_category() and publish_status in ('draft', 'submitted'));
drop policy if exists siproks_programs_owner_delete on public.siproks_programs;
create policy siproks_programs_owner_delete on public.siproks_programs
  for delete to authenticated using (
    owner_category = public.current_staff_category() and publish_status = 'draft'
  );

-- 4) Kalender pendidikan --------------------------------------------------
create table if not exists public.education_calendar (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 200),
  start_date date not null,
  end_date date,
  description text not null default '',
  source text not null default '',
  source_url text not null default '',
  external_key text not null default '',
  publish_status text not null default 'draft' check (publish_status in ('draft', 'published')),
  academic_year_id uuid references public.academic_years(id) on delete set null,
  owner_category text not null default 'admin',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint education_calendar_range_check check (end_date is null or end_date >= start_date)
);

create unique index if not exists education_calendar_source_key_uniq
  on public.education_calendar (source, external_key) where external_key <> '';
create index if not exists education_calendar_date_idx on public.education_calendar (start_date, end_date);
create index if not exists education_calendar_status_idx on public.education_calendar (publish_status, academic_year_id);

alter table public.education_calendar enable row level security;

drop policy if exists education_calendar_select on public.education_calendar;
create policy education_calendar_select on public.education_calendar
  for select to authenticated using (public.is_active_user());
drop policy if exists education_calendar_insert on public.education_calendar;
create policy education_calendar_insert on public.education_calendar
  for insert to authenticated with check (public.can_write_module('kalender'));
drop policy if exists education_calendar_update on public.education_calendar;
create policy education_calendar_update on public.education_calendar
  for update to authenticated using (public.can_write_module('kalender'))
  with check (public.can_write_module('kalender'));
drop policy if exists education_calendar_delete on public.education_calendar;
create policy education_calendar_delete on public.education_calendar
  for delete to authenticated using (public.can_write_module('kalender'));

grant select, insert, update, delete on public.education_calendar to authenticated;

-- 5) Sumber online untuk pembaruan berkala --------------------------------
create table if not exists public.online_sources (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module in ('kalender', 'kebijakan')),
  label text not null default '',
  url text not null check (url ~ '^https://'),
  format text not null default 'auto' check (format in ('auto', 'ics', 'json', 'csv', 'rss')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.online_sources enable row level security;

drop policy if exists online_sources_select on public.online_sources;
create policy online_sources_select on public.online_sources
  for select to authenticated using (public.can_write_module('settings'));
drop policy if exists online_sources_insert on public.online_sources;
create policy online_sources_insert on public.online_sources
  for insert to authenticated with check (public.can_write_module('settings'));
drop policy if exists online_sources_update on public.online_sources;
create policy online_sources_update on public.online_sources
  for update to authenticated using (public.can_write_module('settings'))
  with check (public.can_write_module('settings'));
drop policy if exists online_sources_delete on public.online_sources;
create policy online_sources_delete on public.online_sources
  for delete to authenticated using (public.can_write_module('settings'));

grant select, insert, update, delete on public.online_sources to authenticated;

-- 6) Kebijakan & regulasi: status draf/terbit ------------------------------
alter table public.legal_references
  add column if not exists publish_status text not null default 'published',
  add column if not exists owner_category text not null default 'admin';

alter table public.legal_references drop constraint if exists legal_references_publish_status_check;
alter table public.legal_references
  add constraint legal_references_publish_status_check
  check (publish_status in ('draft', 'published'));

create index if not exists legal_references_publish_idx on public.legal_references (publish_status, year desc);
