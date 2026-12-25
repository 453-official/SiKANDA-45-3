import { useNavigate } from 'react-router-dom';
import { BarChart3, CalendarDays, ChevronRight, Clock3, FileText, Palette, Scale } from 'lucide-react';
import { Badge, LoadingState, PageHeader, StorageBar, SummaryRows, SummaryPanel } from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAuth } from '../../hooks/useAuth';
import { canAccessAdminPath, type AccessSubject } from '../../lib/access';
import { getActivities, getDocTemplates, getSiasDocuments } from '../../lib/api';
import { DOC_WORKFLOW_STATUSES, workflowStatusOf } from '../../lib/siasWorkflow';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';

const LINKS = [
  {
    to: '/admin/kegiatan-ujian/kegiatan',
    label: 'Administrasi Kegiatan',
    description: 'Checklist dokumen, paket dokumen, panitia, dasar hukum, dan RAB per kegiatan.',
    icon: CalendarDays,
    access: '/admin/kegiatan-ujian/kegiatan'
  },
  {
    to: '/admin/sias/dokumen',
    label: 'Dokumen & Surat',
    description: 'Template, generator, penomoran, arsip, contoh PDF, dan pemeriksaan dokumen.',
    icon: FileText,
    access: '/admin/sias/dokumen'
  },
  {
    to: '/admin/sias/regulasi',
    label: 'Perpustakaan Regulasi',
    description: 'Dasar hukum pendidikan terpusat dengan status verifikasi dan tag rekomendasi.',
    icon: Scale,
    access: '/admin/sias'
  },
  {
    to: '/admin/presensi/rekap',
    label: 'Rekap Presensi',
    description: 'Rekap kehadiran kelas dan kegiatan.',
    icon: BarChart3,
    access: '/admin/presensi/rekap'
  },
  {
    to: '/admin/studio/sertifikat',
    label: 'Piagam & Sertifikat',
    description: 'Pustaka model piagam, editor visual, dan penerbitan sertifikat.',
    icon: Palette,
    access: '/admin/studio/sertifikat'
  }
];

/** Pintu masuk modul administrasi: ringkasan keadaan dan kartu berikon ke tiap ruang kerja. */
export function AdministrasiPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const subject: AccessSubject = {
    role: profile?.role,
    staff_category: profile?.staff_category,
    is_super_admin: profile?.is_super_admin
  };
  const links = LINKS.filter((item) => canAccessAdminPath(subject, item.access));
  const canActivities = canAccessAdminPath(subject, '/admin/kegiatan-ujian/kegiatan');
  const canDocs = canAccessAdminPath(subject, '/admin/sias/dokumen');

  const { data, loading } = useAsyncData(async () => {
    const [activities, documents, templates] = await Promise.all([
      canActivities ? getActivities().catch(() => []) : Promise.resolve([]),
      canDocs ? getSiasDocuments().catch(() => []) : Promise.resolve([]),
      canDocs ? getDocTemplates().catch(() => []) : Promise.resolve([])
    ]);
    return { activities, documents, templates };
  }, [canActivities, canDocs]);

  const today = todayInJakarta();
  const activities = data?.activities ?? [];
  const documents = data?.documents ?? [];
  const templates = data?.templates ?? [];
  const upcomingActivities = activities
    .filter((item) => (item.start_date ?? '') >= today)
    .sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''))
    .slice(0, 5);
  const drafts = documents.filter((doc) => doc.status === 'draft');
  const submitted = documents.filter((doc) => workflowStatusOf(doc) === 'submitted');
  const needsAction = submitted.length + drafts.length;

  return (
    <>
      <PageHeader
        title="Administrasi"
        subtitle="Pusat administrasi program, kegiatan, dokumen, dan laporan sekolah."
      />

      {(canActivities || canDocs) && (
        <div className="mb-5 space-y-2">
          {canActivities && (
            <SummaryPanel>
              <StorageBar
                label="Kegiatan"
                segments={
                  [
                  { label: 'Aktif', value: activities.filter((i) => (i.start_date ?? '') <= today && (!i.end_date || i.end_date >= today)).length, color: '#1e4fd6' },
                  { label: 'Mendatang', value: activities.filter((i) => (i.start_date ?? '') > today).length, color: '#38bdf8' },
                  { label: 'Selesai', value: activities.filter((i) => i.end_date && i.end_date < today).length, color: '#94a3b8' },
                  ]
                }
              />
              <SummaryRows
                rows={
                  [
                  { label: 'Total kegiatan', value: activities.length },
                  ]
                }
              />
            </SummaryPanel>
          )}
          {canDocs && (
            <SummaryPanel>
              <StorageBar
                label="Status dokumen"
                segments={
                  [
                  { label: 'Diterbitkan', value: documents.filter((d) => d.status === 'issued').length, color: '#1e4fd6' },
                  { label: 'Draft', value: drafts.length, color: '#94a3b8' },
                  { label: 'Menunggu', value: submitted.length, color: '#d97706' },
                  { label: 'Batal', value: documents.filter((d) => d.status === 'cancelled').length, color: '#e11d48' },
                  ]
                }
              />
              <SummaryRows
                rows={
                  [
                  { label: 'Total dokumen', value: documents.length },
                  { label: 'Template aktif', value: templates.filter((t) => t.is_active).length },
                  ]
                }
              />
            </SummaryPanel>
          )}
        </div>
      )}

      {loading ? (
        <LoadingState label="Memuat ringkasan administrasi…" />
      ) : (
        <div className="mb-5 grid items-start gap-4 lg:grid-cols-2">
          {canDocs && (
            <section className="rounded-3xl border border-white/70 bg-white/85 p-4 shadow-card ring-1 ring-brand-950/5 backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-sm font-bold text-slate-900">Perlu tindakan</h2>
                <Badge tone={needsAction > 0 ? 'warning' : 'success'}>
                  {needsAction > 0 ? `${needsAction} dokumen` : 'Bersih'}
                </Badge>
              </div>
              {submitted.length === 0 && drafts.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Tidak ada dokumen yang menunggu tindakan.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {submitted.slice(0, 4).map((doc) => (
                    <li key={doc.id}>
                      <button
                        type="button"
                        onClick={() => navigate('/admin/sias/dokumen')}
                        className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-brand-800"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{doc.title || doc.template_name}</span>
                          <span className="block text-xs text-slate-500">
                            {doc.letter_number ?? 'Belum bernomor'} · {formatDisplayDate(doc.doc_date)}
                          </span>
                        </span>
                        <Badge tone={DOC_WORKFLOW_STATUSES[workflowStatusOf(doc)].tone}>
                          {DOC_WORKFLOW_STATUSES[workflowStatusOf(doc)].label}
                        </Badge>
                      </button>
                    </li>
                  ))}
                  {drafts.length > 0 && (
                    <li>
                      <button
                        type="button"
                        onClick={() => navigate('/admin/sias/dokumen')}
                        className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-brand-800"
                      >
                        <span className="text-sm font-medium">{drafts.length} draft belum diterbitkan</span>
                        <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </section>
          )}

          {canActivities && (
            <section className="rounded-3xl border border-white/70 bg-white/85 p-4 shadow-card ring-1 ring-brand-950/5 backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-sm font-bold text-slate-900">Jadwal terdekat</h2>
                <Clock3 className="h-4 w-4 text-slate-400" aria-hidden />
              </div>
              {upcomingActivities.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Belum ada kegiatan yang akan datang.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {upcomingActivities.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => navigate('/admin/kegiatan-ujian/kegiatan')}
                        className="flex w-full items-center justify-between gap-2 py-2 text-left hover:text-brand-800"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{item.name}</span>
                          <span className="block text-xs text-slate-500">
                            {item.kind}
                            {item.location ? ` · ${item.location}` : ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-slate-600">
                          {item.start_date ? formatDisplayDate(item.start_date) : '–'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {links.map(({ to, label, description, icon: Icon }) => (
          <button
            key={to}
            type="button"
            onClick={() => navigate(to)}
            className="group flex items-start gap-3 rounded-3xl border border-white/70 bg-white/85 p-4 text-left shadow-card ring-1 ring-brand-950/5 backdrop-blur-xl transition hover:-translate-y-0.5 hover:shadow-glow"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100 transition group-hover:bg-brand-600 group-hover:text-white">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block font-heading text-sm font-bold text-slate-900">{label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{description}</span>
            </span>
          </button>
        ))}
        {links.length === 0 && (
          <p className="rounded-2xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500 sm:col-span-2 xl:col-span-3">
            Belum ada modul administrasi yang dapat dibuka akun ini.
          </p>
        )}
      </div>
    </>
  );
}
