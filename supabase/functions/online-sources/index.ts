// Edge Function: mengambil teks dari SUMBER online yang dikonfigurasi administrator.
// Tidak menerbitkan apa pun: hanya mengembalikan teks mentah (dibatasi ukuran)
// untuk diparse, dibandingkan, dan disetujui pengguna di aplikasi.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15000;
const MODULES = new Set(['kalender', 'kebijakan']);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

/** Sama dengan sourceUrlAllowed di src/lib/educationCalendar.ts: cegah SSRF. */
function sourceUrlAllowed(url: string, allowedHosts: string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  return allowedHosts.some((allowed) => {
    const base = allowed.toLowerCase().trim();
    return base.length > 0 && (host === base || host.endsWith(`.${base}`));
  });
}

function allowedHostsFor(urls: string[]): string[] {
  const hosts = new Set<string>();
  for (const url of urls) {
    try {
      hosts.add(new URL(url).hostname.toLowerCase());
    } catch {
      // URL rusak diabaikan; tetap ditolak saat pengambilan.
    }
  }
  for (const extra of (Deno.env.get('EXTRA_SOURCE_HOSTS') ?? '').split(',')) {
    const host = extra.trim().toLowerCase();
    if (host) hosts.add(host);
  }
  return [...hosts];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return respond({ error: 'Metode tidak diizinkan.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !serviceKey || !anonKey) return respond({ error: 'Fungsi belum dikonfigurasi.' }, 500);

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return respond({ error: 'Sesi diperlukan.' }, 401);
  const token = authHeader.slice('Bearer '.length);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return respond({ error: 'Sesi tidak valid. Masuk lagi.' }, 401);

  let module = '';
  try {
    const body = (await req.json()) as { module?: unknown };
    module = typeof body.module === 'string' ? body.module : '';
  } catch {
    // body bukan JSON
  }
  if (!MODULES.has(module)) return respond({ error: 'Modul tidak dikenal.' }, 400);

  // Hak tulis diperiksa oleh fungsi SQL yang sama dengan RLS.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: canWrite, error: rpcError } = await userClient.rpc('can_write_module', { p_module: module });
  if (rpcError) return respond({ error: rpcError.message }, 500);
  if (!canWrite) return respond({ error: 'Akun ini tidak berwenang memperbarui sumber ini.' }, 403);

  const { data: sources } = await admin
    .from('online_sources')
    .select('id, label, url, format')
    .eq('module', module)
    .eq('is_active', true)
    .order('created_at');
  if (!sources || sources.length === 0) {
    return respond({ sources: [], note: 'Belum ada sumber aktif. Administrator dapat menambahkannya.' });
  }

  const allowedHosts = allowedHostsFor(sources.map((source) => String(source.url)));
  const results: Array<Record<string, unknown>> = [];
  for (const source of sources) {
    const base = { id: source.id, label: source.label, url: source.url, format: source.format };
    if (!sourceUrlAllowed(String(source.url), allowedHosts)) {
      results.push({ ...base, error: 'URL sumber tidak diizinkan.' });
      continue;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(String(source.url), {
        redirect: 'error',
        signal: controller.signal,
        headers: { 'User-Agent': 'SiKANDA-45-3/1.0 (+https://smp45-3kdp.web.id)' }
      });
      if (!res.ok) {
        results.push({ ...base, error: `Sumber menolak permintaan (HTTP ${res.status}).` });
        continue;
      }
      const length = Number(res.headers.get('content-length') ?? 0);
      if (length > MAX_BYTES) {
        results.push({ ...base, error: 'Berkas sumber terlalu besar.' });
        continue;
      }
      const text = (await res.text()).slice(0, MAX_BYTES);
      results.push({ ...base, text });
    } catch (caught) {
      const aborted = caught instanceof Error && caught.name === 'AbortError';
      results.push({ ...base, error: aborted ? 'Waktu pengambilan habis.' : 'Gagal mengambil sumber.' });
    } finally {
      clearTimeout(timer);
    }
  }

  return respond({ sources: results });
});
