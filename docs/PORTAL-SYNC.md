# Sinkron SiKANDA → Website Portal (tahap 1)

Searah dan idempoten: **SiKANDA sumber kebenaran**, website portal hanya cermin
baca-saja. SiKANDA yang MENDORONG data; website tidak menarik dan tidak memegang
kunci SiKANDA.

## Konfigurasi
| Sisi | Variabel | Keterangan |
|---|---|---|
| Edge Function SiKANDA (`portal-sync`) | `PORTAL_SYNC_URL` | Endpoint website, mis. `https://smp45-3kdp.web.id/api/portal/sync-siswa` (wajib https) |
| Edge Function SiKANDA | `SYNC_SECRET` | Rahasia bersama, terpisah dari SSO |
| Website | `SYNC_SECRET` | Nilai sama, disimpan server-side; kunci service website tetap di website |

Sumber rahasia disimpan lewat kartu rahasia OpenChamber / environment Supabase, tidak di repo.
Jadwal harian disusun dengan `pg_cron` memanggil fungsi ini (butuh kredensial donan saat deploy);
tombol manual tersedia untuk admin di halaman Data Siswa.

## Permintaan
`POST <PORTAL_SYNC_URL>`
```
Content-Type: application/json
x-sync-secret: <SYNC_SECRET>
```
Body: payload di bawah.

## Payload (versi 1)
```json
{
  "version": 1,
  "source": "SiKANDA-45-3",
  "generatedAt": "2026-12-23T00:00:00.000Z",
  "students": [
    {
      "sourceId": "uuid-siswa",
      "nisn": "0012345678",
      "nis": "2019001",
      "fullName": "Ahmad Fauzi",
      "className": "9A",
      "status": "aktif | alumni | nonaktif",
      "graduationYear": "2026 atau null",
      "mutations": [{ "kind": "lulus", "effectiveDate": "2026-06-30", "note": "" }],
      "achievements": [{ "title": "Juara 1", "level": "kabupaten", "issuer": "Dinas", "achievedOn": "2025-05-01" }],
      "updatedAt": "2026-06-30T00:00:00Z"
    }
  ]
}
```

## Privasi (wajib dijaga sisi website)
TIDAK disinkronkan: NIK, No. KK, akta, alamat lengkap, telepon, email portal,
data orang tua/wali, kesehatan, nilai, kehadiran, dokumen, dan berkas unggahan.

## Aturan website
1. Verifikasi `x-sync-secret` (perbandingan waktu-konstan) sebelum memproses.
2. Upsert per `sourceId` (atau NISN) dengan `updatedAt`: versi terakhir menang.
3. Idempoten: mengirim payload yang sama berulang kali menghasilkan data sama.
4. Simpan hanya kolom yang ada di payload; jangan menambah data lain dari SiKANDA.
5. Balas `2xx` bila diterima; SiKANDA menampilkan galat HTTP dengan jelas bila ditolak.

## Usulan perubahan dari siswa
Website baca-saja. Siswa mengirim "usulan perubahan" lewat formulir website →
antrean → disetujui/ditolak admin di SiKANDA → hasilnya ikut tersinkron pada
sinkron berikutnya. Tidak ada sunting dua arah langsung.
