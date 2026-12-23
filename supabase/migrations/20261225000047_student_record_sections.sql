-- ===== Buku Induk: seksi F, J-O =====
-- Aditif. Nilai/kehadiran tetap tidak diduplikasi; tabel ini menyimpan data
-- yang belum punya tempat lain: riwayat kelas, ekstrakurikuler, beasiswa,
-- catatan kepribadian, kelulusan, dan jejak revisi.

create table if not exists public.student_class_history (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  academic_year_id uuid references public.academic_years (id) on delete set null,
  class_name text not null default '',
  homeroom_name text not null default '',
  attendance_no text not null default '',
  student_count integer,
  outcome text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (student_id, academic_year_id)
);

create table if not exists public.student_extracurriculars (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  academic_year_id uuid references public.academic_years (id) on delete set null,
  name text not null default '',
  grade text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.student_scholarships (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  kind text not null default '',
  year text not null default '',
  source text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.student_character_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  academic_year_id uuid references public.academic_years (id) on delete set null,
  kind text not null default 'wali_kelas' check (kind in ('karakter', 'pelanggaran', 'konseling', 'wali_kelas')),
  note text not null default '',
  recorded_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.student_graduations (
  student_id uuid primary key references public.students (id) on delete cascade,
  graduation_year text not null default '',
  graduation_date date,
  ijazah_number text not null default '',
  skl_number text not null default '',
  note text not null default '',
  next_school text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.student_record_revisions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  changed_by uuid references auth.users (id) on delete set null,
  note text not null default '',
  changed_at timestamptz not null default now()
);

-- Jejak revisi otomatis setiap identitas buku induk diubah.
create or replace function public.log_student_record_revision()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.student_record_revisions (student_id, changed_by, note)
  values (new.student_id, auth.uid(), 'Identitas buku induk diperbarui');
  return new;
end;
$$;

drop trigger if exists student_details_revision on public.student_details;
create trigger student_details_revision
  after update on public.student_details
  for each row execute function public.log_student_record_revision();

-- RLS sama dengan seksi A-C: baca admin/KTU/operator/kepala sekolah/wali kelas
-- kelasnya; tulis admin/KTU/operator; hapus admin. Revisi hanya dibaca.
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'student_class_history', 'student_extracurriculars', 'student_scholarships',
    'student_character_notes', 'student_graduations'
  ]
  loop
    execute format('alter table public.%I enable row level security', tbl);

    execute format('drop policy if exists %I_select on public.%I', tbl, tbl);
    execute format($f$
      create policy %I_select on public.%I
        for select to authenticated using (
          public.is_admin()
          or public.current_staff_category() in ('kepala_tu', 'operator', 'kepala_sekolah')
          or exists (
            select 1 from public.students s
            where s.id = student_id and public.homeroom_of(s.class_id)
          )
        )
    $f$, tbl, tbl);

    execute format('drop policy if exists %I_insert on public.%I', tbl, tbl);
    execute format($f$
      create policy %I_insert on public.%I
        for insert to authenticated with check (
          public.is_admin() or public.current_staff_category() in ('kepala_tu', 'operator')
        )
    $f$, tbl, tbl);

    execute format('drop policy if exists %I_update on public.%I', tbl, tbl);
    execute format($f$
      create policy %I_update on public.%I
        for update to authenticated
        using (public.is_admin() or public.current_staff_category() in ('kepala_tu', 'operator'))
        with check (public.is_admin() or public.current_staff_category() in ('kepala_tu', 'operator'))
    $f$, tbl, tbl);

    execute format('drop policy if exists %I_delete on public.%I', tbl, tbl);
    execute format($f$
      create policy %I_delete on public.%I
        for delete to authenticated using (public.is_admin())
    $f$, tbl, tbl);

    execute format('grant select, insert, update, delete on public.%I to authenticated', tbl);
  end loop;

  -- Jejak revisi: baca pimpinan/TU, tanpa tulis langsung.
  execute 'alter table public.student_record_revisions enable row level security';
  execute 'drop policy if exists student_record_revisions_select on public.student_record_revisions';
  execute $f$
    create policy student_record_revisions_select on public.student_record_revisions
      for select to authenticated using (
        public.is_admin() or public.current_staff_category() in ('kepala_tu', 'kepala_sekolah')
      )
  $f$;
  execute 'grant select on public.student_record_revisions to authenticated';
end $$;
