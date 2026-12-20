import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

declare global {
  interface Window {
    __sikandaInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const DISMISS_KEY = 'sikanda-apk-offer-dismissed-v1';
const FALLBACK_APK = 'https://453-official.github.io/SiKANDA-45-3/apk/SiKANDA-45-3-v1.4.apk';

export function ApkInstallBanner() {
  const [visible, setVisible] = useState(false);
  const [apkUrl, setApkUrl] = useState(FALLBACK_APK);
  const [versionName, setVersionName] = useState('');
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    try {
      const nav = window.navigator;
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (nav as Navigator & { standalone?: boolean }).standalone === true;
      const isAndroid = /Android/i.test(nav.userAgent || '');
      if (standalone || !isAndroid) return;
      if (localStorage.getItem(DISMISS_KEY) === '1') return;

      const onAvailable = () => setDeferred(window.__sikandaInstallPrompt ?? null);
      onAvailable();
      window.addEventListener('sikanda-install-available', onAvailable);
      const timer = setTimeout(() => setVisible(true), 2500);

      // no-store + penanda waktu: jangan pernah memakai version.json lama dari cache,
      // karena tautan APK versi sebelumnya bisa sudah tidak tersedia.
      fetch(`${import.meta.env.BASE_URL}apk/version.json?t=${Date.now()}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.apkUrl) setApkUrl(j.apkUrl);
          if (j?.versionName) setVersionName(String(j.versionName));
        })
        .catch(() => undefined);

      return () => {
        clearTimeout(timer);
        window.removeEventListener('sikanda-install-available', onAvailable);
      };
    } catch {
      return undefined;
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* abaikan */
    }
  };

  const install = async () => {
    const promptEvent = deferred ?? window.__sikandaInstallPrompt ?? null;
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') dismiss();
    } catch {
      /* abaikan */
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Pasang aplikasi SiKANDA 45-3"
      className="fixed inset-x-3 bottom-20 z-[70] mx-auto flex max-w-md gap-3 rounded-2xl border border-white/15 bg-[#0a1533] p-4 text-white shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:mx-0 sm:w-[22rem]"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#1e4fd6]" aria-hidden>
        <Smartphone className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold leading-snug">Pasang aplikasi SiKANDA 45-3</p>
        <p className="mt-0.5 text-xs leading-relaxed text-white/75">
          Buka lebih cepat dari layar utama, tanpa membuka browser.
          {versionName ? ` APK v${versionName}.` : ''}
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <a
            href={apkUrl}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#f59e42] px-3 py-1.5 text-xs font-bold text-[#0a1533] transition hover:bg-[#fbb254]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden /> Unduh APK
          </a>
          {deferred && (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/12 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/20"
            >
              Pasang aplikasi
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Tutup tawaran aplikasi"
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
