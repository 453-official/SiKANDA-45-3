/**
 * Aturan akses berbasis kategori akun guru/tendik.
 *
 * `role` tetap administrator/teacher (untuk RLS), sedangkan `staff_category`
 * (kategori AKTIF) menentukan menu yang ditampilkan. Tugas tambahan
 * (`extra_duties`) TIDAK menambah menu: beralih peran dilakukan di portal.
 * Studio Desain selalu boleh untuk staf. Administrator melihat semua.
 */
export type StaffCategory =
  | 'guru'
  | 'wali_kelas'
  | 'waka_kurikulum'
  | 'waka_kesiswaan'
  | 'wakil_kepala'
  | 'kepala_sekolah'
  | 'kepala_tu'
  | 'kepala_lab'
  | 'kepala_perpus'
  | 'operator'
  | 'tendik'
  | 'admin';

export interface StaffCategoryOption {
  id: StaffCategory;
  label: string;
  description: string;
}

export const STAFF_CATEGORIES: StaffCategoryOption[] = [
  { id: 'guru', label: 'Guru Mapel', description: 'Presensi, rekap, dan Studio Desain.' },
  { id: 'wali_kelas', label: 'Wali Kelas', description: 'Data siswa, presensi, rekap, dan Studio Desain.' },
  { id: 'waka_kurikulum', label: 'Waka Kurikulum', description: 'Kurikulum, akademik, ujian, presensi, rekap, dan Studio Desain.' },
  { id: 'waka_kesiswaan', label: 'Waka Kesiswaan', description: 'Kegiatan, ujian, presensi, rekap, SIAS, dan Studio Desain.' },
  { id: 'wakil_kepala', label: 'Wakil Kepala Sekolah', description: 'Seluruh modul operasional kecuali pengaturan sistem.' },
  { id: 'kepala_sekolah', label: 'Kepala Sekolah', description: 'Pemantauan seluruh modul dan pengaturan.' },
  { id: 'kepala_tu', label: 'Kepala Tata Usaha', description: 'Data induk, SIAS, dan Studio Desain.' },
  { id: 'kepala_lab', label: 'Kepala Laboratorium Komputer', description: 'Data induk, SIAS (inventaris), dan Studio Desain.' },
  { id: 'kepala_perpus', label: 'Kepala Perpustakaan', description: 'Data induk, SIAS (inventaris), dan Studio Desain.' },
  { id: 'operator', label: 'Operator Sekolah', description: 'Data induk, pengaturan, dan Studio Desain.' },
  { id: 'tendik', label: 'Tenaga Kependidikan', description: 'SIAS dan Studio Desain.' },
  { id: 'admin', label: 'Admin', description: 'Seluruh modul operasional dan pengaturan.' }
];

export const STAFF_CATEGORY_LABELS: Record<StaffCategory, string> = Object.fromEntries(
  STAFF_CATEGORIES.map((item) => [item.id, item.label])
) as Record<StaffCategory, string>;

export interface AccessSubject {
  role?: string | null;
  staff_category?: string | null;
  /** Catatan tugas tambahan; tidak menambah menu maupun hak tulis. */
  extra_duties?: string[] | null;
  is_super_admin?: boolean | null;
}

export const ADMIN_PATHS = {
  dashboard: '/admin',
  data: '/admin/data',
  sias: '/admin/sias',
  administrasi: '/admin/administrasi',
  siproks: '/admin/siproks',
  academic: '/admin/academic',
  kurikulum: '/admin/kurikulum',
  studio: '/admin/studio',
  presensi: '/admin/presensi',
  kegiatan: '/admin/kegiatan-ujian',
  recap: '/admin/recap',
  kalender: '/admin/kalender',
  settings: '/admin/settings'
} as const;

export type AdminModule = keyof typeof ADMIN_PATHS;

const { dashboard, data, sias, siproks, academic, kurikulum, studio, presensi, kegiatan, recap, administrasi, kalender } = ADMIN_PATHS;

/**
 * Modul yang dipakai BERSAMA lintas kategori (bukan tugas tambahan).
 * Administrasi adalah pintu bersama dokumen kegiatan, SIAS, dan SIPROKS,
 * sehingga dipakai bersama oleh pengelola (admin), operator, kepala TU,
 * dan tenaga kependidikan.
 */
const SHARED_ADMIN_MODULES: Partial<Record<AdminModule, StaffCategory[]>> = {
  administrasi: ['admin', 'operator', 'kepala_tu', 'tendik']
};

const ADMIN_PATHS_BY_CATEGORY: Record<StaffCategory, string[]> = {
  guru: [],
  wali_kelas: [dashboard, administrasi, data, siproks, presensi, recap, studio, kalender],
  waka_kurikulum: [dashboard, administrasi, data, siproks, academic, kurikulum, presensi, kegiatan, recap, studio, kalender],
  waka_kesiswaan: [dashboard, administrasi, data, presensi, kegiatan, recap, sias, siproks, studio, kalender],
  wakil_kepala: [dashboard, administrasi, data, sias, siproks, academic, kurikulum, presensi, kegiatan, recap, studio, kalender],
  kepala_sekolah: [dashboard, administrasi, data, sias, siproks, academic, kurikulum, presensi, kegiatan, recap, studio, kalender],
  // Administrasi untuk kategori berikut masuk lewat SHARED_ADMIN_MODULES.
  kepala_tu: [dashboard, data, sias, siproks, studio, kalender],
  kepala_lab: [dashboard, administrasi, data, sias, studio, kalender],
  kepala_perpus: [dashboard, administrasi, data, sias, studio, kalender],
  operator: [dashboard, data, studio, kalender],
  tendik: [dashboard, sias, studio, kalender],
  admin: [dashboard, data, sias, siproks, academic, kurikulum, presensi, kegiatan, recap, studio, kalender]
};

/** Normalisasi nilai kategori dari database/input menjadi kategori yang dikenal. */
export function toStaffCategory(value: unknown): StaffCategory {
  return STAFF_CATEGORIES.some((item) => item.id === value) ? (value as StaffCategory) : 'guru';
}

/**
 * Super Administrator = pemilik sistem: seluruh modul termasuk Pengaturan.
 * Administrator biasa: seluruh modul operasional TANPA Pengaturan.
 */
export function isSuperAdmin(subject: AccessSubject): boolean {
  return subject.role === 'administrator' && subject.is_super_admin === true;
}

const REGULAR_ADMIN_PATHS = [dashboard, administrasi, data, sias, siproks, academic, kurikulum, presensi, kegiatan, recap, studio, kalender];

/**
 * Semua path admin yang boleh dibuka subjek: hanya dari kategori AKTIF,
 * ditambah modul bersama yang dideklarasikan di SHARED_ADMIN_MODULES.
 * Tugas tambahan tidak menambah menu (beralih peran dilakukan di portal).
 */
export function adminPathsFor(subject: AccessSubject): string[] {
  if (isSuperAdmin(subject)) return Object.values(ADMIN_PATHS);
  if (subject.role === 'administrator') return REGULAR_ADMIN_PATHS;
  const category = toStaffCategory(subject.staff_category);
  const paths = new Set<string>(ADMIN_PATHS_BY_CATEGORY[category]);
  for (const [module, categories] of Object.entries(SHARED_ADMIN_MODULES) as Array<[AdminModule, StaffCategory[]]>) {
    if (categories.includes(category)) paths.add(ADMIN_PATHS[module]);
  }
  return [...paths];
}

/** Modul admin terpanjang yang cocok dengan path, mis. /admin/presensi/rekap -> presensi. */
export function adminModuleForPath(pathname: string): AdminModule | null {
  let best: AdminModule | null = null;
  let bestLength = -1;
  for (const [module, base] of Object.entries(ADMIN_PATHS) as Array<[AdminModule, string]>) {
    if ((pathname === base || pathname.startsWith(`${base}/`)) && base.length > bestLength) {
      best = module;
      bestLength = base.length;
    }
  }
  return best;
}

export function hasAdminAccess(subject: AccessSubject): boolean {
  return subject.role === 'administrator' || adminPathsFor(subject).length > 0;
}

/**
 * Modul yang boleh DITULIS (simpan/hapus/unggah) per kategori aktif.
 * Modul yang tidak tercantum hanya bisa dibaca. Pengecualian yang tetap
 * berjalan: pencatatan presensi sesuai RLS, persetujuan SIAS lewat RPC
 * sias_apply_workflow, dan Studio Desain untuk staf yang dapat membukanya.
 */
const WRITE_MODULES_BY_CATEGORY: Record<StaffCategory, AdminModule[]> = {
  // Presensi miliknya sendiri (dibatasi RLS) + Studio Desain.
  guru: ['presensi', 'studio'],
  // Presensi kelas dan rekap.
  wali_kelas: ['presensi', 'recap', 'studio'],
  // Modul bidang kurikulum: akademik, ujian/kegiatan, presensi, rekap.
  waka_kurikulum: ['academic', 'kurikulum', 'kegiatan', 'presensi', 'recap', 'studio', 'kalender'],
  // Modul bidang kesiswaan: kegiatan, presensi, rekap, SIAS.
  waka_kesiswaan: ['kegiatan', 'presensi', 'recap', 'sias', 'studio'],
  // Seluruh modul operasional kecuali pengaturan sistem.
  wakil_kepala: ['data', 'sias', 'administrasi', 'siproks', 'academic', 'presensi', 'kegiatan', 'recap', 'studio', 'kalender'],
  // Hanya persetujuan/peninjauan SIAS lewat RPC; tidak menulis langsung.
  kepala_sekolah: ['kalender'],
  // Tata usaha: data induk, SIAS, administrasi.
  kepala_tu: ['data', 'sias', 'administrasi', 'studio', 'kalender'],
  // Inventaris laboratorium/perpustakaan lewat SIAS.
  kepala_lab: ['sias', 'studio'],
  kepala_perpus: ['sias', 'studio'],
  // Operator: data induk dan administrasi.
  operator: ['data', 'administrasi', 'studio', 'kalender'],
  // Tenaga kependidikan: SIAS.
  tendik: ['sias', 'studio'],
  // Admin Pengelola: seluruh modul operasional (pengaturan tetap super admin).
  admin: ['data', 'sias', 'administrasi', 'siproks', 'academic', 'kurikulum', 'presensi', 'kegiatan', 'recap', 'studio', 'kalender']
};

/** Modul yang dapat ditulis kategori (dipakai tes paritas dengan RLS SQL). */
export function writeModulesFor(category: StaffCategory): AdminModule[] {
  return WRITE_MODULES_BY_CATEGORY[category];
}

/**
 * Boleh menulis pada modul tertentu? Ditentukan kategori aktif (atau peran
 * administrator). Pengaturan sistem hanya untuk Super Administrator.
 */
export function canWriteModule(subject: AccessSubject, module: AdminModule): boolean {
  if (module === 'settings') return isSuperAdmin(subject);
  if (isSuperAdmin(subject) || subject.role === 'administrator') return true;
  return WRITE_MODULES_BY_CATEGORY[toStaffCategory(subject.staff_category)].includes(module);
}

/**
 * Path dianggap boleh bila persis sama dengan dasar yang diizinkan, atau berada
 * di bawahnya. Dasar '/admin' hanya cocok persis (dashboard), bukan seluruh area.
 */
export function canAccessAdminPath(subject: AccessSubject, pathname: string): boolean {
  return adminPathsFor(subject).some(
    (base) => pathname === base || (base !== ADMIN_PATHS.dashboard && pathname.startsWith(`${base}/`))
  );
}

/** Halaman mula untuk subjek: dashboard admin bila punya akses, selain itu area guru. */
export function homeFor(subject: AccessSubject): string {
  return hasAdminAccess(subject) ? '/admin' : '/teacher';
}
