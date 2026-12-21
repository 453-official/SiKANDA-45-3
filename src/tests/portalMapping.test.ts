import { describe, expect, it } from 'vitest';
import {
  isStudentPortalIdentity,
  resolveAppRole,
  resolveExtraDuties,
  resolveStaffCategory
} from '../../supabase/functions/portal-session/portalMapping.ts';

describe('pemetaan identitas portal SSO', () => {
  it('kategori utama mengikuti klaim primary portal', () => {
    expect(
      resolveStaffCategory({ portalRole: 'guru', primary: 'WAKA_KURIKULUM', categories: ['GURU', 'KEPALA_TU'] })
    ).toBe('waka_kurikulum');
    expect(resolveStaffCategory({ primary: 'KEPALA_SEKOLAH', categories: [] })).toBe('kepala_sekolah');
  });

  it('tanpa primary yang dikenal jatuh ke urutan kategori seperti sebelumnya', () => {
    expect(resolveStaffCategory({ categories: ['GURU', 'KEPALA_TU'] })).toBe('guru');
    expect(resolveStaffCategory({ primary: 'KATEGORI_TAK_DIKENAL', categories: ['KEPALA_TU'] })).toBe('kepala_tu');
    expect(resolveStaffCategory({ categories: [] })).toBe('guru');
  });

  it('peran wali kelas/kepala sekolah dipakai bila kategori masih guru', () => {
    expect(resolveStaffCategory({ portalRole: 'wali_kelas', categories: [] })).toBe('wali_kelas');
    expect(resolveStaffCategory({ portalRole: 'kepala_sekolah', categories: ['GURU'] })).toBe('kepala_sekolah');
    // primary yang jelas menang atas peran portal.
    expect(resolveStaffCategory({ portalRole: 'wali_kelas', primary: 'GURU' })).toBe('guru');
  });

  it('peran portal admin_pengelola/administrator menjadi administrator bila tidak ada kategori aktif', () => {
    expect(resolveAppRole({ portalRole: 'administrator' })).toBe('administrator');
    expect(resolveAppRole({ portalRole: 'admin_pengelola' })).toBe('administrator');
  });

  it('kemampuan mengikuti kategori aktif (primary), bukan kategori lain di daftar', () => {
    const many = ['GURU', 'OPERATOR', 'ADMIN_PENGELOLA', 'KEPALA_SEKOLAH'];
    // Aktif sebagai Operator: bukan administrator walau daftar memuat ADMIN.
    expect(resolveAppRole({ primary: 'OPERATOR', portalRole: 'admin_pengelola', categories: many })).toBe('teacher');
    // Aktif sebagai Admin: baru berlaku hak Admin.
    expect(resolveAppRole({ primary: 'ADMIN_PENGELOLA', portalRole: 'guru', categories: many })).toBe('administrator');
    // Aktif sebagai Guru: terbatas.
    expect(resolveAppRole({ primary: 'GURU', portalRole: 'admin_pengelola', categories: many })).toBe('teacher');
  });

  it('tanpa peran/kategori admin tetap guru biasa', () => {
    expect(resolveAppRole({ portalRole: 'guru', categories: ['GURU'] })).toBe('teacher');
    expect(resolveAppRole({})).toBe('teacher');
  });

  it('11 kategori non-admin tetap role teacher, bukan administrator', () => {
    const nonAdminCategories = [
      'GURU',
      'WALI_KELAS',
      'WAKA_KURIKULUM',
      'WAKA_KESISWAAN',
      'WAKASEK',
      'KEPALA_SEKOLAH',
      'KEPALA_LAB_KOMPUTER',
      'KEPALA_PERPUSTAKAAN',
      'KEPALA_TU',
      'OPERATOR',
      'TENAGA_KEPENDIDIKAN'
    ];
    expect(nonAdminCategories).toHaveLength(11);
    expect(
      resolveAppRole({ portalRole: 'guru', primary: 'KEPALA_SEKOLAH', categories: nonAdminCategories })
    ).toBe('teacher');
    expect(resolveAppRole({ portalRole: 'wali_kelas', categories: nonAdminCategories })).toBe('teacher');
  });

  it('siswa/alumni dikenali dan ditolak sebagai pengguna SiKANDA', () => {
    expect(isStudentPortalIdentity({ portalRole: 'siswa' })).toBe(true);
    expect(isStudentPortalIdentity({ portalRole: 'alumni' })).toBe(true);
    expect(isStudentPortalIdentity({ primary: 'SISWA', categories: ['SISWA'] })).toBe(true);
    expect(isStudentPortalIdentity({ portalRole: 'siswa', primary: 'ALUMNI' })).toBe(true);
    // Staf yang kebetulan tercatat alumni tetap diizinkan.
    expect(isStudentPortalIdentity({ portalRole: 'guru', primary: 'GURU', categories: ['GURU', 'ALUMNI'] })).toBe(false);
    expect(isStudentPortalIdentity({ portalRole: 'administrator', categories: ['ADMIN_PENGELOLA'] })).toBe(false);
    expect(isStudentPortalIdentity({})).toBe(false);
  });

  it('tugas tambahan = kategori terpetakan selain kategori utama, tanpa duplikat', () => {
    expect(
      resolveExtraDuties(
        { categories: ['GURU', 'WAKA_KURIKULUM', 'GURU', 'ADMIN_PENGELOLA', 'TAK_DIKENAL'] },
        'waka_kurikulum'
      )
    ).toEqual(['guru', 'admin']);
    expect(resolveExtraDuties({ categories: ['GURU'] }, 'guru')).toEqual([]);
  });
});
