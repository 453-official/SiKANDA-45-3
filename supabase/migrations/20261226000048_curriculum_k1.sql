-- ===== Kurikulum K1: struktur kurikulum, kapasitas rombel, modul kurikulum =====
-- Aditif. Tabel teaching_assignments/subjects/classes/students/academic_years
-- yang ada dipakai ulang; hanya ditambah:
--   1) kolom classes.capacity (kuota rombel, bawaan 32),
--   2) tabel curriculum_structure_entries (mapel per tingkat + JP/minggu),
--   3) modul akses 'kurikulum' pada can_write_module/can_read_module
--      (tulis dan kelola: Waka Kurikulum dan Admin),
--   4) tabel teacher_subjects (kewenangan mapel per guru),
--   5) RPC move_students_to_class untuk pindah kelas massal tanpa
--      membuka hak tulis kolom siswa lain bagi Waka Kurikulum,
--   6) kebijakan update classes untuk penulis modul kurikulum agar kapasitas
--      dan wali kelas dapat dikelola dari halaman Kurikulum.
-- Siswa/alumni tidak memiliki akun staf sehingga tidak memperoleh akses apa
-- pun ke tabel ini (grant/policy hanya untuk authenticated aktif).

-- 1) Kapasitas rombel --------------------------------------------------------
alter table public.classes
  add column if not exists capacity smallint not null default 32
    check (capacity between 1 and 60);

-- 2) Struktur kurikulum per tingkat ---------------------------------------------
create table if not exists public.curriculum_structure_entries (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  grade_level      smallint not null check (grade_level in (7, 8, 9)),
  subject_id       uuid references public.subjects (id) on delete set null,
  subject_name     text not null check (char_length(btrim(subject_name)) between 2 and 80),
  jp_per_week      smallint not null check (jp_per_week between 1 and 40),
  group_kind       text not null default 'wajib' check (group_kind in ('wajib', 'pilihan', 'mulok')),
  sort_order       integer not null default 0,
  note             text not null default '' check (char_length(note) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create unique index if not exists curriculum_entries_year_grade_name_key
  on public.curriculum_structure_entries (academic_year_id, grade_level, lower(btrim(subject_name)));

create index if not exists curriculum_entries_year_grade_idx
  on public.curriculum_structure_entries (academic_year_id, grade_level, sort_order);

drop trigger if exists curriculum_structure_entries_updated_at on public.curriculum_structure_entries;
create trigger curriculum_structure_entries_updated_at
  before update on public.curriculum_structure_entries
  for each row execute function public.set_updated_at();

alter table public.curriculum_structure_entries enable row level security;

grant select, insert, update, delete on public.curriculum_structure_entries to authenticated;
-- 2b) Kewenangan mapel per guru ------------------------------------------------
create table if not exists public.teacher_subjects (
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (teacher_id, subject_id)
);

create index if not exists teacher_subjects_subject_idx on public.teacher_subjects (subject_id);

alter table public.teacher_subjects enable row level security;
grant select, insert, update, delete on public.teacher_subjects to authenticated;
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
-- Baca: staf aktif (guru pengampu memerlukan JP struktur untuk rekapnya).
-- Data struktur bukan data pribadi siswa, sehingga pola baca ini mengikuti
-- tabel akademik lain (subjects/teaching_assignments).
drop policy if exists curriculum_structure_entries_select on public.curriculum_structure_entries;
create policy curriculum_structure_entries_select on public.curriculum_structure_entries
  for select to authenticated using (public.is_active_user());

-- Tulis: hanya penulis modul kurikulum (Waka Kurikulum/Admin/dll.).
drop policy if exists curriculum_structure_entries_insert on public.curriculum_structure_entries;
create policy curriculum_structure_entries_insert on public.curriculum_structure_entries
  for insert to authenticated with check (public.can_write_module('kurikulum'));

drop policy if exists curriculum_structure_entries_update on public.curriculum_structure_entries;
create policy curriculum_structure_entries_update on public.curriculum_structure_entries
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

drop policy if exists curriculum_structure_entries_delete on public.curriculum_structure_entries;
create policy curriculum_structure_entries_delete on public.curriculum_structure_entries
  for delete to authenticated using (public.can_write_module('kurikulum'));
drop policy if exists teacher_subjects_select on public.teacher_subjects;
create policy teacher_subjects_select on public.teacher_subjects
  for select to authenticated using (public.is_active_user());

drop policy if exists teacher_subjects_insert on public.teacher_subjects;
create policy teacher_subjects_insert on public.teacher_subjects
  for insert to authenticated with check (public.can_write_module('kurikulum'));

drop policy if exists teacher_subjects_update on public.teacher_subjects;
create policy teacher_subjects_update on public.teacher_subjects
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

drop policy if exists teacher_subjects_delete on public.teacher_subjects;
create policy teacher_subjects_delete on public.teacher_subjects
  for delete to authenticated using (public.can_write_module('kurikulum'));
-- 5) Kapasitas & wali kelas boleh dikelola penulis modul kurikulum ------------
-- Kebijakan tambahan (permissive) di samping kebijakan modul data yang ada.
drop policy if exists classes_kurikulum_update on public.classes;
create policy classes_kurikulum_update on public.classes
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

-- 6) Pindah kelas massal lewat RPC (hanya mengubah students.class_id) ----------
create or replace function public.move_students_to_class(p_student_ids uuid[], p_class_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_class_year uuid;
  v_moved integer := 0;
begin
  if not public.can_write_module('kurikulum') then
    raise exception 'Hanya Waka Kurikulum atau Admin yang dapat memindahkan siswa'
      using errcode = '42501';
  end if;
  if p_student_ids is null or coalesce(array_length(p_student_ids, 1), 0) = 0 then
    return 0;
  end if;
  select c.academic_year_id into v_class_year
  from public.classes c
  where c.id = p_class_id;
  if v_class_year is null then
    raise exception 'Kelas tujuan tidak ditemukan';
  end if;
  update public.students s
  set class_id = p_class_id
  where s.id = any(p_student_ids)
    and s.is_active;
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$$;

revoke all on function public.move_students_to_class(uuid[], uuid) from public, anon;
grant execute on function public.move_students_to_class(uuid[], uuid) to authenticated;
