-- ===== Kurikulum K3: piket guru dan piket kelas =====
-- Aditif. Hari efektif mengikuti time_slots (K2); nama siswa piket kelas
-- diambil dari rombel (students) saat roster dibuat.
--   1) teacher_duty_entries -- piket harian guru per tahun pelajaran,
--   2) class_duty_entries   -- piket kebersihan siswa per kelas per hari.
-- Akses: tulis hanya penulis modul kurikulum (Waka Kurikulum/Admin);
-- baca pengelola kurikulum, guru piket melihat jadwalnya sendiri,
-- guru/wali kelas membaca piket kelas binaannya. Siswa tanpa akses.

-- 1) Piket guru ------------------------------------------------------------------
create table if not exists public.teacher_duty_entries (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  duty_date        date not null,
  teacher_id       uuid not null references public.profiles (id) on delete cascade,
  role             text not null default 'Piket' check (char_length(btrim(role)) between 1 and 60),
  note             text not null default '' check (char_length(note) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (academic_year_id, duty_date, teacher_id)
);

create index if not exists teacher_duty_year_date_idx
  on public.teacher_duty_entries (academic_year_id, duty_date);
create index if not exists teacher_duty_teacher_idx
  on public.teacher_duty_entries (teacher_id, duty_date);

drop trigger if exists teacher_duty_entries_updated_at on public.teacher_duty_entries;
create trigger teacher_duty_entries_updated_at
  before update on public.teacher_duty_entries
  for each row execute function public.set_updated_at();

alter table public.teacher_duty_entries enable row level security;
grant select, insert, update, delete on public.teacher_duty_entries to authenticated;

drop policy if exists teacher_duty_entries_select on public.teacher_duty_entries;
create policy teacher_duty_entries_select on public.teacher_duty_entries
  for select to authenticated
  using (public.is_active_user() and (public.can_read_module('kurikulum') or teacher_id = auth.uid()));

drop policy if exists teacher_duty_entries_insert on public.teacher_duty_entries;
create policy teacher_duty_entries_insert on public.teacher_duty_entries
  for insert to authenticated with check (public.can_write_module('kurikulum'));

drop policy if exists teacher_duty_entries_update on public.teacher_duty_entries;
create policy teacher_duty_entries_update on public.teacher_duty_entries
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

drop policy if exists teacher_duty_entries_delete on public.teacher_duty_entries;
create policy teacher_duty_entries_delete on public.teacher_duty_entries
  for delete to authenticated using (public.can_write_module('kurikulum'));

-- 2) Piket kelas/siswa --------------------------------------------------------------
create table if not exists public.class_duty_entries (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id) on delete cascade,
  class_id         uuid not null references public.classes (id) on delete cascade,
  duty_date        date not null,
  student_id       uuid references public.students (id) on delete set null,
  student_name     text not null check (char_length(btrim(student_name)) between 1 and 120),
  note             text not null default '' check (char_length(note) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (academic_year_id, class_id, duty_date, student_id)
);

create index if not exists class_duty_year_class_date_idx
  on public.class_duty_entries (academic_year_id, class_id, duty_date);

drop trigger if exists class_duty_entries_updated_at on public.class_duty_entries;
create trigger class_duty_entries_updated_at
  before update on public.class_duty_entries
  for each row execute function public.set_updated_at();

alter table public.class_duty_entries enable row level security;
grant select, insert, update, delete on public.class_duty_entries to authenticated;

-- Baca: pengelola kurikulum, atau wali kelas kelas tersebut.
drop policy if exists class_duty_entries_select on public.class_duty_entries;
create policy class_duty_entries_select on public.class_duty_entries
  for select to authenticated
  using (public.is_active_user() and (public.can_read_module('kurikulum') or public.homeroom_of(class_id)));

drop policy if exists class_duty_entries_insert on public.class_duty_entries;
create policy class_duty_entries_insert on public.class_duty_entries
  for insert to authenticated with check (public.can_write_module('kurikulum'));

drop policy if exists class_duty_entries_update on public.class_duty_entries;
create policy class_duty_entries_update on public.class_duty_entries
  for update to authenticated using (public.can_write_module('kurikulum'))
  with check (public.can_write_module('kurikulum'));

drop policy if exists class_duty_entries_delete on public.class_duty_entries;
create policy class_duty_entries_delete on public.class_duty_entries
  for delete to authenticated using (public.can_write_module('kurikulum'));
