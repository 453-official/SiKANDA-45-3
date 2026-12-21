import { canWriteModule, type AdminModule } from '../lib/access';
import { useAuth } from './useAuth';

/**
 * Apakah akun yang sedang masuk boleh menulis (simpan/hapus/unggah) pada modul
 * admin tertentu. Kategori staf selain pengelola modul hanya membaca.
 */
export function useAdminModuleWrite(module: AdminModule): boolean {
  const { profile } = useAuth();
  return canWriteModule(
    {
      role: profile?.role,
      staff_category: profile?.staff_category,
      is_super_admin: profile?.is_super_admin
    },
    module
  );
}
