import { Link } from 'react-router-dom';
import { AlertTriangle, EyeOff, QrCode, RefreshCw } from 'lucide-react';
import { AsyncContent, Card, EmptyState, PageHeader, StatCard, Badge } from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { countRows, getAcademicYears, getClasses, getExamSchedules, getExams, getQrCodes, getRecords, getStudents, getSubjects, getTeachers } from '../../lib/api';
import type { ExamSchedule } from '../../lib/types';
import { formatDisplayDate, formatTimeJakarta, todayInJakarta } from '../../lib/time';
import { sessionLabel, statusLabel } from '../../lib/validation';

export function DashboardPage() {
  const today = todayInJakarta();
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
    const activeStudents = students.filter((student) => student.is_active);
    const activeCodes = codes.filter((code) => code.is_active);
    const studentsWithActiveCode = new Set(activeCodes.map((code) => code.student_id));
    const staleLimit = Date.now() - 365 * 24 * 3600 * 1000;
    return {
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
