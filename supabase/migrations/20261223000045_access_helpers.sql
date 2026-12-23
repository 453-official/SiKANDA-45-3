-- ===== Helper akses per kategori aktif (fase baca) =====
-- Kategori aktif: klaim app_metadata.active_category dari JWT (ditulis
-- portal-session saat login SSO), fallback ke staff_category selama transisi.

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

-- Modul yang boleh DIBACA per kategori (sama dengan matriks menu src/lib/access.ts).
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
            ('waka_kurikulum', 'academic'), ('waka_kurikulum', 'presensi'), ('waka_kurikulum', 'kegiatan'),
            ('waka_kurikulum', 'recap'), ('waka_kurikulum', 'studio'), ('waka_kurikulum', 'kalender'),
            ('waka_kesiswaan', 'administrasi'), ('waka_kesiswaan', 'data'), ('waka_kesiswaan', 'presensi'),
            ('waka_kesiswaan', 'kegiatan'), ('waka_kesiswaan', 'recap'), ('waka_kesiswaan', 'sias'),
            ('waka_kesiswaan', 'siproks'), ('waka_kesiswaan', 'studio'), ('waka_kesiswaan', 'kalender'),
            ('wakil_kepala', 'administrasi'), ('wakil_kepala', 'data'), ('wakil_kepala', 'sias'),
            ('wakil_kepala', 'siproks'), ('wakil_kepala', 'academic'), ('wakil_kepala', 'presensi'),
            ('wakil_kepala', 'kegiatan'), ('wakil_kepala', 'recap'), ('wakil_kepala', 'studio'), ('wakil_kepala', 'kalender'),
            ('kepala_sekolah', 'administrasi'), ('kepala_sekolah', 'data'), ('kepala_sekolah', 'sias'),
            ('kepala_sekolah', 'siproks'), ('kepala_sekolah', 'academic'), ('kepala_sekolah', 'presensi'),
            ('kepala_sekolah', 'kegiatan'), ('kepala_sekolah', 'recap'), ('kepala_sekolah', 'studio'), ('kepala_sekolah', 'kalender'),
            ('kepala_tu', 'data'), ('kepala_tu', 'sias'), ('kepala_tu', 'siproks'), ('kepala_tu', 'studio'),
            ('kepala_tu', 'kalender'), ('kepala_tu', 'administrasi'),
            ('kepala_lab', 'administrasi'), ('kepala_lab', 'data'), ('kepala_lab', 'sias'), ('kepala_lab', 'studio'), ('kepala_lab', 'kalender'),
            ('kepala_perpus', 'administrasi'), ('kepala_perpus', 'data'), ('kepala_perpus', 'sias'), ('kepala_perpus', 'studio'), ('kepala_perpus', 'kalender'),
            ('operator', 'data'), ('operator', 'studio'), ('operator', 'kalender'), ('operator', 'administrasi'),
            ('tendik', 'sias'), ('tendik', 'studio'), ('tendik', 'kalender'), ('tendik', 'administrasi'),
            ('admin', 'data'), ('admin', 'sias'), ('admin', 'siproks'), ('admin', 'academic'), ('admin', 'presensi'),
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

-- Wali kelas hanya kelas binaannya.
create or replace function public.homeroom_of(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.homeroom_teacher_id = auth.uid()
  );
$$;

revoke all on function public.homeroom_of(uuid) from public, anon;
grant execute on function public.homeroom_of(uuid) to authenticated;

-- Guru pengampu kelas tertentu.
create or replace function public.teaches_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.teaching_assignments ta
    where ta.class_id = p_class_id and ta.teacher_id = auth.uid()
  );
$$;

revoke all on function public.teaches_class(uuid) from public, anon;
grant execute on function public.teaches_class(uuid) to authenticated;

-- Pimpinan: administrator, kepala sekolah, atau wakil kepala.
create or replace function public.is_leadership()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.is_active
      and (p.role = 'administrator' or public.current_staff_category() in ('kepala_sekolah', 'wakil_kepala'))
  );
$$;

revoke all on function public.is_leadership() from public, anon;
grant execute on function public.is_leadership() to authenticated;

-- Kolom pribadi siswa hanya untuk ADM/KTU/OPS/WALI/KS.
create or replace function public.can_read_student_private()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.is_active
      and (
        p.role = 'administrator'
        or public.current_staff_category() in ('kepala_tu', 'operator', 'wali_kelas', 'kepala_sekolah')
      )
  );
$$;

revoke all on function public.can_read_student_private() from public, anon;
grant execute on function public.can_read_student_private() to authenticated;

-- View direktori siswa (kolom terbatas) untuk semua staf. View dijalankan
-- sebagai pemilik migrasi; hanya kolom non-pribadi yang diekspos.
create or replace view public.students_directory as
  select id, nis, nisn, full_name, class_id, is_active
  from public.students;

revoke all on public.students_directory from public, anon;
grant select on public.students_directory to authenticated;

-- View data pribadi siswa; isinya dibatasi helper per kategori.
create or replace view public.students_private as
  select *
  from public.students
  where public.can_read_student_private();

revoke all on public.students_private from public, anon;
grant select on public.students_private to authenticated;
