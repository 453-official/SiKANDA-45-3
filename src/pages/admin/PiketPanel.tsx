import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRightLeft, Printer, Sparkles, Trash2, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingState,
  SelectInput,
  TextInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { useSchoolSettings } from '../../hooks/useSchoolSettings';
import {
  deleteClassDutyEntry,
  deleteTeacherDutyEntry,
  getAcademicYears,
  getClassDutyEntries,
  getTeacherDutyEntries,
  getTimeSlots,
  insertClassDutyEntries,
  insertTeacherDutyEntries,
  updateTeacherDutyEntry
} from '../../lib/api';
import {
  countTeacherDuty,
  effectiveWeekdays,
  jakartaWeekday,
  planClassDuty,
  planTeacherDuty,
  validateDutySwap
} from '../../lib/duty';
import { WEEKDAY_LABELS } from '../../lib/timetable';
import { errorMessage } from '../../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import type { ClassDutyEntry, ClassRow, Profile, Student, TeacherDutyEntry } from '../../lib/types';

interface Props {
  yearId: string;
  classes: ClassRow[];
  teachers: Profile[];
  students: Student[];
}

type PrintTarget = { kind: 'guru' } | { kind: 'kelas'; classId: string } | null;

export function PiketPanel({ yearId, classes, teachers, students }: Props) {
  const canWrite = useAdminModuleWrite('kurikulum');
  const { settings, schoolName } = useSchoolSettings();
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [teacherDuty, classDuty, slots, years] = await Promise.all([
      getTeacherDutyEntries(),
      getClassDutyEntries(),
      getTimeSlots(),
      getAcademicYears()
    ]);
    return { teacherDuty, classDuty, slots, years };
  }, []);

  const today = todayInJakarta();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(() => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [perDay, setPerDay] = useState('2');
  const [role, setRole] = useState('Piket');
  const [classId, setClassId] = useState('');
  const [classPerDay, setClassPerDay] = useState('2');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [swapA, setSwapA] = useState('');
  const [swapB, setSwapB] = useState('');
  const [printTarget, setPrintTarget] = useState<PrintTarget>(null);

  const yearTeacherDuty = useMemo(
    () => (data?.teacherDuty ?? []).filter((e) => e.academic_year_id === yearId),
    [data, yearId]
  );
  const yearClassDuty = useMemo(
    () => (data?.classDuty ?? []).filter((e) => e.academic_year_id === yearId),
    [data, yearId]
  );
  const yearClasses = useMemo(
    () =>
      classes
        .filter((c) => c.academic_year_id === yearId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [classes, yearId]
  );
  const effectiveDays = useMemo(
    () =>
      effectiveWeekdays(
        (data?.slots ?? []).filter((s) => s.academic_year_id === yearId).map((s) => s.day_of_week)
      ),
    [data, yearId]
  );
  const counts = useMemo(() => countTeacherDuty(yearTeacherDuty), [yearTeacherDuty]);
  const maxCount = Math.max(0, ...counts.values());
  const yearName = data?.years.find((y) => y.id === yearId)?.name ?? '';

  useEffect(() => {
    if (!classId && yearClasses[0]) setClassId(yearClasses[0].id);
    if (classId && !yearClasses.some((c) => c.id === classId)) setClassId(yearClasses[0]?.id ?? '');
  }, [yearClasses, classId]);

  useEffect(() => {
    if (!printTarget) return;
    const close = () => setPrintTarget(null);
    window.addEventListener('afterprint', close);
    const timer = window.setTimeout(() => window.print(), 300);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', close);
    };
  }, [printTarget]);

  const teacherName = (id: string) => teachers.find((t) => t.id === id)?.full_name ?? 'Guru?';
  const className = (id: string) => classes.find((c) => c.id === id)?.name ?? 'Kelas?';

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      if (ok) setNotice(ok);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const generateTeacherDuty = () =>
    run(async () => {
      if (effectiveDays.length === 0) {
        throw new Error('Belum ada slot waktu untuk tahun ini, sehingga hari efektif belum diketahui. Buat slot di tab Jadwal Pelajaran dulu.');
      }
      const plan = planTeacherDuty({
        academicYearId: yearId,
        from,
        to,
        effectiveDays,
        teachers,
        existing: yearTeacherDuty,
        perDay: Math.max(1, Number(perDay) || 1),
        role
      });
      if (plan.length === 0) {
        setNotice('Roster piket untuk rentang itu sudah terisi atau tidak ada hari efektif di dalamnya.');
        return;
      }
      const count = await insertTeacherDutyEntries(plan);
      setNotice(`${count} jadwal piket guru dibuat untuk ${formatDisplayDate(from)} s.d. ${formatDisplayDate(to)}.`);
    });

  const generateClassDuty = () =>
    run(async () => {
      if (!classId) throw new Error('Pilih kelas terlebih dahulu.');
      if (effectiveDays.length === 0) {
        throw new Error('Belum ada slot waktu untuk tahun ini, sehingga hari efektif belum diketahui.');
      }
      const plan = planClassDuty({
        academicYearId: yearId,
        classId,
        from,
        to,
        effectiveDays,
        students,
        existing: yearClassDuty,
        perDay: Math.max(1, Number(classPerDay) || 1)
      });
      if (plan.length === 0) {
        setNotice('Tidak ada siswa aktif untuk dibuatkan roster, atau rentangnya sudah terisi.');
        return;
      }
      const count = await insertClassDutyEntries(plan);
      setNotice(`${count} jadwal piket kelas ${className(classId)} dibuat.`);
    });

  const swapDuty = () =>
    run(async () => {
      const a = yearTeacherDuty.find((e) => e.id === swapA);
      const b = yearTeacherDuty.find((e) => e.id === swapB);
      if (!a || !b) throw new Error('Pilih dua jadwal piket yang akan ditukar.');
      const invalid = validateDutySwap(a, b, yearTeacherDuty);
      if (invalid) throw new Error(invalid);
      await updateTeacherDutyEntry(a.id, { teacher_id: b.teacher_id });
      await updateTeacherDutyEntry(b.id, { teacher_id: a.teacher_id });
      setNotice(`Piket ${formatDisplayDate(a.duty_date)} (${teacherName(a.teacher_id)}) ditukar dengan ${formatDisplayDate(b.duty_date)} (${teacherName(b.teacher_id)}).`);
    }, undefined);

  const groupedTeacher = useMemo(() => {
    const map = new Map<string, TeacherDutyEntry[]>();
    for (const e of yearTeacherDuty) map.set(e.duty_date, [...(map.get(e.duty_date) ?? []), e]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [yearTeacherDuty]);

  const groupedClass = useMemo(() => {
    const map = new Map<string, ClassDutyEntry[]>();
    for (const e of yearClassDuty.filter((x) => x.class_id === classId)) {
      map.set(e.duty_date, [...(map.get(e.duty_date) ?? []), e]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [yearClassDuty, classId]);

  const printTeacherRows = groupedTeacher;
  const printClassRows = groupedClass;

  if (loading) return <LoadingState label="Memuat jadwal piket…" />;
  if (!data) return null;

  const letterhead = (
    <>
      <p style={{ fontWeight: 600, letterSpacing: '0.12em', fontSize: '9pt', textTransform: 'uppercase', textAlign: 'center' }}>Sekolah Menengah Pertama</p>
      <p style={{ fontWeight: 800, fontSize: '15pt', textTransform: 'uppercase', textAlign: 'center' }}>{schoolName}</p>
      <p style={{ fontSize: '9pt', textAlign: 'center' }}>{settings?.address ?? ''}</p>
    </>
  );

  return (
    <div className="space-y-4">
      <ErrorBanner message={error ?? actionError} />
      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Users className="h-5 w-5 text-brand-700" aria-hidden /> Piket guru
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Roster harian merata pada hari efektif (dari slot waktu): guru yang paling jarang piket dipilih lebih dulu.
              Hari efektif tahun ini: {effectiveDays.length > 0 ? effectiveDays.map((d) => WEEKDAY_LABELS[d]).join(', ') : 'belum ada slot waktu'}.
            </p>
          </div>
          <Button variant="secondary" disabled={yearTeacherDuty.length === 0} onClick={() => setPrintTarget({ kind: 'guru' })}>
            <Printer className="h-4 w-4" aria-hidden /> Cetak daftar piket guru
          </Button>
        </div>

        {canWrite && (
          <div className="mt-4 grid gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Dari tanggal">
              <TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Sampai tanggal">
              <TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Field label="Guru per hari">
              <TextInput type="number" min={1} max={10} value={perDay} onChange={(e) => setPerDay(e.target.value)} />
            </Field>
            <Field label="Peran">
              <TextInput value={role} onChange={(e) => setRole(e.target.value)} placeholder="Piket" />
            </Field>
            <div className="flex items-end">
              <Button loading={busy} className="w-full" onClick={() => void generateTeacherDuty()}>
                <Sparkles className="h-4 w-4" aria-hidden /> Buat roster piket
              </Button>
            </div>
          </div>
        )}

        {teachers.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {teachers.map((t) => (
              <Badge key={t.id} tone={(counts.get(t.id) ?? 0) >= maxCount && maxCount > 0 ? 'info' : 'neutral'}>
                {t.full_name}: {counts.get(t.id) ?? 0}× piket
              </Badge>
            ))}
          </div>
        )}

        {yearTeacherDuty.length === 0 ? (
          <EmptyState title="Belum ada piket guru" description="Buat roster untuk rentang tanggal di atas." />
        ) : (
          <>
            <div className="mt-4 space-y-3">
              {groupedTeacher.map(([date, rows]) => (
                <div key={date} className="rounded-2xl border border-slate-200 p-3">
                  <p className="text-sm font-bold text-slate-800">
                    {WEEKDAY_LABELS[jakartaWeekday(date)]}, {formatDisplayDate(date)}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {rows.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span>
                          <strong>{teacherName(e.teacher_id)}</strong> <span className="text-slate-500">· {e.role}</span>
                        </span>
                        {canWrite && (
                          <span className="flex items-center gap-1">
                            <SelectInput
                              aria-label={`Ganti guru piket ${formatDisplayDate(date)}`}
                              value={e.teacher_id}
                              className="min-h-8 py-1 text-xs"
                              onChange={(ev) =>
                                void run(async () => {
                                  await updateTeacherDutyEntry(e.id, { teacher_id: ev.target.value });
                                  setNotice('Guru piket diganti.');
                                })
                              }
                            >
                              {teachers.map((t) => (
                                <option key={t.id} value={t.id}>{t.full_name}</option>
                              ))}
                            </SelectInput>
                            <button
                              type="button"
                              aria-label="Hapus jadwal piket"
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                              onClick={() =>
                                window.confirm(`Hapus piket ${teacherName(e.teacher_id)} pada ${formatDisplayDate(date)}?`) &&
                                void run(async () => {
                                  await deleteTeacherDutyEntry(e.id);
                                  setNotice('Jadwal piket dihapus.');
                                })
                              }
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {canWrite && (
              <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-brand-100 bg-brand-50/60 p-3 lg:flex-row lg:items-end">
                <Field label="Piket yang ditukar (pertama)">
                  <SelectInput value={swapA} onChange={(e) => setSwapA(e.target.value)}>
                    <option value="">Pilih jadwal…</option>
                    {yearTeacherDuty.map((e) => (
                      <option key={e.id} value={e.id}>{formatDisplayDate(e.duty_date)} — {teacherName(e.teacher_id)}</option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="dengan (kedua)">
                  <SelectInput value={swapB} onChange={(e) => setSwapB(e.target.value)}>
                    <option value="">Pilih jadwal…</option>
                    {yearTeacherDuty.map((e) => (
                      <option key={e.id} value={e.id}>{formatDisplayDate(e.duty_date)} — {teacherName(e.teacher_id)}</option>
                    ))}
                  </SelectInput>
                </Field>
                <Button variant="secondary" loading={busy} disabled={!swapA || !swapB} onClick={() => void swapDuty()}>
                  <ArrowRightLeft className="h-4 w-4" aria-hidden /> Tukar piket
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Piket kelas / siswa</h2>
            <p className="mt-1 text-sm text-slate-500">
              Daftar piket kebersihan per kelas per hari, bergilir menurut nomor absen (abjad nama siswa aktif).
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Kelas">
              <SelectInput value={classId} onChange={(e) => setClassId(e.target.value)} className="min-w-36">
                {yearClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </SelectInput>
            </Field>
            <Button variant="secondary" disabled={!classId || groupedClass.length === 0} onClick={() => setPrintTarget({ kind: 'kelas', classId })}>
              <Printer className="h-4 w-4" aria-hidden /> Cetak piket kelas ini
            </Button>
          </div>
        </div>

        {canWrite && (
          <div className="mt-4 grid gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Siswa per hari">
              <TextInput type="number" min={1} max={15} value={classPerDay} onChange={(e) => setClassPerDay(e.target.value)} />
            </Field>
            <p className="self-end text-xs text-slate-500">
              Rentang tanggal mengikuti isian roster piket guru di atas ({formatDisplayDate(from)} s.d. {formatDisplayDate(to)}).
            </p>
            <div className="flex items-end sm:col-span-2">
              <Button loading={busy} className="w-full sm:w-auto" onClick={() => void generateClassDuty()}>
                <Sparkles className="h-4 w-4" aria-hidden /> Buat roster piket kelas
              </Button>
            </div>
          </div>
        )}

        {groupedClass.length === 0 ? (
          <EmptyState title="Belum ada piket kelas" description="Buat roster piket untuk kelas terpilih pada rentang tanggal di atas." />
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {groupedClass.map(([date, rows]) => (
              <div key={date} className="rounded-2xl border border-slate-200 p-3">
                <p className="text-sm font-bold text-slate-800">
                  {WEEKDAY_LABELS[jakartaWeekday(date)]}, {formatDisplayDate(date)}
                </p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {rows.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2">
                      <span>{e.student_name}</span>
                      {canWrite && (
                        <button
                          type="button"
                          aria-label={`Hapus piket ${e.student_name}`}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                          onClick={() =>
                            window.confirm(`Hapus piket ${e.student_name} pada ${formatDisplayDate(date)}?`) &&
                            void run(async () => {
                              await deleteClassDutyEntry(e.id);
                              setNotice('Piket kelas dihapus.');
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      {printTarget &&
        createPortal(
          <div className="print-sheet-root">
            <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>
            <div
              className="print-page"
              style={{
                boxSizing: 'border-box',
                width: '186mm',
                padding: '4mm',
                background: '#fff',
                color: '#111',
                fontFamily: "'Times New Roman', Times, serif",
                fontSize: '11pt',
                lineHeight: 1.4
              }}
            >
              <div style={{ borderBottom: '2px double #111', paddingBottom: '2mm' }}>{letterhead}</div>
              {printTarget.kind === 'guru' && (
                <>
                  <p style={{ textAlign: 'center', fontWeight: 700, fontSize: '13pt', marginTop: '4mm' }}>
                    DAFTAR PIKET GURU — TAHUN PELAJARAN {yearName}
                  </p>
                  <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: '3mm', fontSize: '10.5pt' }}>
                    <thead>
                      <tr>
                        <th style={th}>No</th>
                        <th style={th}>Hari / Tanggal</th>
                        <th style={th}>Nama Guru</th>
                        <th style={th}>Peran</th>
                        <th style={th}>Tanda Tangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {printTeacherRows.flatMap(([, rows]) => rows).map((e, i) => (
                        <tr key={e.id}>
                          <td style={td}>{i + 1}</td>
                          <td style={td}>{WEEKDAY_LABELS[jakartaWeekday(e.duty_date)]}, {formatDisplayDate(e.duty_date)}</td>
                          <td style={td}>{teacherName(e.teacher_id)}</td>
                          <td style={td}>{e.role}</td>
                          <td style={td}>&nbsp;</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              {printTarget.kind === 'kelas' && (
                <>
                  <p style={{ textAlign: 'center', fontWeight: 700, fontSize: '13pt', marginTop: '4mm' }}>
                    DAFTAR PIKET KELAS {className(printTarget.classId)} — TAHUN PELAJARAN {yearName}
                  </p>
                  <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: '3mm', fontSize: '10.5pt' }}>
                    <thead>
                      <tr>
                        <th style={th}>No</th>
                        <th style={th}>Hari / Tanggal</th>
                        <th style={th}>Nama Siswa</th>
                        <th style={th}>Sudah Piket (✓)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {printClassRows.flatMap(([, rows]) => rows).map((e, i) => (
                        <tr key={e.id}>
                          <td style={td}>{i + 1}</td>
                          <td style={td}>{WEEKDAY_LABELS[jakartaWeekday(e.duty_date)]}, {formatDisplayDate(e.duty_date)}</td>
                          <td style={td}>{e.student_name}</td>
                          <td style={td}>&nbsp;</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              <p style={{ marginTop: '6mm', fontSize: '9pt' }}>Diterbitkan dari SiKANDA 45-3 · Tahun pelajaran {yearName}</p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const th: React.CSSProperties = { border: '0.3mm solid #888', padding: '1.2mm', textAlign: 'left', background: '#e8e8e8' };
const td: React.CSSProperties = { border: '0.3mm solid #bbb', padding: '1.2mm 1.5mm' };
