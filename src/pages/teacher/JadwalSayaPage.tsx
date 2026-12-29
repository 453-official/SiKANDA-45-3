import { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { Card, EmptyState, PageHeader } from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAuth } from '../../hooks/useAuth';
import { getAcademicYears, getClasses, getSubjects, getTeacherConstraints, getTeacherDutyEntries, getTimeSlots, getTimetableEntries } from '../../lib/api';
import { formatDisplayDate } from '../../lib/time';
import { WEEKDAY_LABELS, isKbmSlot, teacherConstraintLabel } from '../../lib/timetable';

/**
 * Jadwal mengajar milik guru yang sedang masuk. RLS membatasi timetable_entries
 * pada baris dengan teacher_id = pengguna untuk guru biasa; halaman ini juga
 * menyaring ulang di sisi klien sebagai pengaman kedua.
 */
export function JadwalSayaPage() {
  const { profile } = useAuth();
  const { data, loading, error } = useAsyncData(async () => {
    const [slots, entries, classes, subjects, years, constraints, duty] = await Promise.all([
      getTimeSlots(),
      getTimetableEntries(),
      getClasses(),
      getSubjects(),
      getAcademicYears(),
      getTeacherConstraints().catch(() => [] as Awaited<ReturnType<typeof getTeacherConstraints>>),
      getTeacherDutyEntries().catch(() => [] as Awaited<ReturnType<typeof getTeacherDutyEntries>>)
    ]);
    return { slots, entries, classes, subjects, years, constraints, duty };
  }, []);

  const activeYearId = useMemo(() => {
    if (!data) return '';
    const withEntries = new Set(data.entries.map((e) => e.academic_year_id));
    return (
      data.years.find((y) => y.is_active && withEntries.has(y.id))?.id ??
      data.years.find((y) => withEntries.has(y.id))?.id ??
      data.years.find((y) => y.is_active)?.id ??
      data.years[0]?.id ??
      ''
    );
  }, [data]);

  const myEntries = useMemo(() => {
    if (!data || !profile || !activeYearId) return [];
    const slotsById = new Map(data.slots.map((s) => [s.id, s]));
    return data.entries
      .filter((e) => e.academic_year_id === activeYearId && e.teacher_id === profile.id)
      .map((entry) => ({ entry, slot: slotsById.get(entry.time_slot_id) }))
      .filter((row): row is { entry: (typeof data.entries)[number]; slot: (typeof data.slots)[number] } =>
        Boolean(row.slot)
      )
      .sort((a, b) => a.slot.day_of_week - b.slot.day_of_week || a.slot.period_number - b.slot.period_number);
  }, [data, profile, activeYearId]);

  const days = useMemo(
    () => [...new Set(myEntries.map((r) => r.slot.day_of_week))].sort((a, b) => a - b),
    [myEntries]
  );

  const yearName = data?.years.find((y) => y.id === activeYearId)?.name ?? '-';
  const myConstraints = (data?.constraints ?? []).filter(
    (c) => c.academic_year_id === activeYearId && c.teacher_id === profile?.id
  );

  return (
    <>
      <PageHeader
        title="Jadwal Saya"
        subtitle={`Jadwal mengajar minggu ini · Tahun pelajaran ${yearName} · ${myEntries.length} JP terjadwal`}
      />
      {error && (
        <div role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
          Gagal memuat jadwal: {error}
        </div>
      )}
      {loading && <p className="text-sm text-slate-500">Memuat jadwal…</p>}
      {!loading && data && (
        <div className="space-y-4">
          {myEntries.length === 0 ? (
            <EmptyState
              title="Belum ada jadwal mengajar"
              description="Waka Kurikulum belum menjadwalkan jam mengajar untuk Anda pada tahun pelajaran ini."
            />
          ) : (
            days.map((day) => (
              <Card key={day}>
                <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                  <CalendarDays className="h-5 w-5 text-brand-700" aria-hidden /> {WEEKDAY_LABELS[day]}
                </h2>
                <ul className="mt-3 space-y-2">
                  {myEntries
                    .filter((r) => r.slot.day_of_week === day)
                    .map(({ entry, slot }) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      >
                        <span>
                          <strong>
                            Jam ke-{slot.period_number} · {slot.starts_at.slice(0, 5)}–{slot.ends_at.slice(0, 5)}
                          </strong>{' '}
                          — {data.subjects.find((s) => s.id === entry.subject_id)?.name ?? 'Mata pelajaran'}
                        </span>
                        <span className="text-slate-600">
                          Kelas {data.classes.find((c) => c.id === entry.class_id)?.name ?? '?'}
                          {!isKbmSlot(slot) ? ` · ${slot.label}` : ''}
                        </span>
                      </li>
                    ))}
                </ul>
              </Card>
            ))
          )}
          {(data.duty ?? []).filter((d) => d.teacher_id === profile?.id && d.academic_year_id === activeYearId).length > 0 && (
            <Card>
              <h2 className="font-semibold text-slate-900">Piket saya</h2>
              <ul className="mt-2 space-y-1.5 text-sm">
                {(data.duty ?? [])
                  .filter((d) => d.teacher_id === profile?.id && d.academic_year_id === activeYearId)
                  .sort((a, b) => a.duty_date.localeCompare(b.duty_date))
                  .map((d) => (
                    <li key={d.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2">
                      <span>{formatDisplayDate(d.duty_date)}</span>
                      <span className="text-slate-600">{d.role}{d.note ? ` · ${d.note}` : ''}</span>
                    </li>
                  ))}
              </ul>
            </Card>
          )}
          {myConstraints.length > 0 && (
            <Card>
              <h2 className="font-semibold text-slate-900">Kendala jadwal Anda</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                {myConstraints.map((c) => (
                  <li key={c.id}>{teacherConstraintLabel(c)}</li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
