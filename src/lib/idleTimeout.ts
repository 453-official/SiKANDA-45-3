/**
 * Kedaluwarsa sesi karena menganggur. Sesi Supabase sendiri punya masa token;
 * batas ini menutup layar yang ditinggal terbuka dengan mengeluarkan akun
 * setelah tidak ada aktivitas.
 */

/** Batas bawaan: 60 menit tanpa aktivitas. */
export const IDLE_TIMEOUT_MS = 60 * 60 * 1000;

/** Pemeriksaan interval (agar tidak memeriksa tiap detik). */
export const IDLE_CHECK_INTERVAL_MS = 60 * 1000;

/** Apakah waktu aktivitas terakhir sudah melewati batas menganggur. */
export function isIdleExpired(lastActivityAt: number, now = Date.now(), limitMs = IDLE_TIMEOUT_MS): boolean {
  if (!Number.isFinite(lastActivityAt) || limitMs <= 0) return false;
  return now - lastActivityAt >= limitMs;
}

/** Sisa waktu (ms) sebelum kedaluwarsa; 0 bila sudah lewat. */
export function idleRemaining(lastActivityAt: number, now = Date.now(), limitMs = IDLE_TIMEOUT_MS): number {
  if (!Number.isFinite(lastActivityAt) || limitMs <= 0) return limitMs;
  return Math.max(0, limitMs - (now - lastActivityAt));
}
