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
 * Peran aplikasi: administrator untuk peran portal administrator/admin
 * pengelola ATAU bila kategori mana pun (termasuk primary) adalah admin.
 * is_super_admin tidak pernah diatur di sini.
 */
export function resolveAppRole(input: PortalIdentity): 'administrator' | 'teacher' {
  const role = input.portalRole ?? '';
  if (role === 'administrator' || role === 'admin_pengelola') return 'administrator';
  const codes = [input.primary, ...(input.categories ?? [])];
  if (codes.some((code) => codeToCategory(code) === 'admin')) return 'administrator';
  return 'teacher';
}

/** Semua kategori terpetakan selain kategori utama, tanpa duplikat. */
export function resolveExtraDuties(input: PortalIdentity, staffCategory: string): string[] {
  const duties = (input.categories ?? [])
    .map((code) => codeToCategory(code))
    .filter((value): value is string => Boolean(value) && value !== staffCategory);
  return Array.from(new Set(duties));
}
