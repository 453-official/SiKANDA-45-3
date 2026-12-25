-- ===== Kurikulum K2: jadwal pelajaran mingguan =====
-- Aditif. Memakai ulang teaching_assignments (sumber kelas x mapel x guru)
-- dan curriculum_structure_entries (JP/minggu per tingkat dari K1).
-- Tabel baru:
--   1) time_slots                  -- hari efektif x jam ke- x jam mulai-selesai,
--                                     termasuk slot tetap non-KBM
--                                     (upacara, istirahat, pembiasaan),
--   2) timetable_entries           -- slot x kelas x mapel x guru,
--   3) teacher_timetable_constraints -- kendala guru opsional untuk generator
--                                     (hari libur, batas jam, batas JP per hari).
-- Akses: tulis hanya penulis modul kurikulum (Waka Kurikulum/Admin);
-- baca staf kurikulum penuh, guru hanya jadwal & kendalanya sendiri.
-- Siswa/alumni tidak memiliki akun staf sehingga tanpa akses apa pun.

-- 0) Helper akses (definisi ulang aman, sama persis dengan migrasi 048) --
-- Policy di bawah memanggil can_write_module/can_read_module; definisi ini
-- ditaruh sebelum policy agar migrasi K2 dapat dijalankan mandiri di
-- Supabase SQL Editor meskipun migrasi modul akses belum terpasang.
-- 3a) Kategori staf aktif (prasyarat can_read_module, aman dijalankan ulang) --
create or replace function public.current_staff_category()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    nullif(auth.jwt() -> 'app_metadata' ->> 'active_category', ''),
    (select p.staff_category from public.profiles p where p.id = auth.uid() and p.is_active),
    'guru'
  );
$$;

revoke all on function public.current_staff_category() from public, anon;
grant execute on function public.current_staff_category() to authenticated;

-- 3) Modul kurikulum pada matriks tulis --------------------------------------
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
                ('waka_kurikulum', 'kurikulum'),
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
                ('admin', 'kurikulum'),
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

-- 4) Modul kurikulum pada matriks baca ---------------------------------------
create or replace function public.can_read_module(p_module text)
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
        p.role = 'administrator'
        or exists (
          select 1
          from (values
            ('wali_kelas', 'administrasi'), ('wali_kelas', 'data'), ('wali_kelas', 'siproks'),
            ('wali_kelas', 'presensi'), ('wali_kelas', 'recap'), ('wali_kelas', 'studio'), ('wali_kelas', 'kalender'),
            ('waka_kurikulum', 'administrasi'), ('waka_kurikulum', 'data'), ('waka_kurikulum', 'siproks'),
            ('waka_kurikulum', 'academic'), ('waka_kurikulum', 'kurikulum'), ('waka_kurikulum', 'presensi'), ('waka_kurikulum', 'kegiatan'),
            ('waka_kurikulum', 'recap'), ('waka_kurikulum', 'studio'), ('waka_kurikulum', 'kalender'),
            ('waka_kesiswaan', 'administrasi'), ('waka_kesiswaan', 'data'), ('waka_kesiswaan', 'presensi'),
            ('waka_kesiswaan', 'kegiatan'), ('waka_kesiswaan', 'recap'), ('waka_kesiswaan', 'sias'),
            ('waka_kesiswaan', 'siproks'), ('waka_kesiswaan', 'studio'), ('waka_kesiswaan', 'kalender'),
            ('wakil_kepala', 'administrasi'), ('wakil_kepala', 'data'), ('wakil_kepala', 'sias'),
            ('wakil_kepala', 'siproks'), ('wakil_kepala', 'academic'), ('wakil_kepala', 'kurikulum'), ('wakil_kepala', 'presensi'),
            ('wakil_kepala', 'kegiatan'), ('wakil_kepala', 'recap'), ('wakil_kepala', 'studio'), ('wakil_kepala', 'kalender'),
            ('kepala_sekolah', 'administrasi'), ('kepala_sekolah', 'data'), ('kepala_sekolah', 'sias'),
            ('kepala_sekolah', 'siproks'), ('kepala_sekolah', 'academic'), ('kepala_sekolah', 'kurikulum'), ('kepala_sekolah', 'presensi'),
            ('kepala_sekolah', 'kegiatan'), ('kepala_sekolah', 'recap'), ('kepala_sekolah', 'studio'), ('kepala_sekolah', 'kalender'),
            ('kepala_tu', 'data'), ('kepala_tu', 'sias'), ('kepala_tu', 'siproks'), ('kepala_tu', 'studio'),
            ('kepala_tu', 'kalender'), ('kepala_tu', 'administrasi'),
            ('kepala_lab', 'administrasi'), ('kepala_lab', 'data'), ('kepala_lab', 'sias'), ('kepala_lab', 'studio'), ('kepala_lab', 'kalender'),
            ('kepala_perpus', 'administrasi'), ('kepala_perpus', 'data'), ('kepala_perpus', 'sias'), ('kepala_perpus', 'studio'), ('kepala_perpus', 'kalender'),
            ('operator', 'data'), ('operator', 'studio'), ('operator', 'kalender'), ('operator', 'administrasi'),
            ('tendik', 'sias'), ('tendik', 'studio'), ('tendik', 'kalender'), ('tendik', 'administrasi'),
            ('admin', 'data'), ('admin', 'sias'), ('admin', 'siproks'), ('admin', 'academic'), ('admin', 'kurikulum'), ('admin', 'presensi'),
            ('admin', 'kegiatan'), ('admin', 'recap'), ('admin', 'studio'), ('admin', 'kalender'), ('admin', 'administrasi')
          ) as v(category, module)
          where v.category = public.current_staff_category()
            and v.module = p_module
        )
      )
  );
$$;

revoke all on function public.can_read_module(text) from public, anon;
grant execute on function public.can_read_module(text) to authenticated;

-- 1) Slot waktu ---------------------------------------------------------------
create table if not exists public.time_slots (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  day_of_week      smallint not null check (day_of_week between 1 and 7),
  period_number    smallint not null check (period_number between 1 and 20),
  starts_at        time not null,
  ends_at          time not null,
  kind             text not null default 'kbm'
    check (kind in ('kbm', 'upacara', 'istirahat', 'pembiasaan')),
  label            text not null default '' check (char_length(label) <= 80),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (academic_year_id, day_of_week, period_number)
);

create index if not exists time_slots_year_day_idx
  on public.time_slots (academic_year_id, day_of_week, period_number);

drop trigger if exists time_slots_updated_at on public.time_slots;
create trigger time_slots_updated_at
  before update on public.time_slots
  for each row execute function public.set_updated_at();

alter table public.time_slots enable row level security;
grant select, insert, update, delete on public.time_slots to authenticated;

-- Baca: staf aktif (guru memerlukan daftar slot untuk jadwalnya sendiri).
drop policy if exists time_slots_select on public.time_slots;
create policy time_slots_select on public.time_slots
  for select to authenticated using (public.is_active_user());

drop policy if exists time_slots_insert on public.time_slots;
create policy time_slots_insert on public.time_slots
  for insert to authenticated with check (public.can_write_module('kurikulum'));

drop policy if exists time_slots_update on public.time_slots;
create policy time_slots_update on public.time_slots
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

drop policy if exists time_slots_delete on public.time_slots;
create policy time_slots_delete on public.time_slots
  for delete to authenticated using (public.can_write_module('kurikulum'));

-- 2) Kendala guru --------------------------------------------------------------
create table if not exists public.teacher_timetable_constraints (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  teacher_id       uuid not null references public.profiles (id) on delete cascade,
  day_of_week      smallint check (day_of_week between 1 and 7),
  kind             text not null
    check (kind in ('day_off', 'not_before', 'not_after', 'max_periods_per_day')),
  value            integer check (value between 1 and 20),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (
    (kind = 'day_off' and day_of_week is not null and value is null)
    or (kind in ('not_before', 'not_after') and value is not null)
    or (kind = 'max_periods_per_day' and value is not null)
  )
);

create unique index if not exists teacher_constraints_key
  on public.teacher_timetable_constraints (academic_year_id, teacher_id, kind, day_of_week);

create index if not exists teacher_constraints_teacher_year_idx
  on public.teacher_timetable_constraints (teacher_id, academic_year_id);

drop trigger if exists teacher_timetable_constraints_updated_at on public.teacher_timetable_constraints;
create trigger teacher_timetable_constraints_updated_at
  before update on public.teacher_timetable_constraints
  for each row execute function public.set_updated_at();

alter table public.teacher_timetable_constraints enable row level security;
grant select, insert, update, delete on public.teacher_timetable_constraints to authenticated;

-- Baca: pengelola kurikulum atau guru pemilik kendala itu sendiri.
drop policy if exists teacher_timetable_constraints_select on public.teacher_timetable_constraints;
create policy teacher_timetable_constraints_select on public.teacher_timetable_constraints
  for select to authenticated
  using (public.is_active_user() and (public.can_read_module('kurikulum') or teacher_id = auth.uid()));

drop policy if exists teacher_timetable_constraints_insert on public.teacher_timetable_constraints;
create policy teacher_timetable_constraints_insert on public.teacher_timetable_constraints
  for insert to authenticated with check (public.can_write_module('kurikulum'));

drop policy if exists teacher_timetable_constraints_update on public.teacher_timetable_constraints;
create policy teacher_timetable_constraints_update on public.teacher_timetable_constraints
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

drop policy if exists teacher_timetable_constraints_delete on public.teacher_timetable_constraints;
create policy teacher_timetable_constraints_delete on public.teacher_timetable_constraints
  for delete to authenticated using (public.can_write_module('kurikulum'));

-- 3) Isi jadwal ------------------------------------------------------------------
create table if not exists public.timetable_entries (
  id                      uuid primary key default gen_random_uuid(),
  academic_year_id        uuid not null references public.academic_years (id) on delete cascade,
  time_slot_id            uuid not null references public.time_slots (id) on delete cascade,
  class_id                uuid not null references public.classes (id) on delete cascade,
  subject_id              uuid not null references public.subjects (id) on delete cascade,
  teacher_id              uuid references public.profiles (id) on delete set null,
  teaching_assignment_id  uuid references public.teaching_assignments (id) on delete set null,
  note                    text not null default '' check (char_length(note) <= 300),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (time_slot_id, class_id)
);

-- Guru tidak boleh dobel pada slot yang sama (pengaman lapis kedua di
-- belakang validasi aplikasi yang memberi pesan berbahasa Indonesia).
create unique index if not exists timetable_entries_teacher_slot_key
  on public.timetable_entries (time_slot_id, teacher_id)
  where teacher_id is not null;

create index if not exists timetable_entries_year_class_idx
  on public.timetable_entries (academic_year_id, class_id);
create index if not exists timetable_entries_year_teacher_idx
  on public.timetable_entries (academic_year_id, teacher_id);
create index if not exists timetable_entries_slot_idx
  on public.timetable_entries (time_slot_id);

drop trigger if exists timetable_entries_updated_at on public.timetable_entries;
create trigger timetable_entries_updated_at
  before update on public.timetable_entries
  for each row execute function public.set_updated_at();

alter table public.timetable_entries enable row level security;
grant select, insert, update, delete on public.timetable_entries to authenticated;

-- Baca: pengelola kurikulum/pimpinan penuh; guru hanya barisnya sendiri.
drop policy if exists timetable_entries_select on public.timetable_entries;
create policy timetable_entries_select on public.timetable_entries
  for select to authenticated
  using (public.is_active_user() and (public.can_read_module('kurikulum') or teacher_id = auth.uid()));

drop policy if exists timetable_entries_insert on public.timetable_entries;
create policy timetable_entries_insert on public.timetable_entries
  for insert to authenticated with check (public.can_write_module('kurikulum'));

drop policy if exists timetable_entries_update on public.timetable_entries;
create policy timetable_entries_update on public.timetable_entries
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

drop policy if exists timetable_entries_delete on public.timetable_entries;
create policy timetable_entries_delete on public.timetable_entries
  for delete to authenticated using (public.can_write_module('kurikulum'));
