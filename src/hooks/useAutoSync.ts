import { useEffect, useRef, useState } from 'react';
import { countPendingAttendance } from '../lib/offline/db';
import { isSyncRunning, syncPendingAttendance } from '../lib/offline/sync';
import { errorMessage } from '../lib/supabase';
import { useAuth } from './useAuth';
import { useOnline } from './useOnline';

/**
 * Mengirim antrean otomatis saat panel dibuka, saat koneksi kembali, dan saat
 * tab kembali terlihat setelah kegagalan sementara. Tidak ada pengiriman saat
 * offline; status tiap entri tetap terlihat di halaman Sinkronisasi.
 */
export function useAutoSync(): { error: string | null } {
  const online = useOnline();
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const lastRunRef = useRef<string | null>(null);

  useEffect(() => {
    const key = user?.id ?? null;
    if (!key) return;

    let active = true;
    const run = async () => {
      if (!online || isSyncRunning() || lastRunRef.current === key) return;
      lastRunRef.current = key;
      try {
        if ((await countPendingAttendance()) === 0) return;
        await syncPendingAttendance(key);
        if (active) setError(null);
      } catch (caught) {
        if (active) setError(errorMessage(caught));
      }
    };

    void run();
    // Coba lagi berkala selama online; entri yang sedang backoff akan dilewati
    // oleh syncPendingAttendance sampai waktunya tiba.
    const retryTimer = online ? window.setInterval(() => { lastRunRef.current = null; void run(); }, 60_000) : undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        // Tab baru kembali terlihat: izinkan percobaan ulang bila sebelumnya gagal.
        lastRunRef.current = null;
        void run();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      if (retryTimer !== undefined) window.clearInterval(retryTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [online, user?.id]);

  return { error };
}
