import { Link } from 'react-router-dom';
import { AlertTriangle, EyeOff, QrCode, RefreshCw } from 'lucide-react';
import { AsyncContent, Card, EmptyState, PageHeader, StatCard, Badge } from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAuth } from '../../hooks/useAuth';
import { canAccessAdminPath } from '../../lib/access';
import {
  countRows,
  getAcademicYears,
  getActivities,
  getClasses,
  getCurriculumEntries,
  getDocCategories,
  getDocTemplates,
  getExamSchedules,
  getExams,
  getQrCodes,
  getRecords,
  getSiasDocuments,
  getStudents,
  getSubjects,
  getTeacherConstraints,
  getTeachers,
  getTeachingAssignments,
  getTimeSlots,
  getTimetableEntries
} from '../../lib/api';
import { computeTeacherLoads } from '../../lib/curriculum';
import { requireSupabase } from '../../lib/supabase';
import { averageProgress, budgetSummary, formatRupiah, type ProgramStatus } from '../../lib/siproks';
import { upcomingAgenda, type SiasAgenda } from '../../lib/sias';
import { workflowStatusOf } from '../../lib/siasWorkflow';
import { buildTimetableRequirements, detectTimetableConflicts, isKbmSlot } from '../../lib/timetable';
import type { ExamSchedule } from '../../lib/types';
import { formatDisplayDate, formatTimeJakarta, todayInJakarta } from '../../lib/time';
import { sessionLabel, statusLabel } from '../../lib/validation';

interface SiproksLike {
  budget_planned: number;
  budget_realized: number;
  progress: number;
  status: ProgramStatus;
}

/** Ringkasan per modul untuk kartu dashboard (gagal muat = bagian disembunyikan). */
async function fetchSiproksPrograms(): Promise<SiproksLike[]> {
  const { data, error } = await requireSupabase().from('siproks_programs').select('*');
  if (error) throw new Error(error.message);
  return (data ?? []) as SiproksLike[];
}

async function fetchSiasSummary(today: string) {
  const client = requireSupabase();
  const [mutations, letters, staff, assets, agenda, announcements] = await Promise.all([
    client.from('student_mutations').select('effective_date'),
    client.from('sias_letters').select('letter_date'),
    client.from('sias_staff').select('employment_status'),
    client.from('sias_assets').select('quantity'),
    client.from('sias_agenda').select('*').order('starts_on', { ascending: false }),
    client.from('sias_announcements').select('is_active')
  ]);
  if (mutations.error || letters.error || staff.error || assets.error || agenda.error || announcements.error) {
    throw new Error('Sebagian data SIAS tidak dapat dimuat');
  }
  const year = today.slice(0, 4);
  const month = today.slice(0, 7);
  const mutationRows = mutations.data ?? [];
  const letterRows = letters.data ?? [];
  const staffRows = staff.data ?? [];
  const assetRows = assets.data ?? [];
  const announcementRows = announcements.data ?? [];
  return {
    mutationsThisYear: mutationRows.filter((m) => String(m.effective_date ?? '').startsWith(year)).length,
    lettersThisMonth: letterRows.filter((l) => String(l.letter_date ?? '').startsWith(month)).length,
    staffActive: staffRows.filter((s) => s.employment_status === 'aktif').length,
    staffTotal: staffRows.length,
    inventoryQty: assetRows.reduce((total, a) => total + (Number(a.quantity) || 0), 0),
    inventoryKinds: assetRows.length,
    upcomingAgenda: upcomingAgenda((agenda.data ?? []) as SiasAgenda[], today, 10000).length,
    activeAnnouncements: announcementRows.filter((a) => a.is_active).length
  };
}

function DashboardSection({
  title,
  to,
  linkLabel,
  children
}: {
  title: string;
  to: string;
  linkLabel: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-base font-bold text-slate-900">{title}</h2>
        <Link to={to} className="text-sm font-semibold text-brand-700 hover:underline">
          {linkLabel}
        </Link>
      </div>
      {children}
    </section>
  );
}

export function DashboardPage() {
  const today = todayInJakarta();
  const { profile } = useAuth();
  const canSee = (path: string) => !profile || canAccessAdminPath(profile, path);
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [students, teachers, classCount, years, todayRecords, codes, classes, exams, subjects] = await Promise.all([
      getStudents(),
      getTeachers(),
      countRows('classes'),
      getAcademicYears(),
      getRecords({ from: today, to: today, limit: 5 }),
      getQrCodes(),
      getClasses(),
      getExams(),
      getSubjects()
    ]);
    const activeExams = exams.filter((exam) => exam.is_active);
    const scheduleGroups = await Promise.all(
      activeExams.map((exam) => getExamSchedules(exam.id).catch(() => [] as ExamSchedule[]))
    );
    const upcomingExams = scheduleGroups
      .flat()
      .filter((s) => s.exam_date >= today)
      .sort((a, b) => `${a.exam_date}T${a.start_time}`.localeCompare(`${b.exam_date}T${b.start_time}`))
      .slice(0, 5)
      .map((s) => ({
        ...s,
        examName: activeExams.find((e) => e.id === s.exam_id)?.name ?? 'Ujian',
        subjectName: subjects.find((x) => x.id === s.subject_id)?.name ?? '-',
        className: classes.find((x) => x.id === s.class_id)?.name ?? '-'
      }));
    // Ringkasan modul lain: kegagalan satu sumber hanya menyembunyikan bagiannya.
    const settled = await Promise.allSettled([
      getTeachingAssignments(),
      getCurriculumEntries(),
      getTimeSlots(),
      getTimetableEntries(),
      getTeacherConstraints(),
      getSiasDocuments(),
      getDocCategories(),
      getActivities(),
      getDocTemplates(),
      fetchSiproksPrograms(),
      fetchSiasSummary(today)
    ]);
    const ok = <T,>(index: number): T | null => {
      const r = settled[index];
      return r.status === 'fulfilled' ? (r.value as T) : null;
    };
    const assignments = ok<Awaited<ReturnType<typeof getTeachingAssignments>>>(0);
    const curriculumEntries = ok<Awaited<ReturnType<typeof getCurriculumEntries>>>(1);
    const timeSlots = ok<Awaited<ReturnType<typeof getTimeSlots>>>(2);
    const timetableEntries = ok<Awaited<ReturnType<typeof getTimetableEntries>>>(3);
    const teacherConstraints = ok<Awaited<ReturnType<typeof getTeacherConstraints>>>(4);
    const siasDocuments = ok<Awaited<ReturnType<typeof getSiasDocuments>>>(5);
    const docCategories = ok<Awaited<ReturnType<typeof getDocCategories>>>(6);
    const activities = ok<Awaited<ReturnType<typeof getActivities>>>(7);
    const docTemplates = ok<Awaited<ReturnType<typeof getDocTemplates>>>(8);
    const siproksPrograms = ok<SiproksLike[]>(9);
    const siasSummary = ok<Awaited<ReturnType<typeof fetchSiasSummary>>>(10);

    const activeYearId = years.find((year) => year.is_active)?.id ?? years[0]?.id ?? '';
    let kurikulumSummary: { rombel: number; kurang: number; lebih: number; missing: number } | null = null;
    if (assignments && curriculumEntries && activeYearId) {
      const loads = computeTeacherLoads({
        teachers,
        assignments: assignments.filter((a) => a.academic_year_id === activeYearId),
        classes,
        subjects,
        entries: curriculumEntries.filter((e) => e.academic_year_id === activeYearId),
        academicYearId: activeYearId
      });
      let kurang = 0;
      let lebih = 0;
      let missing = 0;
      for (const load of loads) {
        if (load.status === 'kurang') kurang += 1;
        else if (load.status === 'lebih') lebih += 1;
        missing += load.missingJpCount;
      }
      kurikulumSummary = {
        rombel: classes.filter((c) => c.academic_year_id === activeYearId).length,
        kurang,
        lebih,
        missing
      };
    }
    let jadwalSummary: { kbm: number; terjadwal: number; bentrok: number } | null = null;
    if (timeSlots && timetableEntries && assignments && curriculumEntries && activeYearId) {
      const yearSlots = timeSlots.filter((s) => s.academic_year_id === activeYearId);
      const yearEntries = timetableEntries.filter((e) => e.academic_year_id === activeYearId);
      const requirements = buildTimetableRequirements({
        assignments,
        classes,
        subjects,
        entries: curriculumEntries,
        academicYearId: activeYearId
      });
      const conflicts = detectTimetableConflicts(yearEntries, new Map(yearSlots.map((s) => [s.id, s])), {
        requirements,
        constraints: teacherConstraints ?? []
      });
      jadwalSummary = {
        kbm: yearSlots.filter(isKbmSlot).length,
        terjadwal: yearEntries.length,
        bentrok: conflicts.length
      };
    }
    let dokumenSummary: {
      total: number;
      draft: number;
      submitted: number;
      issued: number;
      keluar: number;
      templateAktif: number | null;
    } | null = null;
    if (siasDocuments && docCategories) {
      const categoryById = new Map(docCategories.map((c) => [c.id, c]));
      dokumenSummary = {
        total: siasDocuments.length,
        draft: siasDocuments.filter((d) => d.status === 'draft').length,
        submitted: siasDocuments.filter((d) => workflowStatusOf(d) === 'submitted').length,
        issued: siasDocuments.filter((d) => d.status === 'issued').length,
        keluar: siasDocuments.filter((d) => categoryById.get(d.category_id)?.name === 'Surat Keluar').length,
        templateAktif: docTemplates ? docTemplates.filter((tpl) => tpl.is_active).length : null
      };
    }
    const kegiatanSummary = activities
      ? {
          aktif: activities.filter((item) => (item.start_date ?? '') <= today && (!item.end_date || item.end_date >= today))
            .length,
          mendatang: activities.filter((item) => (item.start_date ?? '') >= today).length,
          total: activities.length
        }
      : null;
    const siproksSummary = siproksPrograms
      ? {
          total: siproksPrograms.length,
          berjalan: siproksPrograms.filter((item) => item.status === 'berjalan' || item.status === 'tertunda').length,
          rataRata: averageProgress(siproksPrograms),
          budget: budgetSummary(siproksPrograms)
        }
      : null;

    const activeStudents = students.filter((student) => student.is_active);
    const activeCodes = codes.filter((code) => code.is_active);
    const studentsWithActiveCode = new Set(activeCodes.map((code) => code.student_id));
    const staleLimit = Date.now() - 365 * 24 * 3600 * 1000;
    return {
      kurikulumSummary,
      jadwalSummary,
      dokumenSummary,
      kegiatanSummary,
      siproksSummary,
      siasSummary,
      upcomingExams,
      studentCount: activeStudents.length,
      teacherCount: teachers.filter((teacher) => teacher.is_active).length,
      classCount,
      activeYear: years.find((year) => year.is_active) ?? null,
      students,
      todayRecords,
      qr: {
        active: activeCodes.length,
        inactive: codes.filter((code) => !code.is_active).length,
        without: activeStudents.filter((student) => !studentsWithActiveCode.has(student.id)).length,
        stale: activeCodes.filter((code) => new Date(code.issued_at).getTime() < staleLimit).length
      }
    };
  }, []);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`Ringkasan presensi ${today} (Asia/Jakarta)`}
      />
      <AsyncContent loading={loading} error={error} onRetry={reload} empty={!data} emptyTitle="Belum ada ringkasan">
        {data && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Siswa aktif" value={data.studentCount} />
            <StatCard label="Guru aktif" value={data.teacherCount} />
            <StatCard label="Kelas" value={data.classCount} />
            <StatCard
              label="Presensi hari ini"
              value={data.todayRecords.length}
              hint="5 catatan terakhir ditampilkan di bawah"
            />
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-slate-900">Ringkasan QR Code</h2>
                <p className="mt-1 text-sm text-slate-500">Status kartu QR siswa langsung dari database.</p>
              </div>
              <Link to="/admin/studio/kartu" className="text-sm font-semibold text-brand-700 hover:underline">
                Buka Kartu QR
              </Link>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { label: 'QR aktif', value: data.qr.active, note: 'siap dipindai', icon: QrCode, tone: 'text-emerald-700 bg-emerald-50' },
                  { label: 'QR nonaktif', value: data.qr.inactive, note: 'sudah dicabut', icon: EyeOff, tone: 'text-slate-600 bg-slate-100' },
                  { label: 'Belum punya QR', value: data.qr.without, note: 'perlu diterbitkan', icon: AlertTriangle, tone: 'text-amber-700 bg-amber-50' },
                  { label: 'Perlu diperbarui', value: data.qr.stale, note: 'QR aktif > 1 tahun', icon: RefreshCw, tone: 'text-rose-700 bg-rose-50' }
                ] as const
              ).map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white/80 p-3">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">{stat.label}</p>
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${stat.tone}`}>
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </div>
                    <p className="mt-1.5 font-heading text-2xl font-extrabold text-brand-950">{stat.value}</p>
                    <p className="text-[11px] text-slate-400">{stat.note}</p>
                  </div>
                );
              })}
            </div>
          </Card>

          {(data.kurikulumSummary || data.jadwalSummary) && canSee('/admin/kurikulum') && (
            <DashboardSection title="Kurikulum & Jadwal" to="/admin/kurikulum" linkLabel="Buka Kurikulum">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {data.kurikulumSummary && (
                  <>
                    <StatCard label="Rombel" value={data.kurikulumSummary.rombel} />
                    <StatCard label="Guru <24 JP" value={data.kurikulumSummary.kurang} hint={data.kurikulumSummary.kurang > 0 ? 'Perlu ditambah jamnya' : 'Semua memenuhi'} />
                    <StatCard label="Guru >40 JP" value={data.kurikulumSummary.lebih} hint={data.kurikulumSummary.lebih > 0 ? 'Perlu dikurangi' : 'Tidak ada'} />
                    <StatCard label="Belum ber-JP" value={data.kurikulumSummary.missing} hint="Penugasan tanpa struktur JP" />
                  </>
                )}
                {data.jadwalSummary && (
                  <>
                    <StatCard label="JP terjadwal" value={data.jadwalSummary.terjadwal} hint={`Slot KBM ${data.jadwalSummary.kbm}`} />
                    <StatCard label="Jadwal bermasalah" value={data.jadwalSummary.bentrok} hint={data.jadwalSummary.bentrok > 0 ? 'Periksa di Kurikulum' : 'Tidak ada bentrok'} />
                  </>
                )}
              </div>
            </DashboardSection>
          )}

          {(data.dokumenSummary || data.kegiatanSummary) && (canSee('/admin/administrasi') || canSee('/admin/sias')) && (
            <DashboardSection title="Administrasi, Dokumen & Kegiatan" to="/admin/administrasi" linkLabel="Buka Administrasi">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {data.kegiatanSummary && (
                  <>
                    <StatCard label="Kegiatan aktif" value={data.kegiatanSummary.aktif} hint={`${data.kegiatanSummary.total} kegiatan tercatat`} />
                    <StatCard label="Kegiatan mendatang" value={data.kegiatanSummary.mendatang} />
                  </>
                )}
                {data.dokumenSummary && (
                  <>
                    <StatCard label="Total dokumen" value={data.dokumenSummary.total} hint={`${data.dokumenSummary.keluar} surat keluar`} />
                    <StatCard label="Draft" value={data.dokumenSummary.draft} />
                    <StatCard label="Menunggu pemeriksaan" value={data.dokumenSummary.submitted} />
                    <StatCard label="Diterbitkan" value={data.dokumenSummary.issued} />
                    {data.dokumenSummary.templateAktif !== null && (
                      <StatCard label="Template aktif" value={data.dokumenSummary.templateAktif} />
                    )}
                  </>
                )}
              </div>
            </DashboardSection>
          )}

          {data.siasSummary && canSee('/admin/sias') && (
            <DashboardSection title="SIAS" to="/admin/sias" linkLabel="Buka SIAS">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <StatCard label="Mutasi tahun ini" value={data.siasSummary.mutationsThisYear} hint={today.slice(0, 4)} />
                <StatCard label="Surat bulan ini" value={data.siasSummary.lettersThisMonth} />
                <StatCard label="Staf aktif" value={data.siasSummary.staffActive} hint={`${data.siasSummary.staffTotal} tercatat`} />
                <StatCard label="Inventaris" value={data.siasSummary.inventoryQty} hint={`${data.siasSummary.inventoryKinds} jenis aset`} />
                <StatCard label="Agenda mendatang" value={data.siasSummary.upcomingAgenda} />
                <StatCard label="Pengumuman aktif" value={data.siasSummary.activeAnnouncements} />
              </div>
            </DashboardSection>
          )}

          {data.siproksSummary && canSee('/admin/siproks') && (
            <DashboardSection title="SIPROKS" to="/admin/siproks" linkLabel="Buka SIPROKS">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Total program" value={data.siproksSummary.total} hint={`${data.siproksSummary.berjalan} berjalan/tertunda`} />
                <StatCard label="Progres rata-rata" value={`${data.siproksSummary.rataRata}%`} />
                <StatCard label="Anggaran rencana" value={formatRupiah(data.siproksSummary.budget.planned)} />
                <StatCard label="Serapan anggaran" value={`${data.siproksSummary.budget.percent}%`} hint={formatRupiah(data.siproksSummary.budget.realized)} />
              </div>
            </DashboardSection>
          )}

                <Card>
        <h2 className="font-semibold text-slate-900">Agenda Ujian Terdekat</h2>
        {data.upcomingExams.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Belum ada jadwal ujian mendatang.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {data.upcomingExams.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-800">
                    {item.examName} — {item.subjectName} · {item.className}
                  </span>
                  <span className="block text-xs text-slate-500">Ruang {item.room?.trim() || '-'}</span>
                </span>
                <span className="shrink-0 text-right text-xs font-medium text-slate-500 tabular-nums">
                  {formatDisplayDate(item.exam_date)}
                  <span className="block">{item.start_time.slice(0, 5)}–{item.end_time.slice(0, 5)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

<Card>
            <h2 className="font-semibold text-slate-900">Tahun pelajaran aktif</h2>
            {data.activeYear ? (
              <p className="mt-2 text-sm text-slate-600">
                {data.activeYear.name} — Semester {data.activeYear.semester}
              </p>
            ) : (
              <p className="mt-2 text-sm text-amber-700">
                Belum ada tahun pelajaran aktif. Isi melalui menu Tahun Pelajaran.
              </p>
            )}
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-slate-900">Catatan terakhir</h2>
              <Link to="/admin/recap" className="text-sm font-semibold text-brand-700 hover:underline">
                Lihat rekap
              </Link>
            </div>
            {data.todayRecords.length === 0 ? (
              <EmptyState
                title="Belum ada catatan presensi hari ini"
                description="Catatan akan muncul setelah perangkat/scanner mengirim presensi."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Siswa</th>
                      <th className="py-2">Sesi</th>
                      <th className="py-2">Waktu</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.todayRecords.map((record) => (
                      <tr key={record.id}>
                        <td className="py-2 font-medium">
                          {data.students.find((student) => student.id === record.student_id)?.full_name ?? '-'}
                        </td>
                        <td className="py-2">{sessionLabel(record.session_type)}</td>
                        <td className="py-2">{formatTimeJakarta(record.recorded_at)}</td>
                        <td className="py-2"><Badge tone={record.status === 'late' ? 'warning' : 'success'}>{statusLabel(record.status)}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        )}
      </AsyncContent>
    </>
  );
}
