-- ===== Penjaga kolom sensitif profil + kategori aktif =====
-- active_category diisi oleh portal-session (service_role) saat login SSO dan
-- dibaca helper akses. Pengguna tidak boleh mengubahnya sendiri.

alter table public.profiles add column if not exists active_category text;

update public.profiles
set active_category = staff_category
where active_category is null;

create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- service_role (Edge Function / admin) adalah satu-satunya penulis kategori aktif.
  if coalesce(current_setting('role', true), '') = 'service_role' then
    return new;
  end if;
  if new.active_category is distinct from old.active_category
     or new.is_super_admin is distinct from old.is_super_admin then
    raise exception 'Kategori aktif dan status super admin hanya diatur sistem'
      using errcode = '42501';
  end if;
  -- Super Administrator mengelola peran/kategori staf lewat panel akses.
  if not public.is_super_admin()
     and (new.role is distinct from old.role
       or new.staff_category is distinct from old.staff_category
       or new.is_active is distinct from old.is_active
       or new.extra_duties is distinct from old.extra_duties) then
    raise exception 'Hanya Super Administrator yang dapat mengubah peran/kategori akun'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_privileges on public.profiles;
create trigger profiles_guard_privileges
  before update on public.profiles
  for each row execute function public.guard_profile_privileges();
