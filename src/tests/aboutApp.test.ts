import { describe, expect, it } from 'vitest';
import { ABOUT_CONTACT_EMAIL, PRIVACY_POLICY_TEXT, TERMS_AND_CONDITIONS_TEXT } from '../lib/aboutApp';

describe('teks tentang aplikasi', () => {
  it('kebijakan privasi memuat pokok data, penggunaan, penyimpanan, berbagi, hak, dan kontak', () => {
    expect(PRIVACY_POLICY_TEXT).toContain('SiKANDA 45-3 memproses data seperlunya untuk operasional SMP Empat Lima 3 Kedungpring.');
    for (const bagian of ['Data yang diproses', 'Penggunaan', 'Penyimpanan', 'Berbagi', 'Hak Anda', 'Kontak']) {
      expect(PRIVACY_POLICY_TEXT).toContain(`${bagian}:`);
    }
    expect(PRIVACY_POLICY_TEXT).toContain(ABOUT_CONTACT_EMAIL);
  });

  it('syarat dan ketentuan bernomor satu sampai lima', () => {
    for (let i = 1; i <= 5; i += 1) {
      expect(TERMS_AND_CONDITIONS_TEXT).toContain(`${i}. `);
    }
    expect(TERMS_AND_CONDITIONS_TEXT).toContain('jangan membagikan kata sandi');
  });

  it('kontak memakai email sekolah yang resmi', () => {
    expect(ABOUT_CONTACT_EMAIL).toBe('smpempatlima3mj.kdp@gmail.com');
  });
});
