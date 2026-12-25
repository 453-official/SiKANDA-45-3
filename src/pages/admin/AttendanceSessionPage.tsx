import { useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  InfoBanner,
  LoadingState,
  PageHeader,
  SelectInput,
  StorageBar, SummaryRows, SummaryPanel,
  TextInput
} from '../../components/ui';
import { QrScanner } from '../../components/QrScanner';
import { ManualClassAttendance } from '../../components/ManualClassAttendance';
import { useAuth } from '../../hooks/useAuth';
import { loadWithSnapshot } from '../../lib/offlineSnapshot';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useQrAttendance } from '../../hooks/useQrAttendance';
import {
  createSchedule,
  deleteSchedule,
  getAcademicYears,
  getClasses,
  getRecords,
  getSchedules,
  getStudents
} from '../../lib/api';
import { errorMessage } from '../../lib/supabase';
import { formatDisplayDate, formatTimeJakarta, todayInJakarta } from '../../lib/time';
import type { SessionType } from '../../lib/types';
import { sessionLabel, statusLabel } from '../../lib/validation';

export function AttendanceSessionPage({ sessionType }: { sessionType: SessionType }) {
  const [date, setDate] = useState(() => todayInJakarta());
  const { user } = useAuth();
  const [staleData, setStaleData] = useState(false);
  const { data, loading, error, reload } = useAsyncData(async () => {
    const result = await loadWithSnapshot(`attendance-session-${date}-${sessionType}`, async () => {
      const [schedules, records, students, classes, academicYears] = await Promise.all([
        getSchedules(date),
        getRecords({ sessionType, from: date, to: date, limit: 500 }),
        getStudents(),
        getClasses(),
        getAcademicYears()
      ]);
      return { schedules, records, students, classes, academicYears };
    });
    setStaleData(result.stale);
    return result.data;
  }, [date, sessionType]);
  const { online, handlePayload, processing, result } = useQrAttendance(sessionType, reload);

  const [classId, setClassId] = useState('');
  const [expectedAt, setExpectedAt] = useState('');
  const [lateThresholdAt, setLateThresholdAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeYear = data?.academicYears.find((item) => item.is_active) ?? null;
  const relevantSchedules = data?.schedules.filter((item) => item.session_type === sessionType) ?? [];

  useEffect(() => {
    if (!classId && data?.classes.length) setClassId(data.classes[0].id);
  }, [classId, data?.classes]);

  const handleCreateSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!activeYear) {
      setFormError('Belum ada tahun pelajaran aktif. Aktifkan satu tahun di menu Tahun Pelajaran.');
      return;
    }
    if (!classId || !expectedAt) {
      setFormError('Kelas dan jam mulai wajib diisi.');
      return;
    }
    if (lateThresholdAt && lateThresholdAt < expectedAt) {
      setFormError('Batas terlambat tidak boleh lebih awal dari jam mulai.');
      return;
    }
    setSaving(true);
    try {
      await createSchedule({
        academic_year_id: activeYear.id,
        class_id: classId,
        attendance_date: date,
        session_type: sessionType,
        expected_at: expectedAt,
        late_threshold_at: lateThresholdAt || null,
        is_active: true
      });
      setExpectedAt('');
      setLateThresholdAt('');
      reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!window.confirm('Hapus jadwal ini?')) return;
    setFormError(null);
    try {
      await deleteSchedule(id);
      reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    }
  };

  return (
    <>
      <PageHeader
        title="Presensi"
        subtitle={`${sessionLabel(sessionType)} · jadwal dan catatan diambil langsung dari database, bukan data contoh.`}
      />
      <div className="mb-5 max-w-xs">
        <Field label="Tanggal (Asia/Jakarta)">
          <TextInput type="date" value={date} max={todayInJakarta()} onChange={(event) => setDate(event.target.value)} />
        </Field>
      </div>
      <ErrorBanner message={error} />
      <ErrorBanner message={formError} />

      <Card className="mb-5">
        <h2 className="font-semibold text-slate-900">Presensi dengan kamera</h2>
        <p className="mt-1 text-sm text-slate-500">
          Kamera HP/webcam aktif otomatis. Arahkan kartu QR atau barcode siswa ke bingkai untuk{' '}
          {sessionLabel(sessionType).toLowerCase()}.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Badge tone={online ? 'success' : 'warning'}>
            {online ? 'Online · langsung tersimpan' : 'Offline · masuk antrean'}
          </Badge>
          {processing && <span className="text-sm text-slate-500">Memproses kartu…</span>}
        </div>
        <div className="mt-4">
          <QrScanner onPayload={(payload) => void handlePayload(payload)} />
        </div>
        {result && (
          <div
            role="status"
            className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
              result.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <p className="font-semibold">{result.title}</p>
            <p className="mt-1 text-xs">{result.detail}</p>
          </div>
        )}
      </Card>

      {staleData && (
        <div className="mb-5">
          <InfoBanner>Mode offline: data terakhir yang tersimpan di perangkat ini ditampilkan. Pindaian dan ketukan manual tetap masuk antrean.</InfoBanner>
        </div>
      )}

      {data && (
        <div className="mb-5">
          <ManualClassAttendance
            date={date}
            sessionType={sessionType}
            students={data.students}
            classes={data.classes}
            schedules={data.schedules}
            records={data.records}
            userId={user?.id ?? null}
            online={online}
            onSaved={reload}
          />
        </div>
      )}

      <Card className="mb-5">
        <h2 className="font-semibold text-slate-900">Buat jadwal {sessionLabel(sessionType).toLowerCase()}</h2>
        <p className="mt-1 text-sm text-slate-500">
          Berlaku {formatDisplayDate(date)}. Satu kelas hanya boleh punya satu jadwal per sesi pada tanggal ini.
        </p>
        {!activeYear && (
          <InfoBanner>
            Belum ada tahun pelajaran aktif. Isi dan aktifkan tahun pelajaran melalui menu Tahun Pelajaran terlebih
            dahulu.
          </InfoBanner>
        )}
        {activeYear && !data?.classes.length && (
          <InfoBanner>
            Belum ada kelas. Buat kelas melalui menu Data Kelas dan pastikan siswa dimasukkan ke kelas, lalu kembali ke
            halaman ini untuk membuat jadwal.
          </InfoBanner>
        )}
        <form onSubmit={(event) => void handleCreateSchedule(event)} className="mt-3 grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Kelas">
            <SelectInput value={classId} onChange={(event) => setClassId(event.target.value)}>
              <option value="">Pilih kelas</option>
              {(data?.classes ?? []).map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Jam mulai (WIB)">
            <TextInput type="time" value={expectedAt} onChange={(event) => setExpectedAt(event.target.value)} required />
          </Field>
          <Field label="Batas terlambat" hint="Opsional; kosongkan bila tidak ada batas.">
            <TextInput
              type="time"
              value={lateThresholdAt}
              min={expectedAt}
              onChange={(event) => setLateThresholdAt(event.target.value)}
            />
          </Field>
          <div className="flex items-end">
            <Button type="submit" loading={saving} disabled={!activeYear}>
              Simpan jadwal
            </Button>
          </div>
        </form>
      </Card>

      {loading && <LoadingState />}
      {!loading && data && (
        <div className="space-y-5">
          <SummaryPanel>
            <StorageBar
              label="Presensi sesi ini"
              segments={
                [
                { label: 'Tepat waktu', value: data.records.length - data.records.filter((i) => i.status === 'late').length, color: '#1e4fd6' },
                { label: 'Terlambat', value: data.records.filter((i) => i.status === 'late').length, color: '#d97706' },
                ]
              }
            />
            <SummaryRows
              rows={
                [
                { label: 'Jadwal sesi ini', value: relevantSchedules.length },
                { label: 'Catatan terekam', value: data.records.length },
                ]
              }
            />
          </SummaryPanel>

          <Card>
            <h2 className="mb-3 font-semibold text-slate-900">Jadwal hari ini</h2>
            {relevantSchedules.length === 0 ? (
              <EmptyState
                title="Belum ada jadwal untuk tanggal ini"
                description="Isi tahun pelajaran dan kelas, lalu buat jadwal lewat formulir di atas."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Kelas</th>
                      <th className="py-2">Jam</th>
                      <th className="py-2">Batas terlambat</th>
                      <th className="py-2">Status jadwal</th>
                      <th className="py-2">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {relevantSchedules.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 font-medium">{data.classes.find((itemClass) => itemClass.id === item.class_id)?.name ?? '-'}</td>
                        <td className="py-2">{item.expected_at} WIB</td>
                        <td className="py-2">{item.late_threshold_at ? `${item.late_threshold_at} WIB` : '-'}</td>
                        <td className="py-2"><Badge tone={item.is_active ? 'success' : 'neutral'}>{item.is_active ? 'Aktif' : 'Nonaktif'}</Badge></td>
                        <td className="py-2">
                          <Button variant="ghost" onClick={() => void handleDeleteSchedule(item.id)}>Hapus</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold text-slate-900">Catatan presensi</h2>
            {data.records.length === 0 ? (
              <EmptyState
                title="Belum ada catatan"
                description="Catatan masuk setelah kartu dipindai di halaman ini atau oleh guru, lalu tersimpan di database."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Siswa</th>
                      <th className="py-2">Waktu</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Sumber</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.records.map((record) => (
                      <tr key={record.id}>
                        <td className="py-2 font-medium">{data.students.find((student) => student.id === record.student_id)?.full_name ?? '-'}</td>
                        <td className="py-2">{formatTimeJakarta(record.recorded_at)}</td>
                        <td className="py-2"><Badge tone={record.status === 'late' ? 'warning' : 'success'}>{statusLabel(record.status)}</Badge></td>
                        <td className="py-2">{record.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
