/**
 * Teks dan data "Tentang Aplikasi" (Pengaturan).
 * Ubah teks di sini saja; halaman Pengaturan hanya menampilkannya.
 */

export const ABOUT_CONTACT_EMAIL = 'smpempatlima3mj.kdp@gmail.com';
export const ABOUT_DEVELOPER = 'M. Khasan Bisri, S.Kom';
export const ABOUT_WEBSITE_URL = 'https://smp45-3kdp.web.id';

/** Kalimat hak cipta dengan tahun berjalan. */
export function copyrightNotice(year = new Date().getFullYear()): string {
  return `© ${year} M. Khasan Bisri. Hak cipta dilindungi.`;
}

export const PRIVACY_POLICY_TEXT = `SiKANDA 45-3 digunakan untuk operasional SMP Empat Lima 3 Kedungpring dan dikembangkan oleh M. Khasan Bisri, S.Kom.
1. Data yang diproses
- Identitas akun: nama, email, peran/jabatan, kategori staf.
- Kehadiran: hasil pemindaian kartu QR, waktu, dan perangkat yang dipakai.
- Administrasi sekolah: dokumen SIAS/SIPROKS, sertifikat, piagam, dan templatnya.
- Berkas yang diunggah: foto siswa/guru, logo, dan lampiran kegiatan.
2. Penggunaan: absensi, administrasi, pelaporan internal sekolah, dan penerbitan dokumen resmi.
3. Penyimpanan dan pengamanan: data disimpan pada layanan basis data sekolah (Supabase) dengan akses berbasis peran (Row Level Security), koneksi terenkripsi HTTPS, dan hanya dapat diakses petugas berwenang. Data disimpan selama diperlukan untuk kepentingan sekolah atau sampai diminta dihapus.
4. Berbagi: data tidak dijual atau diberikan ke pihak ketiga untuk pemasaran. Portal SSO sekolah hanya memverifikasi identitas saat masuk. Layanan teknis (basis data, penyimpanan berkas) memproses data atas nama sekolah.
5. Data peserta didik: diproses atas kewenangan sekolah untuk kepentingan pendidikan dan tidak ditampilkan ke publik.
6. Penyimpanan di perangkat: aplikasi menyimpan sesi masuk dan preferensi di perangkat (localStorage). Keluar akun atau bersihkan data aplikasi untuk menghapusnya.
7. Hak Anda: minta koreksi atau penghapusan data melalui kontak sekolah.
8. Perubahan: kebijakan dapat diperbarui; versi terbaru selalu tersedia di halaman ini.
Kontak: smpempatlima3mj.kdp@gmail.com`;

export const TERMS_AND_CONDITIONS_TEXT = `Dengan menggunakan aplikasi ini, Anda menyetujui ketentuan berikut.
1. Peruntukan: aplikasi ini untuk keperluan internal SMP Empat Lima 3 Kedungpring.
2. Akun: gunakan akun milik sendiri; jangan membagikan kata sandi; laporkan penyalahgunaan ke sekolah.
3. Data: masukkan data yang benar; data sekolah dan peserta didik hanya digunakan untuk kepentingan sekolah.
4. Kepemilikan: perangkat lunak dikembangkan oleh M. Khasan Bisri, S.Kom; data sekolah dan peserta didik tetap milik sekolah.
5. Dilarang: mengakses data tanpa kewenangan, mengubah/menghapus catatan resmi tanpa dasar, atau menyalahgunakan akses.
6. Sanksi: penyalahgunaan dapat menyebabkan akses dicabut.
7. Tanpa jaminan: aplikasi disediakan sebagaimana adanya; upaya terbaik dilakukan untuk keandalan, tetapi tidak dijamin bebas kesalahan.
8. Perubahan: ketentuan dan aplikasi dapat diperbarui sewaktu-waktu.
9. Hukum: tunduk pada hukum yang berlaku di Indonesia.`;

/** Satu pustaka pihak ketiga yang dipakai aplikasi. */
export interface ThirdPartyLibrary {
  name: string;
  version: string;
  license: string;
}

/**
 * Pustaka runtime beserta lisensinya. Nilai diambil dari field license pada
 * node_modules/<nama>/package.json; tes aboutApp memeriksa kesesuaiannya.
 */
export const THIRD_PARTY_LIBRARIES: ThirdPartyLibrary[] = [
  { name: '@supabase/supabase-js', version: '2.119.2', license: 'MIT' },
  { name: '@zxing/browser', version: '0.2.1', license: 'MIT' },
  { name: 'html-to-image', version: '1.11.13', license: 'MIT' },
  { name: 'idb', version: '8.0.4', license: 'ISC' },
  { name: 'jsbarcode', version: '3.12.3', license: 'MIT' },
  { name: 'jspdf', version: '4.2.1', license: 'MIT' },
  { name: 'jszip', version: '3.10.2', license: '(MIT OR GPL-3.0-or-later)' },
  { name: 'lucide-react', version: '1.83.0', license: 'ISC' },
  { name: 'polygon-clipping', version: '0.15.7', license: 'MIT' },
  { name: 'qrcode', version: '1.5.4', license: 'MIT' },
  { name: 'qrcode.react', version: '4.2.0', license: 'ISC' },
  { name: 'react', version: '19.3.1', license: 'MIT' },
  { name: 'react-dom', version: '19.3.1', license: 'MIT' },
  { name: 'react-router-dom', version: '7.18.7', license: 'MIT' },
  { name: 'xlsx', version: '0.18.5', license: 'Apache-2.0' }
];

export const THIRD_PARTY_LICENSES_NOTE =
  'Lisensi masing-masing pustaka milik proyeknya; kode SiKANDA tetap milik pengembangnya.';
