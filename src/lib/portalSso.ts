
/**
 * SSO Portal SMP 45 3 Kedungpring (Authorization Code + PKCE, S256).
 * Alur: mulaiSso() -> redirect ke portal -> kembali ke /?sso=callback&code&state
 * -> selesaikanSsoCallback() menukar code ke access_token portal dan mengambil profil.
 *
 * Catatan: E-PRESENSI memakai proyek Supabase sendiri. SSO portal memverifikasi identitas
 * portal; pemetaan ke sesi E-PRESENSI dilakukan dengan mencocokkan email yang sama
 * (jika akun E-PRESENSI dengan email tersebut ada). Tanpa backend/service-role E-PRESENSI
 * kita tidak bisa membuat sesi Supabase E-PRESENSI secara langsung dari token portal.
 */
// URL portal bisa dikonfigurasi lewat VITE_PORTAL_SSO_URL; nilai default = URL portal SMP 45 3.
const PORTAL_SSO_BASE = import.meta.env.VITE_PORTAL_SSO_URL || 'https://smp45-3kdp.web.id';

export const PORTAL_SSO = {
  base: PORTAL_SSO_BASE,
  // Tautan balik ke portal (dashboard portal menangani sesi yang sudah aktif).
  returnUrl: `${PORTAL_SSO_BASE}/sso/return`,
  authorize: `${PORTAL_SSO_BASE}/api/sso/authorize`,
  token: `${PORTAL_SSO_BASE}/api/sso/token`,
  userinfo: `${PORTAL_SSO_BASE}/api/sso/userinfo`,
  // Sumber kebenaran: baris connected_apps di portal. Bisa ditimpa env bila portal mendaftar ulang.
  // Client ID terdaftar di portal (connected_apps SiKANDA 45-3); env dapat menimpanya.
  clientId: import.meta.env.VITE_PORTAL_SSO_CLIENT_ID || '42d8807c-818e-4485-abc0-4c1c54aac3d2',
  // SSO bisa dimatikan lewat env (mis. portal sedang bermasalah); aplikasi lalu
  // memakai formulir kata sandi lokal.
  enabled: import.meta.env.VITE_PORTAL_SSO_DISABLED !== '1'
};

const KEY = 'epresensi.portal_sso';

// Token akses portal hanya disimpan di memori selama halaman ini hidup.
let portalAccessToken: string | null = null;

function b64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomB64url(n: number): string {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return b64url(bytes.buffer);
}

export function portalRedirectUri(): string {
  // Gunakan origin+BASE_URL (root app) agar stabil di GitHub Pages.
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${window.location.origin}${base}/`;
}

export async function mulaiSsoPortal(): Promise<void> {
  const verifier = randomB64url(48);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = b64url(digest);
  const state = randomB64url(16);
  sessionStorage.setItem(KEY, JSON.stringify({ verifier, state, at: Date.now() }));
  const url = new URL(PORTAL_SSO.authorize);
  url.searchParams.set('client_id', PORTAL_SSO.clientId);
  url.searchParams.set('redirect_uri', portalRedirectUri());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid profile');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  window.location.assign(url.toString());
}

// Peran aplikasi ini hanya dua (administrator & guru), jadi profil portal
// hanya dipakai untuk identitas dasar: email dan nama.
export interface PortalProfile {
  sub: string;
  id?: string;
  email?: string | null;
  name?: string | null;
}

// Callback hanya diproses sekali: React StrictMode menjalankan efek dua kali,
// dan kode OAuth hanya bisa ditukar satu kali. Pemanggil kedua menerima hasil
// yang sama tanpa menukar ulang kode.
let callbackInFlight: { key: string; promise: Promise<PortalProfile | null> } | null = null;

export function selesaikanSsoCallback(): Promise<PortalProfile | null> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  if (!code || !state) return Promise.resolve(null);
  const key = `${code}:${state}`;
  if (callbackInFlight?.key === key) return callbackInFlight.promise;
  const promise = finishSsoCallback(code, state);
  callbackInFlight = { key, promise };
  return promise;
}

async function finishSsoCallback(code: string, state: string): Promise<PortalProfile | null> {
  const raw = sessionStorage.getItem(KEY);
  if (!raw) throw new Error('Sesi SSO portal tidak ditemukan. Silakan coba masuk lagi.');
  const saved = JSON.parse(raw) as { verifier?: string; state?: string };
  if (!saved.verifier || saved.state !== state) throw new Error('Validasi SSO portal gagal (state tidak cocok). Coba lagi.');
  const redirectUri = portalRedirectUri();
  const tokenRes = await fetch(PORTAL_SSO.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: PORTAL_SSO.clientId,
      code_verifier: saved.verifier,
    }),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error || 'Gagal menukar kode SSO portal.');
  }
  const uiRes = await fetch(PORTAL_SSO.userinfo, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  portalAccessToken = tokenJson.access_token;
  const profile = (await uiRes.json().catch(() => ({}))) as PortalProfile & { error?: string };
  if (!uiRes.ok || !profile.sub) {
    throw new Error((profile as { error?: string }).error || 'Gagal mengambil profil portal.');
  }
  // Verifier baru dihapus setelah callback benar-benar berhasil, agar
  // percobaan ulang (mis. StrictMode) tidak kehilangan sesi.
  sessionStorage.removeItem(KEY);
  // Bersihkan query dari URL agar rapi.
  const clean = new URL(window.location.href);
  ['code', 'state', 'scope', 'iss'].forEach((k) => clean.searchParams.delete(k));
  window.history.replaceState({}, '', clean.toString());
  return profile;
}

export function isSsoCallback(): boolean {
  const p = new URLSearchParams(window.location.search);
  return Boolean(p.get('code') && p.get('state'));
}

/**
 * Tukar identitas portal yang baru diverifikasi menjadi sesi Supabase E-PRESENSI
 * (fungsi server `portal-session`). Mengembalikan true bila sesi berhasil dibuat,
 * sehingga pengguna masuk tanpa mengetik kata sandi lagi.
 */
let sessionExchange: Promise<boolean> | null = null;

export function tukarSesiPortal(): Promise<boolean> {
  if (!portalAccessToken) return Promise.resolve(false);
  if (!sessionExchange) sessionExchange = exchangePortalSession();
  return sessionExchange;
}

async function exchangePortalSession(): Promise<boolean> {
  try {
    const { supabaseConfig } = await import('./env');
    const { requireSupabase } = await import('./supabase');
    const response = await fetch(`${supabaseConfig.url}/functions/v1/portal-session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseConfig.anonKey,
        Authorization: `Bearer ${supabaseConfig.anonKey}`
      },
      body: JSON.stringify({ portalToken: portalAccessToken })
    });
    if (!response.ok) return false;
    const data = (await response.json().catch(() => ({}))) as { token_hash?: string };
    if (!data.token_hash) return false;
    const { error } = await requireSupabase().auth.verifyOtp({ type: 'magiclink', token_hash: data.token_hash });
    return !error;
  } catch {
    return false;
  } finally {
    portalAccessToken = null;
  }
}
