import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ABOUT_CONTACT_EMAIL,
  ABOUT_DEVELOPER,
  ABOUT_WEBSITE_URL,
  PRIVACY_POLICY_TEXT,
  TERMS_AND_CONDITIONS_TEXT,
  THIRD_PARTY_LIBRARIES,
  copyrightNotice
} from '../lib/aboutApp';

const readPackageJson = (...parts: string[]) =>
  JSON.parse(readFileSync(resolve(process.cwd(), ...parts, 'package.json'), 'utf8'));

describe('teks tentang aplikasi', () => {
  it('kebijakan privasi memuat pengembang, delapan bagian bernomor, dan kontak', () => {
    expect(PRIVACY_POLICY_TEXT).toContain(
      'SiKANDA 45-3 digunakan untuk operasional SMP Empat Lima 3 Kedungpring dan dikembangkan oleh M. Khasan Bisri, S.Kom.'
    );
    for (const judul of [
      '1. Data yang diproses',
      '2. Penggunaan:',
      '3. Penyimpanan dan pengamanan:',
      '4. Berbagi:',
      '5. Data peserta didik:',
      '6. Penyimpanan di perangkat:',
      '7. Hak Anda:',
      '8. Perubahan:'
    ]) {
      expect(PRIVACY_POLICY_TEXT).toContain(judul);
    }
    expect(PRIVACY_POLICY_TEXT).toContain(ABOUT_CONTACT_EMAIL);
    expect(PRIVACY_POLICY_TEXT).not.toContain('Supabase');
  });

  it('syarat dan ketentuan bernomor satu sampai sembilan', () => {
    for (const judul of [
      '1. Peruntukan:',
      '2. Akun:',
      '3. Data:',
      '4. Kepemilikan:',
      '5. Dilarang:',
      '6. Sanksi:',
      '7. Tanpa jaminan:',
      '8. Perubahan:',
      '9. Hukum:'
    ]) {
      expect(TERMS_AND_CONDITIONS_TEXT).toContain(judul);
    }
    expect(TERMS_AND_CONDITIONS_TEXT).toContain('jangan membagikan kata sandi');
  });

  it('identitas pengembang, situs, dan hak cipta', () => {
    expect(ABOUT_DEVELOPER).toBe('M. Khasan Bisri, S.Kom');
    expect(ABOUT_WEBSITE_URL).toBe('https://smp45-3kdp.web.id');
    expect(ABOUT_CONTACT_EMAIL).toBe('smpempatlima3mj.kdp@gmail.com');
    expect(copyrightNotice(2026)).toBe('© 2026 M. Khasan Bisri. Hak cipta dilindungi.');
  });

  it('daftar lisensi tepat sama dengan field license di node_modules', () => {
    const pkg = readPackageJson();
    expect(THIRD_PARTY_LIBRARIES.map((library) => library.name).sort()).toEqual(
      Object.keys(pkg.dependencies ?? {}).sort()
    );
    for (const library of THIRD_PARTY_LIBRARIES) {
      const meta = readPackageJson('node_modules', library.name);
      const license =
        typeof meta.license === 'string'
          ? meta.license
          : (meta.license?.type ?? (meta.licenses ?? []).map((item: { type: string }) => item.type).join(' OR '));
      expect({ name: library.name, version: library.version, license: library.license }).toEqual({
        name: meta.name,
        version: meta.version,
        license
      });
    }
  });
});
