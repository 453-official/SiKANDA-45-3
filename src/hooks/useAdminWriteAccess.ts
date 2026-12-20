import { canWriteAdminData } from '../lib/access';
import { useAuth } from './useAuth';

/**
 * Apakah akun yang sedang masuk boleh menulis data induk di halaman admin.
 * Kategori staf selain Administrator operasional hanya membaca.
 */
export function useAdminWriteAccess(): boolean {
  const { profile } = useAuth();
  return canWriteAdminData({
    role: profile?.role,
    staff_category: profile?.staff_category,
    extra_duties: profile?.extra_duties,
    is_super_admin: profile?.is_super_admin
  });
}
