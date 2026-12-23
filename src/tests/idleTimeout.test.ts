import { describe, expect, it } from 'vitest';
import { IDLE_TIMEOUT_MS, idleRemaining, isIdleExpired } from '../lib/idleTimeout';

describe('kedaluwarsa sesi menganggur', () => {
  it('belum kedaluwarsa sebelum batas, kedaluwarsa tepat pada batas', () => {
    const start = 1_000_000;
    expect(isIdleExpired(start, start + IDLE_TIMEOUT_MS - 1)).toBe(false);
    expect(isIdleExpired(start, start + IDLE_TIMEOUT_MS)).toBe(true);
    expect(isIdleExpired(start, start + IDLE_TIMEOUT_MS + 5_000)).toBe(true);
  });

  it('menghitung sisa waktu sampai kedaluwarsa', () => {
    const start = 1_000_000;
    expect(idleRemaining(start, start + 10_000)).toBe(IDLE_TIMEOUT_MS - 10_000);
    expect(idleRemaining(start, start + IDLE_TIMEOUT_MS + 1)).toBe(0);
  });

  it('input tidak valid tidak mengeluarkan pengguna', () => {
    expect(isIdleExpired(Number.NaN)).toBe(false);
    expect(isIdleExpired(0, 1_000, 0)).toBe(false);
  });
});
