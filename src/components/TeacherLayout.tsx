import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  ClipboardCheck,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  History,
  ExternalLink,
  Home,
  Info,
  LogOut,
  Menu,
  PanelLeft,
  QrCode,
  RefreshCw,
  RotateCcw,
  UserRound,
  X
} from 'lucide-react';
import { useAutoSync } from '../hooks/useAutoSync';
import { countPendingAttendance } from '../lib/offline/db';
import { useAuth } from '../hooks/useAuth';
import { useSchoolSettings } from '../hooks/useSchoolSettings';
import { SIKANDA_LOGO_URL } from '../lib/school';
import { errorMessage } from '../lib/supabase';
import { useDisplaySettings, useEffectiveMode, useRedetectOnRoute } from '../lib/displayMode';
import { readText, writeText, STORAGE_KEYS } from '../lib/storage';
import { PORTAL_SSO } from '../lib/portalSso';
import { ThemeToggle } from './ThemeToggle';
import { useIdleSignOut } from '../hooks/useIdleSignOut';
import { AboutAppDialog } from './AboutAppCard';

const nav = [
  { to: '/teacher', label: 'Beranda', icon: Home, end: true },
  { to: '/teacher/scanner', label: 'Scanner QR', icon: QrCode },
  { to: '/teacher/presensi-kelas', label: 'Absen Kelas Manual', icon: ClipboardCheck },
  { to: '/teacher/history', label: 'Riwayat', icon: History },
  { to: '/teacher/jadwal', label: 'Jadwal Saya', icon: CalendarDays },
  { to: '/teacher/sync', label: 'Sinkronisasi', icon: RefreshCw },
  { to: '/teacher/profile', label: 'Profil', icon: UserRound }
];

export function TeacherLayout() {
  const { profile, signOut } = useAuth();
  const { schoolName } = useSchoolSettings();
  const { error: syncError } = useAutoSync();
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const count = await countPendingAttendance();
        if (alive) setPendingCount(count);
      } catch {
        if (alive) setPendingCount(0);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, []);
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readText(STORAGE_KEYS.sidebarCollapsedGuru) === '1');
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const effectiveMode = useEffectiveMode();
  const isMobileMode = effectiveMode === 'mobile';
  const isDesktopMode = effectiveMode === 'desktop';
  const [displaySettings, updateDisplay] = useDisplaySettings();
  const forcedDisplay = displaySettings.device !== 'auto' || displaySettings.orientation !== 'auto';
  useRedetectOnRoute(location.pathname, displaySettings.device);

  // Keluar otomatis setelah 60 menit tanpa aktivitas.
  useIdleSignOut(() => {
    void signOut().finally(() => navigate('/login', { replace: true }));
  }, Boolean(profile));

  // Pindah halaman selalu mulai dari atas agar konten tidak tampak bertumpuk dengan header lengket.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [location.pathname]);

  const current =
    nav.find((item) => item.end === true && location.pathname === item.to) ??
    nav.find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)) ??
    nav[0];

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      writeText(STORAGE_KEYS.sidebarCollapsedGuru, next ? '1' : '0');
      return next;
    });
  };

  const handleLogout = async () => {
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const initials = (profile?.full_name ?? 'G')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

  const sidebarLabelClass = isDesktopMode && !collapsed ? 'block' : 'hidden';

  const renderLinks = (variant: 'drawer' | 'sidebar') => (
    <nav
      className={variant === 'drawer' ? 'grid grid-cols-3 gap-2' : 'flex flex-col gap-1'}
      aria-label={variant === 'drawer' ? 'Menu lengkap' : 'Navigasi guru'}
    >
      {nav.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={() => setOpen(false)}
          aria-label={label}
          title={label}
          className={({ isActive }) =>
            variant === 'drawer'
              ? `flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3 text-[10px] font-semibold transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-lg shadow-brand-600/40'
                    : 'bg-white/5 text-brand-100/80 ring-1 ring-white/10 hover:bg-white/10 hover:text-white'
                }`
              : isDesktopMode && !collapsed
                ? `flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-lg shadow-brand-600/40'
                      : 'text-brand-100/70 hover:bg-white/10 hover:text-white'
                  }`
                : `flex w-full flex-col items-center justify-center gap-1 rounded-2xl px-1 py-3 text-[11px] font-semibold transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-lg shadow-brand-600/40'
                      : 'text-brand-100/70 hover:bg-white/10 hover:text-white'
                  }`
          }
        >
          {({ isActive }) => (
            <>
              <span className="relative shrink-0">
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                {to === '/teacher/sync' && pendingCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-bold text-brand-950">
                    {pendingCount > 99 ? '99+' : pendingCount}
                  </span>
                )}
              </span>
              {variant === 'drawer' ? (
                <span className="text-center leading-tight">{label}</span>
              ) : (
                <span className={isActive ? `${sidebarLabelClass} leading-tight` : sidebarLabelClass}>{label}</span>
              )}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const onTouchStart = (event: React.TouchEvent) => {
    touchRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.x;
    if (!open && isMobileMode && start.x <= 48 && dx > 60) setOpen(true);
    else if (open && dx < -60) setOpen(false);
  };

  return (
    <div className="min-h-screen text-slate-900" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-brand-950/10 bg-white/80 px-3 shadow-sm backdrop-blur-xl sm:gap-3 sm:px-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buka menu"
          className={`rounded-xl p-2 text-slate-600 transition hover:bg-brand-50 hover:text-brand-700 ${isMobileMode ? '' : 'hidden'}`}
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className={`${isMobileMode ? 'flex' : 'hidden'} min-w-0 flex-1 items-center gap-2`}>
          <img
            src={SIKANDA_LOGO_URL}
            alt="SiKANDA 45-3"
            className="h-7 w-auto max-w-[88px] shrink-0 object-contain min-[380px]:max-w-[120px]"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-brand-800" title={current.label}>{current.label}</p>
            <p className="hidden truncate text-[11px] text-slate-500 min-[360px]:block" title={schoolName}>{schoolName}</p>
          </div>
        </div>
        <div className={`${isMobileMode ? 'hidden' : 'block'} min-w-0 flex-1`}>
          <p className="truncate text-sm font-bold text-brand-800">{current.label}</p>
          <p className={`${isDesktopMode ? 'flex' : 'hidden'} items-center gap-1 text-xs text-slate-500`}>
            <NavLink to="/teacher" className="hover:text-brand-700">
              Beranda
            </NavLink>
            <ChevronRight className="h-3 w-3" aria-hidden />
            <span>{current.label}</span>
          </p>
        </div>
        {forcedDisplay && (
          <button
            type="button"
            onClick={() => updateDisplay({ device: 'auto', orientation: 'auto' })}
            title="Mode tampilan dipilih manual. Ketuk untuk kembali mengikuti perangkat."
            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-300 transition hover:bg-amber-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Mode manual · Otomatis</span>
          </button>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
          title={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
          className={`${isDesktopMode ? 'block' : 'hidden'} rounded-xl p-2 text-slate-600 transition hover:bg-brand-50 hover:text-brand-700`}
        >
          <PanelLeft className="h-5 w-5" />
        </button>
        <ThemeToggle />
        <a
          href={PORTAL_SSO.returnUrl}
          aria-label="Kembali ke Portal sekolah"
          title="Kembali ke Portal"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-brand-200 bg-white/80 px-2.5 py-2 text-xs font-semibold text-brand-800 transition hover:bg-brand-50"
        >
          <ExternalLink className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Portal</span>
        </a>
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          aria-label="Tentang aplikasi"
          title="Tentang aplikasi"
          className="rounded-xl p-2 text-slate-600 transition hover:bg-brand-50 hover:text-brand-700"
        >
          <Info className="h-5 w-5" aria-hidden />
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setBellOpen((v) => !v)}
            aria-label="Notifikasi sinkronisasi"
            title="Notifikasi"
            aria-expanded={bellOpen}
            className="relative rounded-xl p-2 text-slate-600 transition hover:bg-brand-50 hover:text-brand-700"
          >
            <Bell className="h-5 w-5" />
            {syncError && <span aria-hidden className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500" />}
          </button>
          {bellOpen && (
            <div className="absolute top-full right-0 z-40 mt-2 w-72 rounded-2xl bg-white p-3 shadow-xl ring-1 ring-brand-950/10">
              <p className="text-sm font-bold text-slate-800">Notifikasi</p>
              {syncError ? (
                <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                  Sinkronisasi antrean: {syncError}
                </p>
              ) : (
                <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  Semua data presensi tersinkron dengan baik.
                </p>
              )}
            </div>
          )}
        </div>
        {isMobileMode && (
          <button
            type="button"
            onClick={() => navigate('/teacher/profile')}
            aria-label="Buka profil"
            title="Profil"
            className="rounded-xl bg-white/70 p-2 text-slate-600 ring-1 ring-brand-950/10 transition hover:ring-brand-300"
          >
            <UserRound className="h-5 w-5" aria-hidden />
          </button>
        )}
        <div className={`relative ${isMobileMode ? 'hidden' : 'block'}`}>
          <button
            type="button"
            onClick={() => setUserMenuOpen((value) => !value)}
            aria-expanded={userMenuOpen}
            aria-haspopup="menu"
            aria-label="Menu pengguna"
            className="flex items-center gap-2 rounded-full bg-white/70 py-1 pr-3 pl-1 ring-1 ring-brand-950/10 transition hover:ring-brand-300"
            title={profile?.full_name ?? 'Profil'}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-400 font-heading text-xs font-bold text-white">
              {initials}
            </span>
            <span className={`${isDesktopMode ? 'block' : 'hidden'} max-w-[180px] truncate text-sm font-semibold xl:max-w-[280px] text-slate-700`}>
              {profile?.full_name}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition ${userMenuOpen ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {userMenuOpen && (
            <div role="menu" className="absolute top-full right-0 z-40 mt-2 w-64 rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-brand-950/10">
              <div className="border-b border-slate-100 px-3 py-2">
                <p className="truncate text-sm font-bold text-slate-800">{profile?.full_name}</p>
                <p className="truncate text-xs text-slate-500">{profile?.email ?? 'Guru'}</p>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUserMenuOpen(false);
                  navigate('/teacher/profile');
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-brand-50 hover:text-brand-800"
              >
                Profil Guru
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  updateDisplay({ device: 'auto', orientation: 'auto' });
                  setUserMenuOpen(false);
                }}
                disabled={!forcedDisplay}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-brand-50 hover:text-brand-800 disabled:cursor-default disabled:text-slate-400 disabled:hover:bg-transparent"
              >
                <RotateCcw className="h-4 w-4" aria-hidden />
                {forcedDisplay ? 'Kembali ke mode Otomatis' : 'Mode tampilan: Otomatis'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUserMenuOpen(false);
                  void handleLogout();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-700 transition hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" aria-hidden /> Keluar
              </button>
            </div>
          )}
        </div>
      </header>

      {open && (
        <div className={`fixed inset-0 z-40 ${isMobileMode ? '' : 'hidden'}`}>
          <button
            type="button"
            aria-label="Tutup menu"
            className="absolute inset-0 bg-brand-950/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[82vw] max-w-xs flex-col overflow-y-auto bg-gradient-to-b from-brand-950 via-brand-900 to-brand-950 p-4 shadow-2xl shadow-brand-950/40">
            <div className="mb-4 flex items-center justify-between">
              <p className="truncate text-sm font-bold text-white">{profile?.full_name}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup menu"
                className="rounded-lg p-1.5 text-brand-200 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLinks('drawer')}
            <div className="mt-auto border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-white/5 px-3 text-sm font-medium text-brand-100/90 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" /> Keluar
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex w-full">
        <aside
          className={`sticky top-[57px] h-[calc(100vh-57px)] shrink-0 flex-col border-r border-brand-800 bg-gradient-to-b from-brand-950 via-brand-900 to-brand-950 p-3 transition-all duration-300 ${isMobileMode ? 'hidden' : 'flex'} ${
            isDesktopMode && !collapsed ? 'w-60' : 'w-20'
          }`}
        >
          <div className={`mb-6 flex items-center ${isDesktopMode && !collapsed ? 'justify-start gap-2' : 'justify-center'}`} title={schoolName}>
            <img
              src={SIKANDA_LOGO_URL}
              alt="SiKANDA 45-3"
              className={`shrink-0 rounded-lg bg-white object-contain p-1 ring-1 ring-white/25 ${
                isDesktopMode && !collapsed ? 'h-9 w-auto max-w-[150px]' : 'h-auto w-full max-w-[48px]'
              }`}
            />
            <div className={`min-w-0 ${isDesktopMode && !collapsed ? 'block' : 'hidden'}`}>
              <p className="truncate text-sm font-bold leading-tight text-white">{schoolName}</p>
              <p className="mt-1 text-xs text-brand-200/70">Panel Guru</p>
            </div>
          </div>
          <div className="flex-1">{renderLinks('sidebar')}</div>
          <div className="mt-4 flex flex-col items-center gap-2 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
              title={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
              className={`${isDesktopMode ? 'flex' : 'hidden'} w-full items-center justify-center rounded-xl p-2 text-brand-200 transition hover:bg-white/10 hover:text-white`}
            >
              {collapsed ? <ChevronsRight className="h-5 w-5" /> : <ChevronsLeft className="h-5 w-5" />}
            </button>
            <div
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 font-heading text-sm font-bold text-white ring-1 ring-white/20"
              title={profile?.full_name ?? 'Guru'}
              aria-hidden
            >
              {initials}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar"
              title="Keluar"
              className={`flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium text-brand-100/90 transition hover:bg-white/10 hover:text-white ${
                collapsed ? 'justify-center' : 'justify-center lg:w-full lg:justify-start'
              }`}
            >
              <LogOut className="h-5 w-5 shrink-0" />
              <span className={isDesktopMode && !collapsed ? 'inline' : 'hidden'}>Keluar</span>
            </button>
          </div>
        </aside>

        <main className={`min-w-0 flex-1 px-4 py-6 sm:px-6 ${isMobileMode ? 'pb-24' : 'pb-6'}`}>
          {(error ?? syncError) && (
            <div role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error ?? syncError}
            </div>
          )}
          <Outlet />
        </main>
      </div>

      <nav
        className={`fixed inset-x-0 bottom-0 z-30 ${isMobileMode ? 'grid' : 'hidden'} grid-cols-5 border-t border-brand-950/10 bg-white/85 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_-12px_rgb(16_24_70/0.25)] backdrop-blur-xl`}
        aria-label="Navigasi bawah"
      >
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            title={label}
            className={({ isActive }) =>
              `flex min-h-14 flex-col items-center justify-center gap-1 px-1 transition-colors ${
                isActive ? 'font-semibold text-brand-600' : 'text-slate-500'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`relative rounded-full px-3 py-1 transition ${
                    isActive
                      ? 'bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-md shadow-brand-600/30'
                      : 'text-slate-500'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                  {to === '/teacher/sync' && pendingCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-bold text-brand-950">
                      {pendingCount > 99 ? '99+' : pendingCount}
                    </span>
                  )}
                </span>
                <span className="text-[10px] leading-none">{label === 'Sinkronisasi' ? 'Sinkron' : label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <AboutAppDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
