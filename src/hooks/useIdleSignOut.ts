import { useEffect, useRef } from 'react';
import { IDLE_CHECK_INTERVAL_MS, IDLE_TIMEOUT_MS, isIdleExpired } from '../lib/idleTimeout';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'visibilitychange'] as const;

/**
 * Memanggil `onIdle` setelah tidak ada aktivitas pengguna selama `limitMs`.
 * Aktif hanya bila `enabled` (mis. sudah ada profil yang masuk).
 */
export function useIdleSignOut(onIdle: () => void, enabled: boolean, limitMs = IDLE_TIMEOUT_MS): void {
  const callbackRef = useRef(onIdle);
  callbackRef.current = onIdle;

  useEffect(() => {
    if (!enabled) return;
    let lastActivity = Date.now();
    const touch = () => {
      lastActivity = Date.now();
    };
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, touch, { passive: true });
    }
    const timer = window.setInterval(() => {
      if (isIdleExpired(lastActivity, Date.now(), limitMs)) {
        lastActivity = Date.now();
        callbackRef.current();
      }
    }, IDLE_CHECK_INTERVAL_MS);
    return () => {
      for (const event of ACTIVITY_EVENTS) {
        window.removeEventListener(event, touch);
      }
      window.clearInterval(timer);
    };
  }, [enabled, limitMs]);
}
