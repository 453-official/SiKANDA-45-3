/**
 * Aturan akses berbasis kategori akun guru/tendik.
 *
 * `role` tetap administrator/teacher (untuk RLS), sedangkan `staff_category`
 * menentukan menu yang ditampilkan. Studio Desain selalu boleh untuk staf.
 * Administrator melihat semua. Tugas tambahan (`extra_duties`) menambah akses
 * di atas kategori utama.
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
  { id: 'waka_kurikulum', label: 'Waka Kurikulum', description: 'Akademik, ujian, presensi, rekap, dan Studio Desain.' },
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
  studio: '/admin/studio',
  presensi: '/admin/presensi',
  kegiatan: '/admin/kegiatan-ujian',
  recap: '/admin/recap',
  settings: '/admin/settings'
} as const;

const { dashboard, data, sias, siproks, academic, studio, presensi, kegiatan, recap, administrasi } = ADMIN_PATHS;

const ADMIN_PATHS_BY_CATEGORY: Record<StaffCategory, string[]> = {
  guru: [],
  wali_kelas: [dashboard, administrasi, data, siproks, presensi, recap, studio],
  waka_kurikulum: [dashboard, administrasi, data, siproks, academic, presensi, kegiatan, recap, studio],
  waka_kesiswaan: [dashboard, administrasi, data, presensi, kegiatan, recap, sias, siproks, studio],
  wakil_kepala: [dashboard, administrasi, data, sias, siproks, academic, presensi, kegiatan, recap, studio],
  kepala_sekolah: [dashboard, administrasi, data, sias, siproks, academic, presensi, kegiatan, recap, studio],
  kepala_tu: [dashboard, administrasi, data, sias, siproks, studio],
  kepala_lab: [dashboard, administrasi, data, sias, studio],
  kepala_perpus: [dashboard, administrasi, data, sias, studio],
  operator: [dashboard, administrasi, data, studio],
  tendik: [dashboard, administrasi, sias, studio],
  admin: [dashboard, administrasi, data, sias, siproks, academic, presensi, kegiatan, recap, studio]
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

const REGULAR_ADMIN_PATHS = [dashboard, administrasi, data, sias, siproks, academic, presensi, kegiatan, recap, studio];

/** Semua path admin yang boleh dibuka subjek (kategori utama + tugas tambahan). */
export function adminPathsFor(subject: AccessSubject): string[] {
  if (isSuperAdmin(subject)) return Object.values(ADMIN_PATHS);
  if (subject.role === 'administrator') return REGULAR_ADMIN_PATHS;
  const paths = new Set<string>();
  for (const category of [subject.staff_category, ...(subject.extra_duties ?? [])]) {
    for (const path of ADMIN_PATHS_BY_CATEGORY[toStaffCategory(category)]) paths.add(path);
  }
  return [...paths];
}

export function hasAdminAccess(subject: AccessSubject): boolean {
  return subject.role === 'administrator' || adminPathsFor(subject).length > 0;
}

/**
 * Menulis data induk hanya untuk Administrator operasional (termasuk Super
 * Administrator dan Admin Pengelola). Kategori staf lain hanya membaca;
 * pencatatan presensi, persetujuan SIAS lewat RPC, dan Studio Desain tetap
 * berjalan sesuai kewenangannya masing-masing.
 */
export function canWriteAdminData(subject: AccessSubject): boolean {
  return subject.role === 'administrator';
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
