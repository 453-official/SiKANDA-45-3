/**
 * Pemetaan identitas Portal SSO ke peran/kategori aplikasi.
 * Modul murni (tanpa Deno/DOM) agar dipakai Edge Function dan diuji unit.
 */

export const PORTAL_CATEGORY_MAP: Record<string, string> = {
  GURU: 'guru',
  KEPALA_LAB_KOMPUTER: 'kepala_lab',
  KEPALA_PERPUSTAKAAN: 'kepala_perpus',
  KEPALA_TU: 'kepala_tu',
  OPERATOR: 'operator',
  TENAGA_KEPENDIDIKAN: 'tendik',
  WAKA_KESISWAAN: 'waka_kesiswaan',
  WAKA_KURIKULUM: 'waka_kurikulum',
  WAKASEK: 'wakil_kepala',
  WALI_KELAS: 'wali_kelas',
  KEPALA_SEKOLAH: 'kepala_sekolah',
  ADMIN_PENGELOLA: 'admin',
  ADMIN: 'admin'
};

export interface PortalIdentity {
  /** Peran portal, mis. 'administrator', 'admin_pengelola', 'wali_kelas'. */
  portalRole?: string;
  /** Kategori utama yang ditetapkan portal. */
  primary?: string;
  /** Seluruh kategori portal yang dimiliki akun. */
  categories?: string[];
}

function codeToCategory(code: string | undefined | null): string | null {
  if (!code) return null;
  return PORTAL_CATEGORY_MAP[code] ?? null;
}

/**
 * Kategori staf utama: klaim `primary` didahulukan bila dikenal, lalu urutan
 * kategori (perilaku lama), dengan jatuh ke guru dan peran wali kelas/kepala
 * sekolah bila belum ada kategori yang jelas.
 */
export function resolveStaffCategory(input: PortalIdentity): string {
  const fromPrimary = codeToCategory(input.primary);
  if (fromPrimary) return fromPrimary;
  let category = '';
  for (const code of input.categories ?? []) {
    const mapped = codeToCategory(code);
    if (mapped) {
      category = mapped;
      break;
    }
  }
  if (!category) category = 'guru';
  if (category === 'guru' && ['wali_kelas', 'kepala_sekolah'].includes(input.portalRole ?? '')) {
    return input.portalRole ?? 'guru';
  }
  return category;
}

/**
 * Peran aplikasi mengikuti KATEGORI AKTIF saja: administrator hanya bila
 * kategori aktif (primary) adalah Admin Pengelola. Kategori lain yang ada di
 * daftar tidak menambah hak saat tidak aktif. Bila tidak ada kategori yang
 * dikenal, peran portal administrator/admin pengelola dipakai sebagai cadangan.
 * is_super_admin tidak pernah diatur di sini.
 */
export function resolveAppRole(input: PortalIdentity): 'administrator' | 'teacher' {
  const active = codeToCategory(input.primary) ?? (input.categories ?? []).map(codeToCategory).find(Boolean) ?? null;
  if (active) return active === 'admin' ? 'administrator' : 'teacher';
  const role = input.portalRole ?? '';
  return role === 'administrator' || role === 'admin_pengelola' ? 'administrator' : 'teacher';
}

const STUDENT_ROLES = new Set(['siswa', 'student', 'alumni', 'peserta_didik']);
const STUDENT_CATEGORIES = new Set(['SISWA', 'ALUMNI', 'PESERTA_DIDIK']);

/**
 * Identitas siswa/alumni bukan pengguna SiKANDA (portal siswa ada di website
 * sekolah). Ditolak sebelum akun/profil apa pun dibuat. Bila identitas juga
 * punya kategori staf yang sah (mis. guru yang tercatat alumni), tetap diizinkan.
 */
export function isStudentPortalIdentity(input: PortalIdentity): boolean {
  if (STUDENT_ROLES.has((input.portalRole ?? '').toLowerCase())) return true;
  const codes = [input.primary, ...(input.categories ?? [])].filter((code): code is string => Boolean(code));
  const hasStaffCategory = codes.some((code) => Boolean(PORTAL_CATEGORY_MAP[code]));
  const hasStudentCategory = codes.some((code) => STUDENT_CATEGORIES.has(code));
  return hasStudentCategory && !hasStaffCategory;
}

/** Semua kategori terpetakan selain kategori utama, tanpa duplikat. */
export function resolveExtraDuties(input: PortalIdentity, staffCategory: string): string[] {
  const duties = (input.categories ?? [])
    .map((code) => codeToCategory(code))
    .filter((value): value is string => Boolean(value) && value !== staffCategory);
  return Array.from(new Set(duties));
}
