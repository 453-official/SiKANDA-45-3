// Edge Function: menukar identitas Portal SSO menjadi sesi Supabase E-PRESENSI.
// Kunci service_role hanya di server; token portal diverifikasi ke endpoint userinfo portal.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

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

const PORTAL = (Deno.env.get('PORTAL_SSO_URL') ?? 'https://smp45-3kdp.web.id').replace(/\/$/, '');

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return respond({ error: 'Metode tidak diizinkan.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return respond({ error: 'Fungsi belum dikonfigurasi.' }, 500);

  let portalToken = '';
  try {
    const body = (await req.json()) as { portalToken?: unknown };
    portalToken = typeof body.portalToken === 'string' ? body.portalToken : '';
  } catch {
    // body bukan JSON valid
  }
  if (!portalToken) return respond({ error: 'Token portal diperlukan.' }, 400);

  // 1) Verifikasi identitas portal (server ke server, token tidak pernah dipercaya mentah).
  let info: { email?: unknown; name?: unknown; role?: unknown; categories?: unknown } | null = null;
  try {
    const res = await fetch(`${PORTAL}/api/sso/userinfo`, {
      headers: { Authorization: `Bearer ${portalToken}` }
    });
    if (res.ok) info = (await res.json()) as { email?: unknown; name?: unknown };
  } catch {
    return respond({ error: 'Portal tidak dapat dihubungi.' }, 502);
  }
  const email = typeof info?.email === 'string' ? info.email.trim().toLowerCase() : '';
  const name = typeof info?.name === 'string' ? info.name.trim() : '';
  const portalRole = typeof info?.role === 'string' ? info.role : '';
  const portalCategories = Array.isArray(info?.categories)
    ? (info.categories as unknown[]).map((c) => String(c ?? ''))
    : [];
  // Petakan kategori portal ke kategori staf aplikasi (lib/access.ts).
  const CATEGORY_MAP: Record<string, string> = {
    GURU: 'guru', KEPALA_LAB_KOMPUTER: 'kepala_lab', KEPALA_PERPUSTAKAAN: 'kepala_perpus',
    KEPALA_TU: 'kepala_tu', OPERATOR: 'operator', TENAGA_KEPENDIDIKAN: 'tendik',
    WAKA_KESISWAAN: 'waka_kesiswaan', WAKA_KURIKULUM: 'waka_kurikulum', WAKASEK: 'wakil_kepala',
    WALI_KELAS: 'wali_kelas', KEPALA_SEKOLAH: 'kepala_sekolah', ADMIN_PENGELOLA: 'admin', ADMIN: 'admin',
  };
  let staffCategory = 'guru';
  for (const code of portalCategories) {
    const mapped = CATEGORY_MAP[code];
    if (mapped) { staffCategory = mapped; break; }
  }
  if (staffCategory === 'guru' && ['wali_kelas', 'kepala_sekolah'].includes(portalRole)) {
    staffCategory = portalRole;
  }
  // Admin Pengelola (peran portal atau kategori ADMIN_PENGELOLA/ADMIN) adalah
  // administrator operasional. is_super_admin tidak pernah diubah di sini,
  // sehingga Pengaturan sistem tetap hanya untuk Super Administrator.
  const appRole =
    portalRole === 'administrator' || portalRole === 'admin_pengelola' || staffCategory === 'admin'
      ? 'administrator'
      : 'teacher';
  if (!email) return respond({ error: 'Identitas portal tidak valid.' }, 401);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // 2) Pastikan akun E-PRESENSI ada (dibuat sekali dari identitas portal yang terverifikasi).
  let userId: string | null = null;
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: name }
  });
  if (created.data?.user) userId = created.data.user.id;
  if (!userId) {
    for (let page = 1; !userId; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error || !data) break;
      const found = data.users.find((item) => (item.email ?? '').toLowerCase() === email);
      if (found) userId = found.id;
      if (data.users.length < 200) break;
    }
  }
  if (!userId) return respond({ error: 'Akun E-PRESENSI tidak dapat disiapkan.' }, 500);

  // 3) Profil: buat bila belum ada; bila sudah ada, selaraskan peran/kategori
  // dengan portal agar menu aplikasi mengikuti tugas sebenarnya.
  const { data: existing } = await admin
    .from('profiles')
    .select('id, role, staff_category, extra_duties')
    .eq('id', userId)
    .maybeSingle();
  const extraDuties = portalCategories
    .map((c) => CATEGORY_MAP[c])
    .filter((v): v is string => typeof v === 'string' && v !== staffCategory);
  if (!existing) {
    const { error: insertError } = await admin.from('profiles').insert({
      id: userId,
      email,
      full_name: name || email,
      role: appRole,
      is_active: true,
      staff_category: staffCategory,
      extra_duties: extraDuties
    });
    if (insertError) return respond({ error: `Profil gagal dibuat: ${insertError.message}` }, 500);
  } else {
    const patch: Record<string, unknown> = {
      role: appRole,
      staff_category: staffCategory,
      extra_duties: Array.from(new Set(extraDuties))
    };
    if (name) patch.full_name = name;
    await admin.from('profiles').update(patch).eq('id', userId);
  }

  // 4) Buat token sesi sekali pakai; klien menukarnya lewat verifyOtp.
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) {
    return respond({ error: link.error?.message ?? 'Gagal membuat sesi E-PRESENSI.' }, 500);
  }
  return respond({ email, token_hash: tokenHash });
});
