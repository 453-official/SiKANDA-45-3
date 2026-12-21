-- ===== Fase 2: RLS selaras matriks akses per peran =====
-- Aditif. Hak BACA tidak diubah; yang diselaraskan adalah hak TULIS
-- (insert/update/delete) tabel operasional sesuai kategori AKTIF, plus RLS
-- untuk tabel yang sebelumnya belum memilikinya. Matriks TS sumbernya ada di
-- src/lib/access.ts (WRITE_MODULES_BY_CATEGORY); tes paritas membandingkan
-- daftar di bawah dengan matriks itu.

-- 1) Helper matriks tulis ------------------------------------------------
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
                ('kepala_tu', 'data'),
                ('kepala_tu', 'sias'),
                ('kepala_tu', 'administrasi'),
                ('kepala_tu', 'studio'),
                ('kepala_lab', 'sias'),
                ('kepala_lab', 'studio'),
                ('kepala_perpus', 'sias'),
                ('kepala_perpus', 'studio'),
                ('operator', 'data'),
                ('operator', 'administrasi'),
                ('operator', 'studio'),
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
                ('admin', 'studio')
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

-- 2) Tabel kegiatan yang belum memiliki RLS --------------------------------

alter table public.activity_committee_members enable row level security;
create policy activity_committee_members_select on public.activity_committee_members
  for select to authenticated using (public.is_active_user());

alter table public.activity_admin_documents enable row level security;
create policy activity_admin_documents_select on public.activity_admin_documents
  for select to authenticated using (public.is_active_user());

alter table public.activity_legal_references enable row level security;
create policy activity_legal_references_select on public.activity_legal_references
  for select to authenticated using (public.is_active_user());

-- 3) Kebijakan tulis per modul -------------------------------------------

-- academic_years -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'academic_years' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.academic_years', r.policyname);
  end loop;
end $$;
create policy academic_years_module_insert on public.academic_years
  for insert to authenticated with check (public.can_write_module('data'));
create policy academic_years_module_update on public.academic_years
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy academic_years_module_delete on public.academic_years
  for delete to authenticated using (public.can_write_module('data'));

-- classes -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'classes' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.classes', r.policyname);
  end loop;
end $$;
create policy classes_module_insert on public.classes
  for insert to authenticated with check (public.can_write_module('data'));
create policy classes_module_update on public.classes
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy classes_module_delete on public.classes
  for delete to authenticated using (public.can_write_module('data'));

-- students -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'students' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.students', r.policyname);
  end loop;
end $$;
create policy students_module_insert on public.students
  for insert to authenticated with check (public.can_write_module('data'));
create policy students_module_update on public.students
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy students_module_delete on public.students
  for delete to authenticated using (public.can_write_module('data'));

-- student_qr_codes -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'student_qr_codes' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.student_qr_codes', r.policyname);
  end loop;
end $$;
create policy student_qr_codes_module_insert on public.student_qr_codes
  for insert to authenticated with check (public.can_write_module('data'));
create policy student_qr_codes_module_update on public.student_qr_codes
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy student_qr_codes_module_delete on public.student_qr_codes
  for delete to authenticated using (public.can_write_module('data'));

-- attendance_schedules -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'attendance_schedules' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.attendance_schedules', r.policyname);
  end loop;
end $$;
create policy attendance_schedules_module_insert on public.attendance_schedules
  for insert to authenticated with check (public.can_write_module('data'));
create policy attendance_schedules_module_update on public.attendance_schedules
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy attendance_schedules_module_delete on public.attendance_schedules
  for delete to authenticated using (public.can_write_module('data'));

-- devices -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'devices' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.devices', r.policyname);
  end loop;
end $$;
create policy devices_module_insert on public.devices
  for insert to authenticated with check (public.can_write_module('data'));
create policy devices_module_update on public.devices
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy devices_module_delete on public.devices
  for delete to authenticated using (public.can_write_module('data'));

-- student_groups -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'student_groups' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.student_groups', r.policyname);
  end loop;
end $$;
create policy student_groups_module_insert on public.student_groups
  for insert to authenticated with check (public.can_write_module('data'));
create policy student_groups_module_update on public.student_groups
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy student_groups_module_delete on public.student_groups
  for delete to authenticated using (public.can_write_module('data'));

-- student_group_members -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'student_group_members' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.student_group_members', r.policyname);
  end loop;
end $$;
create policy student_group_members_module_insert on public.student_group_members
  for insert to authenticated with check (public.can_write_module('data'));
create policy student_group_members_module_update on public.student_group_members
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy student_group_members_module_delete on public.student_group_members
  for delete to authenticated using (public.can_write_module('data'));

-- student_achievements -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'student_achievements' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.student_achievements', r.policyname);
  end loop;
end $$;
create policy student_achievements_module_insert on public.student_achievements
  for insert to authenticated with check (public.can_write_module('data'));
create policy student_achievements_module_update on public.student_achievements
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy student_achievements_module_delete on public.student_achievements
  for delete to authenticated using (public.can_write_module('data'));

-- student_mutations -> modul data
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'student_mutations' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.student_mutations', r.policyname);
  end loop;
end $$;
create policy student_mutations_module_insert on public.student_mutations
  for insert to authenticated with check (public.can_write_module('data'));
create policy student_mutations_module_update on public.student_mutations
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));
create policy student_mutations_module_delete on public.student_mutations
  for delete to authenticated using (public.can_write_module('data'));

-- subjects -> modul academic
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'subjects' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.subjects', r.policyname);
  end loop;
end $$;
create policy subjects_module_insert on public.subjects
  for insert to authenticated with check (public.can_write_module('academic'));
create policy subjects_module_update on public.subjects
  for update to authenticated using (public.can_write_module('academic'))
  with check (public.can_write_module('academic'));
create policy subjects_module_delete on public.subjects
  for delete to authenticated using (public.can_write_module('academic'));

-- teaching_assignments -> modul academic
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'teaching_assignments' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.teaching_assignments', r.policyname);
  end loop;
end $$;
create policy teaching_assignments_module_insert on public.teaching_assignments
  for insert to authenticated with check (public.can_write_module('academic'));
create policy teaching_assignments_module_update on public.teaching_assignments
  for update to authenticated using (public.can_write_module('academic'))
  with check (public.can_write_module('academic'));
create policy teaching_assignments_module_delete on public.teaching_assignments
  for delete to authenticated using (public.can_write_module('academic'));

-- activities -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activities' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activities', r.policyname);
  end loop;
end $$;
create policy activities_module_insert on public.activities
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activities_module_update on public.activities
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activities_module_delete on public.activities
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- activity_agenda -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activity_agenda' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activity_agenda', r.policyname);
  end loop;
end $$;
create policy activity_agenda_module_insert on public.activity_agenda
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activity_agenda_module_update on public.activity_agenda
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activity_agenda_module_delete on public.activity_agenda
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- activity_attendance -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activity_attendance' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activity_attendance', r.policyname);
  end loop;
end $$;
create policy activity_attendance_module_insert on public.activity_attendance
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activity_attendance_module_update on public.activity_attendance
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activity_attendance_module_delete on public.activity_attendance
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- activity_participants -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activity_participants' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activity_participants', r.policyname);
  end loop;
end $$;
create policy activity_participants_module_insert on public.activity_participants
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activity_participants_module_update on public.activity_participants
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activity_participants_module_delete on public.activity_participants
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- activity_budget_items -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activity_budget_items' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activity_budget_items', r.policyname);
  end loop;
end $$;
create policy activity_budget_items_module_insert on public.activity_budget_items
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activity_budget_items_module_update on public.activity_budget_items
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activity_budget_items_module_delete on public.activity_budget_items
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- activity_committee_members -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activity_committee_members' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activity_committee_members', r.policyname);
  end loop;
end $$;
create policy activity_committee_members_module_insert on public.activity_committee_members
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activity_committee_members_module_update on public.activity_committee_members
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activity_committee_members_module_delete on public.activity_committee_members
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- activity_admin_documents -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activity_admin_documents' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activity_admin_documents', r.policyname);
  end loop;
end $$;
create policy activity_admin_documents_module_insert on public.activity_admin_documents
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activity_admin_documents_module_update on public.activity_admin_documents
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activity_admin_documents_module_delete on public.activity_admin_documents
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- activity_legal_references -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'activity_legal_references' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.activity_legal_references', r.policyname);
  end loop;
end $$;
create policy activity_legal_references_module_insert on public.activity_legal_references
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy activity_legal_references_module_update on public.activity_legal_references
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy activity_legal_references_module_delete on public.activity_legal_references
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- exams -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'exams' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.exams', r.policyname);
  end loop;
end $$;
create policy exams_module_insert on public.exams
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy exams_module_update on public.exams
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy exams_module_delete on public.exams
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- exam_schedules -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'exam_schedules' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.exam_schedules', r.policyname);
  end loop;
end $$;
create policy exam_schedules_module_insert on public.exam_schedules
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy exam_schedules_module_update on public.exam_schedules
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy exam_schedules_module_delete on public.exam_schedules
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- exam_participants -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'exam_participants' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.exam_participants', r.policyname);
  end loop;
end $$;
create policy exam_participants_module_insert on public.exam_participants
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy exam_participants_module_update on public.exam_participants
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy exam_participants_module_delete on public.exam_participants
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- assessments -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'assessments' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.assessments', r.policyname);
  end loop;
end $$;
create policy assessments_module_insert on public.assessments
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy assessments_module_update on public.assessments
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy assessments_module_delete on public.assessments
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- assessment_scores -> modul kegiatan
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'assessment_scores' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.assessment_scores', r.policyname);
  end loop;
end $$;
create policy assessment_scores_module_insert on public.assessment_scores
  for insert to authenticated with check (public.can_write_module('kegiatan'));
create policy assessment_scores_module_update on public.assessment_scores
  for update to authenticated using (public.can_write_module('kegiatan'))
  with check (public.can_write_module('kegiatan'));
create policy assessment_scores_module_delete on public.assessment_scores
  for delete to authenticated using (public.can_write_module('kegiatan'));

-- sias_documents -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'sias_documents' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.sias_documents', r.policyname);
  end loop;
end $$;
create policy sias_documents_module_insert on public.sias_documents
  for insert to authenticated with check (public.can_write_module('sias'));
create policy sias_documents_module_update on public.sias_documents
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy sias_documents_module_delete on public.sias_documents
  for delete to authenticated using (public.can_write_module('sias'));

-- sias_letters -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'sias_letters' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.sias_letters', r.policyname);
  end loop;
end $$;
create policy sias_letters_module_insert on public.sias_letters
  for insert to authenticated with check (public.can_write_module('sias'));
create policy sias_letters_module_update on public.sias_letters
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy sias_letters_module_delete on public.sias_letters
  for delete to authenticated using (public.can_write_module('sias'));

-- sias_agenda -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'sias_agenda' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.sias_agenda', r.policyname);
  end loop;
end $$;
create policy sias_agenda_module_insert on public.sias_agenda
  for insert to authenticated with check (public.can_write_module('sias'));
create policy sias_agenda_module_update on public.sias_agenda
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy sias_agenda_module_delete on public.sias_agenda
  for delete to authenticated using (public.can_write_module('sias'));

-- sias_announcements -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'sias_announcements' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.sias_announcements', r.policyname);
  end loop;
end $$;
create policy sias_announcements_module_insert on public.sias_announcements
  for insert to authenticated with check (public.can_write_module('sias'));
create policy sias_announcements_module_update on public.sias_announcements
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy sias_announcements_module_delete on public.sias_announcements
  for delete to authenticated using (public.can_write_module('sias'));

-- sias_assets -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'sias_assets' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.sias_assets', r.policyname);
  end loop;
end $$;
create policy sias_assets_module_insert on public.sias_assets
  for insert to authenticated with check (public.can_write_module('sias'));
create policy sias_assets_module_update on public.sias_assets
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy sias_assets_module_delete on public.sias_assets
  for delete to authenticated using (public.can_write_module('sias'));

-- sias_staff -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'sias_staff' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.sias_staff', r.policyname);
  end loop;
end $$;
create policy sias_staff_module_insert on public.sias_staff
  for insert to authenticated with check (public.can_write_module('sias'));
create policy sias_staff_module_update on public.sias_staff
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy sias_staff_module_delete on public.sias_staff
  for delete to authenticated using (public.can_write_module('sias'));

-- sias_doc_attachments -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'sias_doc_attachments' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.sias_doc_attachments', r.policyname);
  end loop;
end $$;
create policy sias_doc_attachments_module_insert on public.sias_doc_attachments
  for insert to authenticated with check (public.can_write_module('sias'));
create policy sias_doc_attachments_module_update on public.sias_doc_attachments
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy sias_doc_attachments_module_delete on public.sias_doc_attachments
  for delete to authenticated using (public.can_write_module('sias'));

-- legal_references -> modul sias
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'legal_references' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.legal_references', r.policyname);
  end loop;
end $$;
create policy legal_references_module_insert on public.legal_references
  for insert to authenticated with check (public.can_write_module('sias'));
create policy legal_references_module_update on public.legal_references
  for update to authenticated using (public.can_write_module('sias'))
  with check (public.can_write_module('sias'));
create policy legal_references_module_delete on public.legal_references
  for delete to authenticated using (public.can_write_module('sias'));

-- siproks_programs -> modul siproks
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'siproks_programs' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.siproks_programs', r.policyname);
  end loop;
end $$;
create policy siproks_programs_module_insert on public.siproks_programs
  for insert to authenticated with check (public.can_write_module('siproks'));
create policy siproks_programs_module_update on public.siproks_programs
  for update to authenticated using (public.can_write_module('siproks'))
  with check (public.can_write_module('siproks'));
create policy siproks_programs_module_delete on public.siproks_programs
  for delete to authenticated using (public.can_write_module('siproks'));

-- siproks_reports -> modul siproks
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'siproks_reports' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.siproks_reports', r.policyname);
  end loop;
end $$;
create policy siproks_reports_module_insert on public.siproks_reports
  for insert to authenticated with check (public.can_write_module('siproks'));
create policy siproks_reports_module_update on public.siproks_reports
  for update to authenticated using (public.can_write_module('siproks'))
  with check (public.can_write_module('siproks'));
create policy siproks_reports_module_delete on public.siproks_reports
  for delete to authenticated using (public.can_write_module('siproks'));

-- siproks_documents -> modul siproks
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'siproks_documents' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.siproks_documents', r.policyname);
  end loop;
end $$;
create policy siproks_documents_module_insert on public.siproks_documents
  for insert to authenticated with check (public.can_write_module('siproks'));
create policy siproks_documents_module_update on public.siproks_documents
  for update to authenticated using (public.can_write_module('siproks'))
  with check (public.can_write_module('siproks'));
create policy siproks_documents_module_delete on public.siproks_documents
  for delete to authenticated using (public.can_write_module('siproks'));

-- certificates -> modul studio
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'certificates' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.certificates', r.policyname);
  end loop;
end $$;
create policy certificates_module_insert on public.certificates
  for insert to authenticated with check (public.can_write_module('studio'));
create policy certificates_module_update on public.certificates
  for update to authenticated using (public.can_write_module('studio'))
  with check (public.can_write_module('studio'));
create policy certificates_module_delete on public.certificates
  for delete to authenticated using (public.can_write_module('studio'));

-- certificate_batches -> modul studio
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'certificate_batches' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.certificate_batches', r.policyname);
  end loop;
end $$;
create policy certificate_batches_module_insert on public.certificate_batches
  for insert to authenticated with check (public.can_write_module('studio'));
create policy certificate_batches_module_update on public.certificate_batches
  for update to authenticated using (public.can_write_module('studio'))
  with check (public.can_write_module('studio'));
create policy certificate_batches_module_delete on public.certificate_batches
  for delete to authenticated using (public.can_write_module('studio'));

-- attendance_records -> modul presensi (milik sendiri) -------------------
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'attendance_records' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.attendance_records', r.policyname);
  end loop;
end $$;
create policy attendance_records_module_insert on public.attendance_records
  for insert to authenticated with check (
    public.can_write_module('presensi') and (public.is_admin() or created_by = auth.uid())
  );
create policy attendance_records_module_update on public.attendance_records
  for update to authenticated
  using (public.is_admin() or (public.can_write_module('presensi') and created_by = auth.uid()))
  with check (public.is_admin() or (public.can_write_module('presensi') and created_by = auth.uid()));
create policy attendance_records_module_delete on public.attendance_records
  for delete to authenticated
  using (public.is_admin() or (public.can_write_module('presensi') and created_by = auth.uid()));

-- profiles -> modul data (kebijakan ubah milik sendiri tetap dipertahankan) --
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and cmd <> 'SELECT' and policyname <> 'profiles_update_own'
  loop
    execute format('drop policy %I on public.profiles', r.policyname);
  end loop;
end $$;
create policy profiles_module_update on public.profiles
  for update to authenticated using (public.can_write_module('data'))
  with check (public.can_write_module('data'));

-- school_settings -> hanya Super Administrator ---------------------------
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'school_settings' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.school_settings', r.policyname);
  end loop;
end $$;
create policy school_settings_module_insert on public.school_settings
  for insert to authenticated with check (public.can_write_module('settings'));
create policy school_settings_module_update on public.school_settings
  for update to authenticated using (public.can_write_module('settings'))
  with check (public.can_write_module('settings'));
create policy school_settings_module_delete on public.school_settings
  for delete to authenticated using (public.can_write_module('settings'));
