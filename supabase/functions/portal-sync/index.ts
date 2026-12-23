// Edge Function: MENDORONG data siswa terbatas ke website portal (searah).
// SiKANDA sumber kebenaran; website cermin baca-saja. Website tidak memegang
// kunci SiKANDA. Rahasia bersama SYNC_SECRET dikirim di header ke endpoint
// website yang dikonfigurasi administrator (PORTAL_SYNC_URL).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { buildPortalSyncPayload } from './portalSyncPayload.ts';

const TIMEOUT_MS = 20000;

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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return respond({ error: 'Metode tidak diizinkan.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const portalSyncUrl = (Deno.env.get('PORTAL_SYNC_URL') ?? '').trim();
  const syncSecret = Deno.env.get('SYNC_SECRET') ?? '';
  if (!supabaseUrl || !serviceKey || !anonKey) return respond({ error: 'Fungsi belum dikonfigurasi.' }, 500);
  if (!portalSyncUrl || !syncSecret) {
    return respond({ error: 'PORTAL_SYNC_URL dan SYNC_SECRET belum diatur administrator.' }, 500);
  }
  let target: URL;
  try {
    target = new URL(portalSyncUrl);
  } catch {
    return respond({ error: 'PORTAL_SYNC_URL tidak valid.' }, 500);
  }
  if (target.protocol !== 'https:') return respond({ error: 'PORTAL_SYNC_URL wajib https.' }, 500);

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return respond({ error: 'Sesi diperlukan.' }, 401);
  const token = authHeader.slice('Bearer '.length);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: caller, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !caller.user) return respond({ error: 'Sesi tidak valid. Masuk lagi.' }, 401);

  // Hanya kategori dengan hak tulis data induk yang boleh mendorong sinkron.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: canWrite, error: rpcError } = await userClient.rpc('can_write_module', { p_module: 'data' });
  if (rpcError) return respond({ error: rpcError.message }, 500);
  if (!canWrite) return respond({ error: 'Akun ini tidak berwenang menyinkronkan data siswa.' }, 403);

  const [students, classes, mutations, achievements, graduations] = await Promise.all([
    admin.from('students').select('id, nisn, nis, full_name, class_id, is_active, updated_at').limit(5000),
    admin.from('classes').select('id, name'),
    admin.from('student_mutations').select('student_id, kind, effective_date, note').limit(10000),
    admin.from('student_achievements').select('student_id, title, level, issuer, achieved_on').limit(10000),
    admin.from('student_graduations').select('student_id, graduation_year')
  ]);
  const firstError = [students, classes, mutations, achievements, graduations].find((result) => result.error);
  if (firstError?.error) return respond({ error: firstError.error.message }, 500);

  const payload = buildPortalSyncPayload({
    students: students.data ?? [],
    classes: classes.data ?? [],
    mutations: mutations.data ?? [],
    achievements: achievements.data ?? [],
    graduations: graduations.data ?? []
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(target.toString(), {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-sync-secret': syncSecret,
        'User-Agent': 'SiKANDA-45-3-sync/1.0'
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      return respond({ error: `Website menolak sinkron (HTTP ${res.status}). ${detail}`.trim() }, 502);
    }
    return respond({ ok: true, students: payload.students.length, generatedAt: payload.generatedAt });
  } catch (caught) {
    const aborted = caught instanceof Error && caught.name === 'AbortError';
    return respond({ error: aborted ? 'Waktu sinkron habis.' : 'Gagal menghubungi website portal.' }, 502);
  } finally {
    clearTimeout(timer);
  }
});
