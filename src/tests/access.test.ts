import { describe, expect, it } from 'vitest';
import {
  adminPathsFor,
  canAccessAdminPath,
  canWriteAdminData,
  hasAdminAccess,
  homeFor,
  isSuperAdmin,
  toStaffCategory
} from '../lib/access';

describe('akses berdasarkan kategori akun', () => {
  it('guru biasa hanya mendapat area guru (tanpa halaman admin)', () => {
    const guru = { role: 'teacher', staff_category: 'guru', extra_duties: [] };
    expect(hasAdminAccess(guru)).toBe(false);
    expect(homeFor(guru)).toBe('/teacher');
    expect(canAccessAdminPath(guru, '/admin')).toBe(false);
  });

  it('Super Administrator mendapat semua halaman termasuk Pengaturan', () => {
    const superAdmin = { role: 'administrator', staff_category: null, is_super_admin: true };
    expect(isSuperAdmin(superAdmin)).toBe(true);
    expect(canAccessAdminPath(superAdmin, '/admin/settings')).toBe(true);
    expect(canAccessAdminPath(superAdmin, '/admin/sias')).toBe(true);
    expect(canAccessAdminPath(superAdmin, '/admin/presensi/kelas')).toBe(true);
  });

  it('Administrator biasa tidak membuka Pengaturan tetapi tetap modul operasional', () => {
    const admin = { role: 'administrator', staff_category: null, is_super_admin: false };
    expect(isSuperAdmin(admin)).toBe(false);
    expect(canAccessAdminPath(admin, '/admin/settings')).toBe(false);
    expect(canAccessAdminPath(admin, '/admin/data')).toBe(true);
    expect(canAccessAdminPath(admin, '/admin/sias')).toBe(true);
    expect(canAccessAdminPath(admin, '/admin/studio')).toBe(true);
  });

  it('kategori akun Admin (guru) juga tidak mendapat Pengaturan', () => {
    const adminCategory = { role: 'teacher', staff_category: 'admin', extra_duties: [] };
    expect(canAccessAdminPath(adminCategory, '/admin/settings')).toBe(false);
    expect(canAccessAdminPath(adminCategory, '/admin/academic')).toBe(true);
  });

  it('waka kurikulum membuka akademik & ujian, bukan SIAS/pengaturan', () => {
    const waka = { role: 'teacher', staff_category: 'waka_kurikulum', extra_duties: [] };
    expect(canAccessAdminPath(waka, '/admin/academic')).toBe(true);
    expect(canAccessAdminPath(waka, '/admin/kegiatan-ujian')).toBe(true);
    expect(canAccessAdminPath(waka, '/admin/recap')).toBe(true);
    expect(canAccessAdminPath(waka, '/admin/sias')).toBe(false);
    expect(canAccessAdminPath(waka, '/admin/settings')).toBe(false);
  });

  it('studio desain tidak pernah disembunyikan dari staf yang punya akses admin', () => {
    for (const category of ['wali_kelas', 'tendik', 'kepala_tu', 'operator'] as const) {
      expect(canAccessAdminPath({ role: 'teacher', staff_category: category }, '/admin/studio')).toBe(true);
      expect(canAccessAdminPath({ role: 'teacher', staff_category: category }, '/admin/studio/kartu')).toBe(true);
    }
  });

  it('tugas tambahan menambah akses di atas kategori utama', () => {
    const base = { role: 'teacher', staff_category: 'guru', extra_duties: [] };
    const waka = { ...base, extra_duties: ['waka_kurikulum'] };
    expect(canAccessAdminPath(base, '/admin/academic')).toBe(false);
    expect(canAccessAdminPath(waka, '/admin/academic')).toBe(true);
    expect(adminPathsFor(waka)).toContain('/admin/academic');
  });

  it('dashboard hanya cocok persis, bukan seluruh area admin', () => {
    const tendik = { role: 'teacher', staff_category: 'tendik', extra_duties: [] };
    expect(canAccessAdminPath(tendik, '/admin')).toBe(true);
    expect(canAccessAdminPath(tendik, '/admin/settings')).toBe(false);
    expect(canAccessAdminPath(tendik, '/admin/sias')).toBe(true);
  });

  it('kategori tak dikenal jatuh ke guru', () => {
    expect(toStaffCategory('waka_misterius')).toBe('guru');
    expect(toStaffCategory(undefined)).toBe('guru');
    expect(toStaffCategory('kepala_sekolah')).toBe('kepala_sekolah');
  });
});

describe('hak menulis data induk', () => {
  it('Administrator operasional (termasuk Super Administrator) boleh menulis', () => {
    expect(canWriteAdminData({ role: 'administrator', staff_category: 'admin' })).toBe(true);
    expect(canWriteAdminData({ role: 'administrator', is_super_admin: true })).toBe(true);
    expect(canWriteAdminData({ role: 'administrator', is_super_admin: false })).toBe(true);
  });

  it('kategori staf yang hanya membaca tidak boleh menulis', () => {
    const readOnly = [
      'kepala_sekolah',
      'wali_kelas',
      'waka_kurikulum',
      'waka_kesiswaan',
      'wakil_kepala',
      'kepala_tu',
      'kepala_lab',
      'kepala_perpus',
      'tendik',
      'operator',
      'guru'
    ] as const;
    for (const category of readOnly) {
      expect(canWriteAdminData({ role: 'teacher', staff_category: category })).toBe(false);
    }
  });

  it('tanpa peran administrator tetap tidak boleh menulis', () => {
    expect(canWriteAdminData({ role: null })).toBe(false);
    expect(canWriteAdminData({ role: 'teacher', staff_category: 'admin' })).toBe(false);
  });
});
