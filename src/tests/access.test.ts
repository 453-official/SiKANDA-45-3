import { describe, expect, it } from 'vitest';
import {
  adminModuleForPath,
  adminPathsFor,
  canAccessAdminPath,
  canWriteModule,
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

  it('tugas tambahan tidak menambah menu; menu hanya dari kategori aktif', () => {
    const base = { role: 'teacher', staff_category: 'guru', extra_duties: [] };
    const withDuties = { ...base, extra_duties: ['waka_kurikulum', 'admin'] };
    expect(canAccessAdminPath(base, '/admin/academic')).toBe(false);
    expect(canAccessAdminPath(withDuties, '/admin/academic')).toBe(false);
    expect(adminPathsFor(withDuties)).not.toContain('/admin/academic');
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

describe('hak tulis per modul', () => {
  const staff = (category: string, extra: Record<string, unknown> = {}) => ({
    role: 'teacher',
    staff_category: category,
    ...extra
  });

  it('Administrator operasional menulis modul operasional; pengaturan hanya Super Administrator', () => {
    const admin = { role: 'administrator', is_super_admin: false };
    expect(canWriteModule(admin, 'data')).toBe(true);
    expect(canWriteModule(admin, 'sias')).toBe(true);
    expect(canWriteModule(admin, 'settings')).toBe(false);
    expect(canWriteModule({ role: 'administrator', is_super_admin: true }, 'settings')).toBe(true);
  });

  it('kepala sekolah hanya membaca (persetujuan SIAS lewat RPC terpisah)', () => {
    for (const module of ['data', 'sias', 'administrasi', 'academic', 'presensi', 'kegiatan'] as const) {
      expect(canWriteModule(staff('kepala_sekolah'), module)).toBe(false);
    }
  });

  it('kepala TU menulis data induk, SIAS, dan administrasi', () => {
    expect(canWriteModule(staff('kepala_tu'), 'data')).toBe(true);
    expect(canWriteModule(staff('kepala_tu'), 'sias')).toBe(true);
    expect(canWriteModule(staff('kepala_tu'), 'administrasi')).toBe(true);
    expect(canWriteModule(staff('kepala_tu'), 'academic')).toBe(false);
  });

  it('operator menulis data induk + administrasi, bukan SIAS', () => {
    expect(canWriteModule(staff('operator'), 'data')).toBe(true);
    expect(canWriteModule(staff('operator'), 'administrasi')).toBe(true);
    expect(canWriteModule(staff('operator'), 'sias')).toBe(false);
    expect(canWriteModule(staff('operator'), 'settings')).toBe(false);
  });

  it('guru terbatas presensi + studio', () => {
    expect(canWriteModule(staff('guru'), 'presensi')).toBe(true);
    expect(canWriteModule(staff('guru'), 'studio')).toBe(true);
    for (const module of ['data', 'sias', 'administrasi', 'settings'] as const) {
      expect(canWriteModule(staff('guru'), module)).toBe(false);
    }
  });

  it('aktif sebagai Operator: menu & tulis operator, bukan Kepala Sekolah/Admin', () => {
    const operator = staff('operator', { extra_duties: ['admin', 'kepala_sekolah'] });
    expect(canAccessAdminPath(operator, '/admin/settings')).toBe(false);
    expect(canAccessAdminPath(operator, '/admin/data')).toBe(true);
    expect(canAccessAdminPath(operator, '/admin/administrasi')).toBe(true);
    expect(canAccessAdminPath(operator, '/admin/sias')).toBe(false);
    expect(canWriteModule(operator, 'data')).toBe(true);
    expect(canWriteModule(operator, 'sias')).toBe(false);
    expect(canWriteModule(operator, 'settings')).toBe(false);
  });

  it('aktif sebagai Admin: hak admin penuh tanpa pengaturan', () => {
    const admin = staff('admin');
    expect(canAccessAdminPath(admin, '/admin/sias')).toBe(true);
    expect(canWriteModule(admin, 'sias')).toBe(true);
    expect(canWriteModule(admin, 'data')).toBe(true);
    expect(canWriteModule(admin, 'settings')).toBe(false);
  });
});

describe('penanda baca-saja per modul', () => {
  it('modul terpanjang yang cocok menentukan halaman', () => {
    expect(adminModuleForPath('/admin')).toBe('dashboard');
    expect(adminModuleForPath('/admin/presensi/rekap')).toBe('presensi');
    expect(adminModuleForPath('/admin/studio/kartu')).toBe('studio');
    expect(adminModuleForPath('/admin/settings')).toBe('settings');
    expect(adminModuleForPath('/admin/sias/dokumen')).toBe('sias');
    expect(adminModuleForPath('/admin/kalender')).toBe('kalender');
    expect(adminModuleForPath('/halaman-lain')).toBe(null);
  });
});
