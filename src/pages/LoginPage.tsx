import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  LogIn,
  Mail,
  QrCode,
  ShieldCheck,
  WifiOff
} from 'lucide-react';
import { Button, ErrorBanner, Field, TextInput } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { ThemeToggle } from '../components/ThemeToggle';
import { useSchoolSettings } from '../hooks/useSchoolSettings';
import { useOnline } from '../hooks/useOnline';
import { SIKANDA_LOGO_URL } from '../lib/school';
import { emailError } from '../lib/validation';
import { homeFor } from '../lib/access';
import { isSsoCallback, mulaiSsoPortal, PORTAL_SSO, selesaikanSsoCallback, tukarSesiPortal } from '../lib/portalSso';

const features = [
  {
    icon: QrCode,
    title: 'Presensi sekali pindai',
    description: 'Kamera HP membaca QR siswa dengan cepat dan akurat.'
  },
  {
    icon: ClipboardCheck,
    title: 'Rekap otomatis',
    description: 'Kehadiran tersusun rapi dan siap dilihat kapan saja.'
  },
  {
    icon: WifiOff,
    title: 'Tetap jalan saat offline',
    description: 'Data tersimpan lokal dan sinkron saat koneksi kembali.'
  }
];

/** Penanda sekali per tab agar auto-SSO tidak berputar setelah keluar/membatalkan. */
const AUTO_SSO_KEY = 'sikanda.sso.auto-started';

function readAutoSso(): string | null {
  try {
    return sessionStorage.getItem(AUTO_SSO_KEY);
  } catch {
    return null;
  }
}

function markAutoSso(): void {
  try {
    sessionStorage.setItem(AUTO_SSO_KEY, '1');
  } catch {
    // Mode privat: biarkan tanpa penanda.
  }
}

export function LoginPage() {
  const { profile, loading, signIn } = useAuth();
  const { schoolName } = useSchoolSettings();
  const online = useOnline();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const [ssoBusy, setSsoBusy] = useState(false);
  const [ssoError, setSsoError] = useState<string | null>(null);
  const [ssoInfo, setSsoInfo] = useState<string | null>(null);
  const startedRef = useRef(false);

  // Satu layar login: SSO portal dipakai saat online; formulir lokal hanya
  // sebagai cadangan saat offline atau SSO dimatikan.
  const ssoMode = online && PORTAL_SSO.enabled;

  const startSso = useCallback(async (info?: string) => {
    setSsoBusy(true);
    setSsoError(null);
    setSsoInfo(info ?? 'Menghubungkan ke Portal SMP 45 3…');
    try {
      await mulaiSsoPortal();
    } catch (caught) {
      setSsoError(caught instanceof Error ? caught.message : 'Gagal membuka Portal SSO.');
      setSsoBusy(false);
    }
  }, []);

  const runCallback = useCallback(async () => {
    setSsoBusy(true);
    setSsoError(null);
    setSsoInfo('Memverifikasi identitas dari Portal…');
    try {
      const portal = await selesaikanSsoCallback();
      if (!portal) {
        setSsoError('Data SSO tidak ditemukan pada alamat ini. Silakan coba lagi.');
        setSsoBusy(false);
        return;
      }
      setSsoInfo('Identitas terverifikasi. Membuka sesi aplikasi…');
      const opened = await tukarSesiPortal();
      if (!opened) {
        setSsoError('Gagal membuka sesi aplikasi dari Portal. Periksa koneksi lalu coba lagi.');
        setSsoBusy(false);
        return;
      }
      setSsoInfo('Sesi aplikasi terbuka. Mengalihkan ke beranda…');
    } catch (caught) {
      setSsoError(caught instanceof Error ? caught.message : 'Gagal memproses SSO portal.');
      setSsoBusy(false);
    }
  }, []);

  useEffect(() => {
    if (loading || profile || !ssoMode || startedRef.current) return;
    if (isSsoCallback()) {
      startedRef.current = true;
      void runCallback();
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('sso') === 'quick') {
      const clean = new URL(window.location.href);
      clean.searchParams.delete('sso');
      window.history.replaceState({}, '', clean.toString());
      startedRef.current = true;
      void startSso('Membuka sesi aplikasi dari Portal…');
      return;
    }
    if (readAutoSso() === '1') return;
    markAutoSso();
    startedRef.current = true;
    void startSso();
  }, [loading, profile, ssoMode, runCallback, startSso]);

  if (!loading && profile) {
    return <Navigate to={homeFor(profile)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const invalid = emailError(email);
    setValidation(invalid);
    if (invalid) return;

    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      navigate('/', { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Login gagal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-slate-50">
      <ThemeToggle className="absolute right-4 top-4 z-20 rounded-xl bg-white/85 p-2 text-brand-800 shadow-lg ring-1 ring-brand-950/10 backdrop-blur transition hover:bg-white lg:right-6 lg:top-6" />
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-56 bg-gradient-to-br from-brand-950 via-brand-800 to-brand-600 lg:hidden"
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-blueprint lg:hidden" />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 top-24 h-72 w-72 animate-float rounded-full bg-brand-200/40 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 animate-float rounded-full bg-cyan-soft/30 blur-3xl [animation-delay:1.4s]"
      />

      <div className="relative mx-auto grid min-h-screen w-full max-w-[1440px] lg:grid-cols-[1.08fr_1fr]">
        <section className="relative hidden overflow-hidden bg-gradient-to-br from-brand-950 via-brand-800 to-brand-600 p-10 lg:flex xl:p-14">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute inset-0 bg-blueprint" />
            <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full border border-white/10" />
            <div className="absolute -right-8 top-24 h-48 w-48 rounded-full border border-white/10" />
            <div className="absolute -bottom-32 -left-24 h-96 w-96 rounded-full border border-white/10" />
            <div className="absolute right-10 top-1/2 h-40 w-40 animate-float rounded-full bg-cyan-soft/20 blur-3xl" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.16),transparent_45%)]" />
          </div>

          <div className="login-enter relative z-10 flex w-full flex-col justify-between">
            <div>
              <div className="flex items-center gap-3.5">
                <img
                  src={SIKANDA_LOGO_URL}
                  alt="SiKANDA 45-3"
                  className="h-14 w-auto max-w-[240px] rounded-xl bg-white object-contain p-1.5 shadow-lg ring-1 ring-white/25"
                />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-brand-200/90">
                    SiKANDA 45-3
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-white">{schoolName}</p>
                </div>
              </div>

              <div className="mt-14 max-w-xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-50">
                  <QrCode className="h-3.5 w-3.5" aria-hidden /> Kehadiran tanpa antre
                </span>
                <h1 className="mt-6 text-4xl font-bold leading-[1.15] tracking-tight text-white xl:text-5xl">
                  Catat kehadiran <span className="text-shine">lebih cepat</span>, data lebih rapi.
                </h1>
                <p className="mt-5 max-w-md text-[15px] leading-relaxed text-brand-100/80">
                  Satu aplikasi untuk presensi harian, pemindaian kartu siswa, dan rekap kehadiran sekolah.
                </p>
              </div>

              <ul className="mt-10 space-y-4">
                {features.map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <li key={feature.title} className="group flex items-start gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-cyan-soft backdrop-blur transition duration-300 group-hover:bg-cyan-soft/25 group-hover:text-white">
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-white">{feature.title}</p>
                        <p className="mt-0.5 text-sm leading-relaxed text-brand-100/70">
                          {feature.description}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mt-10 flex items-center gap-2 text-xs text-brand-100/60">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
              <span>Data presensi tersimpan aman dan hanya dapat diakses akun sekolah.</span>
            </div>
          </div>
        </section>

        <section className="flex min-h-screen flex-col justify-center px-5 pb-10 pt-8 sm:px-8 lg:px-10 lg:py-12 xl:px-16">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-7 flex items-center gap-3 lg:hidden">
              <img
                src={SIKANDA_LOGO_URL}
                alt="SiKANDA 45-3"
                className="h-12 w-auto max-w-[220px] rounded-lg bg-white object-contain p-1 shadow-lg ring-1 ring-white/25"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-100/90">
                  SiKANDA 45-3
                </p>
                <p className="truncate text-sm font-bold text-white">{schoolName}</p>
              </div>
            </div>

            <div className="login-enter-late relative overflow-hidden rounded-[28px] border border-white/70 bg-white/95 p-6 shadow-[0_24px_70px_-24px_rgba(30,79,214,0.45)] backdrop-blur sm:p-8">
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-brand-600 via-cyan-soft to-gold"
              />
              <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Portal Sekolah
              </span>
              <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
                Selamat datang kembali
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                Masuk untuk mencatat kehadiran dan mengelola data sekolah.
              </p>

              <div className="mt-6">
                {ssoMode ? (
                  <div className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-sm text-brand-900">
                    <ErrorBanner message={ssoError} />
                    <p className="font-semibold">Masuk lewat Portal SMP 45 3</p>
                    <p className="mt-0.5 leading-relaxed" aria-live="polite">
                      {ssoInfo ?? 'Anda akan diarahkan ke Portal sekolah untuk verifikasi identitas.'}
                    </p>
                    {ssoBusy ? (
                      <p className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-brand-700">
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> Menghubungkan…
                      </p>
                    ) : (
                      <Button className="mt-3" onClick={() => void startSso()}>
                        Coba lagi
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <ErrorBanner message={error ?? validation} />
                    {!online && (
                      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
                        <p className="font-semibold">Anda sedang offline</p>
                        <p className="mt-0.5 leading-relaxed">
                          SSO Portal membutuhkan koneksi. Masuk dengan email dan kata sandi yang tersimpan di perangkat ini.
                        </p>
                      </div>
                    )}
                    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                      <Field label="Email" error={validation}>
                        <div className="relative">
                          <Mail
                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden
                          />
                          <TextInput
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(event) => {
                              setEmail(event.target.value);
                              setValidation(null);
                            }}
                            placeholder="nama@sekolah.example"
                            className="pl-10"
                          />
                        </div>
                      </Field>

                      <Field label="Kata sandi">
                        <div className="relative">
                          <Lock
                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden
                          />
                          <TextInput
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            minLength={10}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Masukkan kata sandi"
                            className="pl-10 pr-12"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((visible) => !visible)}
                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </Field>

                      <Button
                        type="submit"
                        loading={busy}
                        className="mt-1 min-h-11 w-full shadow-glow"
                      >
                        <LogIn className="h-4 w-4" /> Masuk
                      </Button>
                    </form>
                  </>
                )}
              </div>

              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-500">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                <p>Pendaftaran publik dinonaktifkan. Akun dibuat oleh Operator atau Admin sekolah.</p>
              </div>
            </div>

            <p className="mt-6 text-center text-xs text-slate-400">
              © {new Date().getFullYear()} SiKANDA 45-3 · {schoolName}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
