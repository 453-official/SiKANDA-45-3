import { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingState,
  SelectInput,
  StorageBar, SummaryRows, SummaryPanel
} from './ui';
import { useAsyncData } from '../hooks/useAsyncData';
import {
  getActivities,
  getActivityAttendanceAll,
  getActivityParticipants,
  getClasses,
  getStudents
} from '../lib/api';
import {
  DEFAULT_ACTIVITY_STATUSES,
  normalizeAttendanceConfig
} from '../lib/attendanceConfig';
import { groupDisplayLabel } from '../lib/groups';
import {
  activityRecapLongRows,
  activityRecapMatrixRows,
  activityRecapSummaryRows,
  activityStatusLabel,
  buildActivityRecap
} from '../lib/activityRecap';
import { archiveToDriveInBackground } from '../lib/googleDrive';
import { datedDriveFileName, recapFolderFor } from '../lib/driveTaxonomy';
import { errorMessage } from '../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../lib/time';
import type { ActivityAttendance, ActivityParticipant, Student } from '../lib/types';

/**
 * Rekap presensi kegiatan mandiri: pilih kegiatan, lihat ringkasan status,
 * per tanggal, per kelompok, dan matriks peserta × tanggal, lalu unduh Excel
 * (3 sheet) yang salinannya terarsip ke Drive.
 */
export function ActivityRecapPanel({ initialActivityId = '' }: { initialActivityId?: string }) {
  const { data, loading, error } = useAsyncData(async () => {
    const [activities, students, classes] = await Promise.all([
      getActivities(),
      getStudents(),
      getClasses()
    ]);
    return { activities, students, classes };
  }, []);

  const [activityId, setActivityId] = useState(initialActivityId);
  const [participants, setParticipants] = useState<ActivityParticipant[]>([]);
  const [recapRows, setRecapRows] = useState<ActivityAttendance[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [recapError, setRecapError] = useState<string | null>(null);
  const [recapTick, setRecapTick] = useState(0);
  const [recapExportBusy, setRecapExportBusy] = useState(false);

  useEffect(() => {
    if (initialActivityId) setActivityId(initialActivityId);
  }, [initialActivityId]);

  const activity = data?.activities.find((item) => item.id === activityId) ?? null;

  useEffect(() => {
    if (!activity) {
      setParticipants([]);
      setRecapRows([]);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setRecapError(null);
    Promise.all([getActivityParticipants(activity.id), getActivityAttendanceAll(activity.id)])
      .then(([participantRows, attendanceRows]) => {
        if (cancelled) return;
        setParticipants(participantRows);
        setRecapRows(attendanceRows);
      })
      .catch((caught) => {
        if (!cancelled) setRecapError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activity, recapTick]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    data?.students.forEach((student) => map.set(student.id, student));
    return map;
  }, [data?.students]);

  const participantName = (item: ActivityParticipant): string =>
    item.student_id ? studentById.get(item.student_id)?.full_name ?? 'Siswa' : item.external_name ?? 'Peserta';
  const participantOrigin = (item: ActivityParticipant): string => {
    if (!item.student_id) return item.external_origin;
    const student = studentById.get(item.student_id);
    return data?.classes.find((kelas) => kelas.id === student?.class_id)?.name ?? '';
  };

  const config = useMemo(
    () => normalizeAttendanceConfig(activity?.attendance_config),
    [activity?.attendance_config]
  );
  const statuses = useMemo(() => config.statuses ?? DEFAULT_ACTIVITY_STATUSES, [config]);
  const fields = useMemo(() => config.fields ?? [], [config]);

  const recapParticipantInfos = useMemo(
    () =>
      participants.map((item) => ({
        id: item.id,
        participantNumber: item.participant_number,
        name: participantName(item),
        origin: participantOrigin(item),
        groupName: item.group_name
      })),
    // participantName/Origin membaca studentById & classes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [participants, studentById, data?.classes]
  );

  const recap = useMemo(
    () =>
      buildActivityRecap({
        participants: recapParticipantInfos,
        rows: recapRows,
        statuses,
        fields
      }),
    [recapParticipantInfos, recapRows, statuses, fields]
  );

  const exportRecapExcel = async () => {
    if (!activity || recapExportBusy) return;
    setRecapExportBusy(true);
    setRecapError(null);
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet(activityRecapSummaryRows(recap, activity.name, activity.code)),
        'Ringkasan'
      );
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet(activityRecapMatrixRows(recap)),
        'Detail per Peserta'
      );
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet(activityRecapLongRows(recap)),
        'Detail per Tanggal'
      );
      const today = todayInJakarta();
      const firstDate = recap.dates[0] ?? today;
      const lastDate = recap.dates[recap.dates.length - 1] ?? today;
      const safeCode = activity.code.replace(/[^\w-]+/g, '-') || 'kegiatan';
      const fileName = `rekap-kegiatan-${safeCode}-${firstDate}-sd-${lastDate}.xlsx`;
      const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as unknown as ArrayBuffer;
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(url);
      archiveToDriveInBackground(blob, recapFolderFor(firstDate), datedDriveFileName(firstDate, fileName));
    } catch (caught) {
      setRecapError(errorMessage(caught));
    } finally {
      setRecapExportBusy(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">Rekap Presensi Kegiatan</h2>
          <p className="mt-1 text-sm text-slate-500">
            {activity ? (
              <>
                {activity.name} · seluruh tanggal tercatat ({recap.dates.length} tanggal)
                {recap.dates.length > 0
                  ? ` · ${formatDisplayDate(recap.dates[0])} s.d. ${formatDisplayDate(recap.dates[recap.dates.length - 1])}`
                  : ''}
              </>
            ) : (
              'Pilih kegiatan untuk melihat rekap seluruh tanggal.'
            )}
          </p>
        </div>
        <Button
          onClick={() => void exportRecapExcel()}
          loading={recapExportBusy}
          disabled={!activity || recap.totalRows === 0}
        >
          <Download className="h-4 w-4" /> Unduh Excel Rekap
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1 sm:max-w-md">
          <Field label="Kegiatan">
            <SelectInput value={activityId} onChange={(event) => setActivityId(event.target.value)}>
              <option value="">– Pilih kegiatan –</option>
              {(data?.activities ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.kind}
                </option>
              ))}
            </SelectInput>
          </Field>
        </div>
        <Button
          variant="secondary"
          onClick={() => setRecapTick((value) => value + 1)}
          disabled={!activity || detailLoading}
        >
          <RefreshCw className="h-4 w-4" /> Muat ulang
        </Button>
      </div>

      <ErrorBanner message={error} />
      <ErrorBanner message={recapError} />
      {loading || detailLoading ? (
        <LoadingState label="Memuat rekap…" />
      ) : !activity ? (
        <EmptyState
          title="Belum ada kegiatan dipilih"
          description="Pilih kegiatan di atas untuk melihat rekap presensinya."
        />
      ) : recap.totalRows === 0 ? (
        <EmptyState
          title="Belum ada catatan presensi"
          description="Rekap akan terisi setelah presensi peserta disimpan untuk kegiatan ini."
        />
      ) : (
        <div className="mt-4 space-y-5">
          <SummaryPanel>
            <StorageBar
              label="Pengisian presensi"
              segments={
                [
                { label: 'Terisi', value: recap.filledCells, color: '#1e4fd6' },
                { label: 'Belum dicatat', value: Math.max(0, recap.expectedCells - recap.filledCells), color: '#d97706' },
                ]
              }
            />
            <SummaryRows
              rows={
                [
                { label: 'Total peserta', value: recap.totalParticipants },
                { label: 'Tanggal tercatat', value: recap.dates.length },
                ]
              }
            />
          </SummaryPanel>

          <div>
            <h3 className="text-sm font-bold text-slate-800">Per status (seluruh tanggal)</h3>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {recap.perStatus.map((item) => (
                <div key={item.value} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <strong className="tabular-nums">
                    {item.count} <span className="font-normal text-slate-400">({item.percent}%)</span>
                  </strong>
                </div>
              ))}
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                <span className="font-medium text-slate-700">Belum dicatat</span>
                <strong className="tabular-nums">
                  {recap.expectedCells - recap.filledCells}{' '}
                  <span className="font-normal text-slate-400">
                    ({recap.expectedCells > 0
                      ? Math.round(((recap.expectedCells - recap.filledCells) / recap.expectedCells) * 1000) / 10
                      : 0}
                    %)
                  </span>
                </strong>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-800">Per tanggal</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Tanggal</th>
                    <th className="py-2">Terisi</th>
                    <th className="py-2">Belum</th>
                    {recap.perStatus.map((item) => (
                      <th key={item.value} className="py-2">{item.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recap.perDate.map((row) => (
                    <tr key={row.date}>
                      <td className="py-2 font-medium">{formatDisplayDate(row.date)}</td>
                      <td className="py-2 tabular-nums">{row.filled} peserta</td>
                      <td className="py-2 tabular-nums">{row.empty} peserta</td>
                      {recap.perStatus.map((item) => (
                        <td key={item.value} className="py-2 tabular-nums">{row.counts[item.value] ?? 0}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-800">Per kelompok</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Kelompok</th>
                    <th className="py-2">Peserta</th>
                    <th className="py-2">Terisi</th>
                    <th className="py-2">Belum</th>
                    {recap.perStatus.map((item) => (
                      <th key={item.value} className="py-2">{item.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recap.perGroup.map((group) => (
                    <tr key={group.key}>
                      <td className="py-2 font-medium">{groupDisplayLabel(group.name)}</td>
                      <td className="py-2 tabular-nums">{group.participantCount} peserta</td>
                      <td className="py-2 tabular-nums">{group.filled}</td>
                      <td className="py-2 tabular-nums">{group.empty}</td>
                      {recap.perStatus.map((item) => (
                        <td key={item.value} className="py-2 tabular-nums">{group.counts[item.value] ?? 0}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-800">Detail peserta × tanggal</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">No. peserta</th>
                    <th className="py-2">Nama</th>
                    <th className="py-2">Asal</th>
                    <th className="py-2">Kelompok</th>
                    {recap.dates.map((day) => (
                      <th key={day} className="py-2" title={formatDisplayDate(day)}>
                        {day.slice(8, 10)}/{day.slice(5, 7)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recap.participantInfos.map((participant) => (
                    <tr key={participant.id}>
                      <td className="py-2 font-mono text-xs font-semibold">{participant.participantNumber}</td>
                      <td className="py-2 font-medium">{participant.name}</td>
                      <td className="py-2">{participant.origin || '–'}</td>
                      <td className="py-2">{groupDisplayLabel(participant.groupName)}</td>
                      {recap.dates.map((day) => {
                        const value = recap.statusByParticipantDate.get(participant.id)?.get(day) ?? '';
                        return (
                          <td key={day} className="py-2">
                            {value ? activityStatusLabel(recap, value) : <span className="text-slate-300">–</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Kolom tambahan per peserta ada di sheet “Detail per Tanggal” pada file Excel.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}
