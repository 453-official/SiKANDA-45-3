-- ===== Buku Induk Peserta Didik =====
-- Aditif: identitas tambahan, orang tua/wali, dan kesehatan per tahun.
-- Nilai, kehadiran, prestasi, dan mutasi TIDAK diduplikasi: dibaca dari modul
-- yang sudah ada saat buku induk ditampilkan/dicetak.

create table if not exists public.student_details (
  student_id uuid primary key references public.students (id) on delete cascade,
  nickname text not null default '',
  nik text not null default '',
  kk_number text not null default '',
  birth_cert_number text not null default '',
  religion text not null default '',
  citizenship text not null default 'Indonesia',
  child_order smallint,
  siblings_count smallint,
  child_status text not null default 'kandung' check (child_status in ('kandung', 'yatim', 'piatu', 'yatim piatu', 'angkat')),
  daily_language text not null default '',
  blood_type text not null default '',
  illness_history text not null default '',
  special_needs text not null default '',
  street text not null default '',
  rt text not null default '',
  rw text not null default '',
  village text not null default '',
  district text not null default '',
  regency text not null default '',
  province text not null default '',
  postal_code text not null default '',
  phone text not null default '',
  email text not null default '',
  transportation text not null default '',
  distance_km numeric check (distance_km is null or distance_km >= 0),
  entry_path text not null default '',
  registration_number text not null default '',
  registration_date date,
  origin_school text not null default '',
  origin_school_address text not null default '',
  origin_school_year text not null default '',
  origin_ijazah text not null default '',
  origin_average numeric,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.student_parents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  kind text not null check (kind in ('ayah', 'ibu', 'wali')),
  full_name text not null default '',
  nik text not null default '',
  religion text not null default '',
  education text not null default '',
  occupation text not null default '',
  income text not null default '',
  is_alive boolean not null default true,
  address text not null default '',
  phone text not null default '',
  guardian_relation text not null default '',
  updated_at timestamptz not null default now(),
  unique (student_id, kind)
);

create table if not exists public.student_health_checks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  academic_year_id uuid references public.academic_years (id) on delete set null,
  weight_kg numeric check (weight_kg is null or weight_kg > 0),
  height_cm numeric check (height_cm is null or height_cm > 0),
  nutrition_status text not null default '',
  immunization text not null default '',
  illness text not null default '',
  special_needs text not null default '',
  vision text not null default '',
  hearing text not null default '',
  dental text not null default '',
  uks_note text not null default '',
  created_at timestamptz not null default now(),
  unique (student_id, academic_year_id)
);

-- ---- RLS: baca penuh admin/KTU/operator/kepala sekolah/wali kelas kelasnya;
-- ---- tulis admin/KTU/operator (kategori aktif, lihat can_write_module).
do $$
declare
  tbl text;
begin
  foreach tbl in array array['student_details', 'student_parents', 'student_health_checks']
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
end $$;
