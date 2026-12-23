// Edge Function: menukar identitas Portal SSO menjadi sesi Supabase E-PRESENSI.
// Kunci service_role hanya di server; token portal diverifikasi ke endpoint userinfo portal.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { isStudentPortalIdentity, resolveAppRole, resolveExtraDuties, resolveStaffCategory } from './portalMapping.ts';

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
  let info: { email?: unknown; name?: unknown; role?: unknown; primary?: unknown; categories?: unknown } | null = null;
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
  const identity = {
    portalRole: typeof info?.role === 'string' ? info.role : '',
    primary: typeof info?.primary === 'string' ? info.primary : '',
    categories: Array.isArray(info?.categories) ? (info.categories as unknown[]).map((c) => String(c ?? '')) : []
  };
  // Siswa/alumni tidak dapat masuk SiKANDA: tolak sebelum akun dibuat.
  if (isStudentPortalIdentity(identity)) {
    return respond(
      { error: 'Akun siswa/alumni tidak dapat masuk ke SiKANDA. Silakan gunakan portal sekolah di website resmi.' },
      403
    );
  }
  // Petakan kategori portal ke kategori staf aplikasi (lib/access.ts).
  // Kategori utama mengikuti klaim `primary` portal bila ada.
  const staffCategory = resolveStaffCategory(identity);
  // Admin Pengelola (peran portal atau kategori ADMIN_PENGELOLA/ADMIN di posisi
  // mana pun) adalah administrator operasional. is_super_admin tidak pernah
  // diubah di sini, sehingga Pengaturan sistem tetap hanya untuk Super Administrator.
  const appRole = resolveAppRole(identity);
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
  const extraDuties = resolveExtraDuties(identity, staffCategory);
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

  // 4) Simpan kategori AKTIF di app_metadata (hanya service_role yang bisa
  //    menulis). RLS membacanya lewat auth.jwt() agar hak mengikuti kategori
  //    yang dipilih di portal, bukan seluruh kategori yang dimiliki akun.
  await admin.auth.admin.updateUserById(userId, { app_metadata: { active_category: staffCategory } });

  // 5) Buat token sesi sekali pakai; klien menukarnya lewat verifyOtp.
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) {
    return respond({ error: link.error?.message ?? 'Gagal membuat sesi E-PRESENSI.' }, 500);
  }
  return respond({ email, token_hash: tokenHash });
});
