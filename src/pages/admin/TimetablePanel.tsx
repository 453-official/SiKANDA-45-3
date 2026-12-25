import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CalendarDays, Clock3, Download, Pencil, Printer, Sparkles, Trash2, Upload, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingState,
  Modal,
  SelectInput,
  StorageBar, SummaryRows, SummaryPanel,
  TextInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { useSchoolSettings } from '../../hooks/useSchoolSettings';
import {
  createTeacherConstraint,
  createTimeSlot,
  createTimetableEntry,
  deleteTeacherConstraint,
  deleteTimeSlot,
  deleteTimetableEntriesForYear,
  deleteTimetableEntry,
  getAcademicYears,
  getTeacherConstraints,
  getTimeSlots,
  getTimetableEntries,
  insertTimeSlots,
  insertTimetableEntries,
  updateTimeSlot,
  updateTimetableEntry
} from '../../lib/api';
import {
  SCHOOL_DAYS,
  TEACHER_CONSTRAINT_LABELS,
  WEEKDAY_LABELS,
  buildTimetableRequirements,
  daysWithSlots,
  detectTimetableConflicts,
  generateTimetable,
  groupSlotsByDay,
  isKbmSlot,
  jpProgress,
  parseTimetableImportRows,
  planDefaultSlots,
  slotKindLabel,
  slotLabel,
  teacherConstraintLabel,
  timetableJpRows,
  timetableLongRows,
  timetableSlotRows,
  validatePlacement,
  validateTeacherConstraint,
  validateTimeSlot
} from '../../lib/timetable';
import { schoolLevelLabel, splitPostalCode } from '../../lib/siasDocuments';
import { errorMessage } from '../../lib/supabase';
import type {
  ClassRow,
  CurriculumEntry,
  Profile,
  Subject,
  TeacherConstraint,
  TeacherConstraintKind,
  TeachingAssignment,
  TimeSlot,
  TimeSlotKind,
  TimetableEntry
} from '../../lib/types';

interface Props {
  yearId: string;
  classes: ClassRow[];
  subjects: Subject[];
  teachers: Profile[];
  assignments: TeachingAssignment[];
  entries: CurriculumEntry[];
}

type PrintTarget =
  | { kind: 'kelas'; classId: string }
  | { kind: 'guru'; teacherId: string }
  | { kind: 'semua' }
  | null;

interface CellForm {
  slot: TimeSlot;
  existingId: string | null;
  subjectId: string;
  teacherId: string;
}

const KIND_OPTIONS: TimeSlotKind[] = ['kbm', 'upacara', 'istirahat', 'pembiasaan'];

function weekdayLabelText(day: number): string {
  return WEEKDAY_LABELS[day] ?? `Hari ${day}`;
}

export function TimetablePanel({ yearId, classes, subjects, teachers, assignments, entries }: Props) {
  const canWrite = useAdminModuleWrite('kurikulum');
  const { settings, schoolName, logoUrl } = useSchoolSettings();
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [slots, timetableEntries, constraints, years] = await Promise.all([
      getTimeSlots(),
      getTimetableEntries(),
      getTeacherConstraints(),
      getAcademicYears()
    ]);
    return { slots, timetableEntries, constraints, years };
  }, []);

  const [classId, setClassId] = useState('');
  const [printTeacherId, setPrintTeacherId] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [genReport, setGenReport] = useState<string[] | null>(null);
  const [genWarnings, setGenWarnings] = useState<string[]>([]);
  const [importReport, setImportReport] = useState<{ inserted: number; errors: string[] } | null>(null);
  const [editingSlot, setEditingSlot] = useState<TimeSlot | null>(null);
  const [editSlotForm, setEditSlotForm] = useState({ starts: '07:00', ends: '07:40', kind: 'kbm' as TimeSlotKind, label: '', isActive: true });
  const [editSlotError, setEditSlotError] = useState<string | null>(null);
  const [excelBusy, setExcelBusy] = useState(false);
  const [cellForm, setCellForm] = useState<CellForm | null>(null);
  const [cellError, setCellError] = useState<string | null>(null);
  const [printTarget, setPrintTarget] = useState<PrintTarget>(null);

  const [slotForm, setSlotForm] = useState({
    day: 1,
    period: 1,
    starts: '07:00',
    ends: '07:40',
    kind: 'kbm' as TimeSlotKind,
    label: ''
  });
  const [slotError, setSlotError] = useState<string | null>(null);
  const [constraintForm, setConstraintForm] = useState({
    teacherId: '',
    day: 0,
    kind: 'day_off' as TeacherConstraintKind,
    value: ''
  });
  const [constraintError, setConstraintError] = useState<string | null>(null);

  const yearClasses = useMemo(
    () =>
      classes
        .filter((c) => c.academic_year_id === yearId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [classes, yearId]
  );
  const yearSlots = useMemo(
    () => (data?.slots ?? []).filter((s) => s.academic_year_id === yearId),
    [data, yearId]
  );
  const yearEntries = useMemo(
    () => (data?.timetableEntries ?? []).filter((e) => e.academic_year_id === yearId),
    [data, yearId]
  );
  const yearConstraints = useMemo(
    () => (data?.constraints ?? []).filter((c) => c.academic_year_id === yearId),
    [data, yearId]
  );

  const requirements = useMemo(
    () =>
      buildTimetableRequirements({
        assignments,
        classes,
        subjects,
        entries,
        academicYearId: yearId
      }),
    [assignments, classes, subjects, entries, yearId]
  );

  const slotsById = useMemo(() => new Map(yearSlots.map((s) => [s.id, s])), [yearSlots]);
  const names = useMemo(
    () => ({
      className: (id: string) => classes.find((c) => c.id === id)?.name ?? 'Kelas?',
      subjectName: (id: string) => subjects.find((s) => s.id === id)?.name ?? 'Mapel?',
      teacherName: (id: string | null) =>
        teachers.find((t) => t.id === id)?.full_name ?? 'Guru?'
    }),
    [classes, subjects, teachers]
  );

  const conflicts = useMemo(
    () =>
      data
        ? detectTimetableConflicts(yearEntries, slotsById, {
            names,
            requirements,
            constraints: yearConstraints
          })
        : [],
    [data, yearEntries, slotsById, names, requirements, yearConstraints]
  );
  const progress = useMemo(() => jpProgress(requirements, yearEntries), [requirements, yearEntries]);
  const selectedClassProgress = useMemo(
    () => progress.filter((p) => p.requirement.classId === classId),
    [progress, classId]
  );

  useEffect(() => {
    if (!classId && yearClasses[0]) setClassId(yearClasses[0].id);
    if (classId && !yearClasses.some((c) => c.id === classId)) setClassId(yearClasses[0]?.id ?? '');
  }, [yearClasses, classId]);

  useEffect(() => {
    if (!printTeacherId && teachers[0]) setPrintTeacherId(teachers[0].id);
  }, [teachers, printTeacherId]);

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

  const selectedClass = yearClasses.find((c) => c.id === classId) ?? null;
  const days = daysWithSlots(yearSlots);
  const maxPeriod = yearSlots.reduce((max, s) => Math.max(max, s.period_number), 0);
  const kbmSlotCount = yearSlots.filter(isKbmSlot).length;
  const filledCount = yearEntries.length;
  const yearName =
    data?.years.find((y) => y.id === yearId)?.name ?? '';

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

  const applyDefaultSlots = () =>
    run(async () => {
      const rows = planDefaultSlots(yearSlots, yearId);
      if (rows.length === 0) {
        setNotice('Slot bawaan Senin–Sabtu sudah lengkap untuk tahun ini.');
        return;
      }
      const count = await insertTimeSlots(rows);
      setNotice(`${count} slot bawaan (Senin–Sabtu) ditambahkan. Silakan ubah jamnya sesuai ketentuan sekolah.`);
    });

  const saveSlot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const invalid = validateTimeSlot({
      day_of_week: slotForm.day,
      period_number: slotForm.period,
      starts_at: slotForm.starts,
      ends_at: slotForm.ends,
      label: slotForm.label,
      kind: slotForm.kind
    });
    if (invalid) {
      setSlotError(invalid);
      return;
    }
    setSlotError(null);
    await run(async () => {
      await createTimeSlot({
        academic_year_id: yearId,
        day_of_week: slotForm.day,
        period_number: slotForm.period,
        starts_at: slotForm.starts,
        ends_at: slotForm.ends,
        kind: slotForm.kind,
        label: slotForm.kind === 'kbm' ? '' : slotForm.label
      });
      setNotice('Slot waktu ditambahkan.');
    });
  };

  const exportExcel = async () => {
    if (excelBusy) return;
    setExcelBusy(true);
    setActionError(null);
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet(timetableLongRows({ slots: yearSlots, entries: yearEntries, names })),
        'Jadwal'
      );
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet(timetableSlotRows(yearSlots)),
        'Slot Waktu'
      );
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet(timetableJpRows(requirements, yearEntries, names)),
        'Rekap JP'
      );
      const safeYear = (yearName || 'tahun').replace(/[^\w-]+/g, '-');
      const fileName = `jadwal-pelajaran-${safeYear}.xlsx`;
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
    } catch (caught) {
      setActionError(`Ekspor Excel gagal dibuat di perangkat ini: ${errorMessage(caught)}`);
    } finally {
      setExcelBusy(false);
    }
  };

  const importExcel = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setExcelBusy(true);
    setActionError(null);
    setNotice(null);
    setImportReport(null);
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error('Berkas Excel tidak memiliki lembar kerja.');
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: '' });
      const result = parseTimetableImportRows(aoa, {
        slots: yearSlots,
        entries: yearEntries,
        requirements,
        constraints: yearConstraints,
        classes: yearClasses.map((c) => ({ id: c.id, name: c.name })),
        subjects,
        teachers,
        names
      });
      if (result.planned.length === 0) {
        setImportReport({ inserted: 0, errors: result.errors });
        return;
      }
      const confirmed = window.confirm(
        `Impor ${result.planned.length} jadwal dari berkas?${result.errors.length > 0 ? ` ${result.errors.length} baris bermasalah akan dilewati.` : ''}`
      );
      if (!confirmed) {
        setImportReport({ inserted: 0, errors: result.errors });
        return;
      }
      const inserted = await insertTimetableEntries(yearId, result.planned);
      setNotice(`${inserted} jadwal diimpor dari Excel. Baris bentrok ditolak dan dirinci di bawah.`);
      setImportReport({ inserted, errors: result.errors });
      reload();
    } catch (caught) {
      setActionError(`Gagal membaca berkas: ${errorMessage(caught)}`);
    } finally {
      setExcelBusy(false);
    }
  };

  const openEditSlot = (slot: TimeSlot) => {
    setEditSlotError(null);
    setEditingSlot(slot);
    setEditSlotForm({
      starts: slot.starts_at.slice(0, 5),
      ends: slot.ends_at.slice(0, 5),
      kind: slot.kind,
      label: slot.label,
      isActive: slot.is_active !== false
    });
  };

  const saveEditedSlot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingSlot) return;
    const invalid = validateTimeSlot({
      day_of_week: editingSlot.day_of_week,
      period_number: editingSlot.period_number,
      starts_at: editSlotForm.starts,
      ends_at: editSlotForm.ends,
      label: editSlotForm.label,
      kind: editSlotForm.kind
    });
    if (invalid) {
      setEditSlotError(invalid);
      return;
    }
    setEditSlotError(null);
    await run(async () => {
      await updateTimeSlot(editingSlot.id, {
        starts_at: editSlotForm.starts,
        ends_at: editSlotForm.ends,
        kind: editSlotForm.kind,
        label: editSlotForm.kind === 'kbm' ? '' : editSlotForm.label.trim(),
        is_active: editSlotForm.isActive
      });
      setEditingSlot(null);
      setNotice('Slot waktu diperbarui.');
    });
  };

  const removeSlot = (slot: TimeSlot) => {
    const used = yearEntries.some((e) => e.time_slot_id === slot.id);
    const label = slotLabel(slot);
    if (
      !window.confirm(
        `Hapus ${label}?${used ? ' Isi jadwal pada slot ini ikut terhapus.' : ''}`
      )
    )
      return;
    void run(async () => {
      await deleteTimeSlot(slot.id);
      setNotice('Slot waktu dihapus.');
    });
  };

  const saveConstraint = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!constraintForm.teacherId) {
      setConstraintError('Pilih guru terlebih dahulu.');
      return;
    }
    const value =
      constraintForm.kind === 'day_off' || constraintForm.value.trim() === ''
        ? null
        : Number(constraintForm.value);
    const invalid = validateTeacherConstraint({
      kind: constraintForm.kind,
      day_of_week: constraintForm.day === 0 ? null : constraintForm.day,
      value
    });
    if (invalid) {
      setConstraintError(invalid);
      return;
    }
    setConstraintError(null);
    await run(async () => {
      await createTeacherConstraint({
        academic_year_id: yearId,
        teacher_id: constraintForm.teacherId,
        day_of_week: constraintForm.day === 0 ? null : constraintForm.day,
        kind: constraintForm.kind,
        value
      });
      setNotice('Kendala guru ditambahkan.');
    });
  };

  const generate = async () => {
    if (yearSlots.filter(isKbmSlot).length === 0) {
      setActionError('Belum ada slot KBM. Tambahkan slot bawaan atau buat slot waktu dulu, lalu coba lagi.');
      return;
    }
    if (
      yearEntries.length > 0 &&
      !window.confirm(
        `Jadwal yang ada (${yearEntries.length} isi) akan diganti dengan hasil generator otomatis. Lanjutkan?`
      )
    )
      return;
    setBusy(true);
    setActionError(null);
    setGenReport(null);
    setGenWarnings([]);
    setImportReport(null);
    setNotice(null);
    try {
      const result = generateTimetable({
        slots: yearSlots,
        requirements,
        constraints: yearConstraints,
        names,
        seed: 20261227
      });
      await deleteTimetableEntriesForYear(yearId);
      const inserted = await insertTimetableEntries(yearId, result.entries);
      reload();
      setGenWarnings(result.warnings);
      if (result.complete) {
        setNotice(
          `Jadwal otomatis selesai: ${inserted} JP terjadwal bebas bentrok dan sesuai struktur kurikulum.`
        );
      } else {
        setGenReport(
          result.unplaced.map(
            (u) =>
              `${names.subjectName(u.subjectId)} kelas ${names.className(u.classId)} — ${names.teacherName(u.teacherId)}: ${u.reason}`
          )
        );
      }
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const openCell = (slot: TimeSlot) => {
    if (!canWrite || !isKbmSlot(slot)) return;
    const existing = yearEntries.find((e) => e.time_slot_id === slot.id && e.class_id === classId);
    setCellError(null);
    setCellForm({
      slot,
      existingId: existing?.id ?? null,
      subjectId: existing?.subject_id ?? '',
      teacherId: existing?.teacher_id ?? ''
    });
  };

  const saveCell = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cellForm || !cellForm.subjectId) {
      setCellError('Pilih mata pelajaran terlebih dahulu.');
      return;
    }
    const matching = assignments.find(
      (a) =>
        a.academic_year_id === yearId &&
        a.class_id === classId &&
        a.subject_id === cellForm.subjectId
    );
    const teacherId = cellForm.teacherId || null;
    const invalid = validatePlacement(
      {
        id: cellForm.existingId ?? undefined,
        time_slot_id: cellForm.slot.id,
        class_id: classId,
        subject_id: cellForm.subjectId,
        teacher_id: teacherId
      },
      yearEntries,
      { slot: cellForm.slot, slotsById, requirements, constraints: yearConstraints, names }
    );
    if (invalid) {
      setCellError(invalid);
      return;
    }
    setBusy(true);
    setCellError(null);
    try {
      const payload = {
        subject_id: cellForm.subjectId,
        teacher_id: teacherId,
        teaching_assignment_id:
          matching && (matching.teacher_id ?? null) === teacherId ? matching.id : null
      };
      if (cellForm.existingId) {
        await updateTimetableEntry(cellForm.existingId, payload);
      } else {
        await createTimetableEntry({
          academic_year_id: yearId,
          ...payload,
          time_slot_id: cellForm.slot.id,
          class_id: classId
        });
      }
      setCellForm(null);
      reload();
    } catch (caught) {
      const raw = errorMessage(caught);
      setCellError(
        raw.toLowerCase().includes('unique') || raw.toLowerCase().includes('duplicate')
          ? 'Jam itu sudah terisi bentrok (kelas atau guru sudah terjadwal). Perubahan tidak disimpan.'
          : `Gagal menyimpan: ${raw}`
      );
    } finally {
      setBusy(false);
    }
  };

  const deleteCell = async () => {
    if (!cellForm?.existingId) return;
    if (!window.confirm('Kosongkan jadwal pada jam ini?')) return;
    setBusy(true);
    try {
      await deleteTimetableEntry(cellForm.existingId);
      setCellForm(null);
      reload();
    } catch (caught) {
      setCellError(`Gagal mengosongkan: ${errorMessage(caught)}`);
    } finally {
      setBusy(false);
    }
  };

  const classAssignmentSubjects = useMemo(() => {
    const map = new Map<string, TeachingAssignment>();
    for (const a of assignments) {
      if (a.academic_year_id === yearId && a.class_id === classId) map.set(a.subject_id, a);
    }
    return [...map.values()];
  }, [assignments, yearId, classId]);

  const cellAssignmentTeacher = useMemo(() => {
    if (!cellForm) return null;
    return (
      classAssignmentSubjects.find((a) => a.subject_id === cellForm.subjectId)?.teacher_id ?? null
    );
  }, [cellForm, classAssignmentSubjects]);

  const printGrid = (forClassId: string) => {
    const byDay = groupSlotsByDay(yearSlots);
    const cellFor = (slotId: string) =>
      yearEntries.find((e) => e.time_slot_id === slotId && e.class_id === forClassId);
    return (
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '9pt' }}>
        <thead>
          <tr>
            <th style={th}>Jam</th>
            {days.map((day) => (
              <th key={day} style={th}>
                {WEEKDAY_LABELS[day]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: maxPeriod }, (_, i) => i + 1).map((period) => (
            <tr key={period}>
              <td style={tdCenter}>
                {period}
                <span style={{ display: 'block', fontSize: '7.5pt', color: '#555' }}>
                  {yearSlots.find((s) => s.day_of_week === days[0] && s.period_number === period)?.starts_at.slice(0, 5) ?? ''}
                </span>
              </td>
              {days.map((day) => {
                const slotFound = (byDay.get(day) ?? []).find((s) => s.period_number === period);
                if (!slotFound) return <td key={day} style={tdCenter}>—</td>;
                if (!isKbmSlot(slotFound)) {
                  return (
                    <td key={day} style={{ ...tdCenter, background: '#eee', fontStyle: 'italic' }}>
                      {slotFound.label || slotKindLabel(slotFound.kind)}
                    </td>
                  );
                }
                const e = cellFor(slotFound.id);
                return (
                  <td key={day} style={tdCenter}>
                    {e ? (
                      <>
                        <span style={{ fontWeight: 700 }}>{names.subjectName(e.subject_id)}</span>
                        <span style={{ display: 'block', fontSize: '7.5pt', color: '#444' }}>
                          {names.teacherName(e.teacher_id)}
                        </span>
                      </>
                    ) : (
                      <span style={{ color: '#aaa' }}>—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const printTeacherEntries = (teacherId: string) =>
    yearEntries
      .filter((e) => e.teacher_id === teacherId)
      .map((e) => ({ entry: e, slot: slotsById.get(e.time_slot_id) }))
      .filter((row): row is { entry: TimetableEntry; slot: TimeSlot } => Boolean(row.slot))
      .sort((a, b) => a.slot.day_of_week - b.slot.day_of_week || a.slot.period_number - b.slot.period_number);

  const kopAddress = splitPostalCode(settings?.address ?? '');

  if (loading) return <LoadingState label="Memuat jadwal pelajaran…" />;
  if (!data) return null;

  return (
    <div className="space-y-4">
      <SummaryPanel>
        <StorageBar
          label="Keterisian jadwal"
          segments={
            [
            { label: 'Terjadwal', value: filledCount, color: '#1e4fd6' },
            { label: 'Slot kosong', value: Math.max(0, kbmSlotCount * yearClasses.length - filledCount), color: '#cbd5e1' },
            ]
          }
        />
        <SummaryRows
          rows={
            [
            { label: 'Jadwal bermasalah', note: conflicts.length > 0 ? 'Periksa di bawah' : 'Tidak ada bentrok', value: conflicts.length },
            { label: 'Mapel kelas terpilih sesuai struktur', note: selectedClass ? `Kelas ${selectedClass.name}` : undefined, value: `${selectedClassProgress.filter((p) => p.status === 'pas').length}/${selectedClassProgress.length}` },
            ]
          }
        />
      </SummaryPanel>

      <ErrorBanner message={error ?? actionError} />
      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>
      )}
      {genReport && (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Sebagian belum dapat dijadwalkan otomatis:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {genReport.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-1">Atur sisanya lewat editor grid di bawah setelah kendala diperbaiki.</p>
        </div>
      )}
      {genWarnings.length > 0 && (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Catatan generator:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {genWarnings.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      {importReport && importReport.errors.length > 0 && (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">
            Impor Excel: {importReport.inserted} jadwal disimpan, {importReport.errors.length} baris bermasalah dilewati:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {importReport.errors.slice(0, 12).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {importReport.errors.length > 12 && <p className="mt-1">…dan {importReport.errors.length - 12} baris lain.</p>}
        </div>
      )}
      {conflicts.length > 0 && (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" aria-hidden /> Periksa jadwal:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {conflicts.slice(0, 12).map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          {conflicts.length > 12 && <p className="mt-1">…dan {conflicts.length - 12} masalah lain.</p>}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Clock3 className="h-5 w-5 text-brand-700" aria-hidden /> Jam sekolah &amp; slot tetap
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Hari efektif, jam ke-, dan jam mulai–selesai. Slot upacara, istirahat, dan pembiasaan tidak dapat diisi pelajaran.
            </p>
          </div>
          {canWrite && (
            <Button variant="secondary" loading={busy} onClick={() => void applyDefaultSlots()}>
              Pakai slot bawaan Senin–Sabtu
            </Button>
          )}
        </div>
        {canWrite && (
          <form onSubmit={saveSlot} className="mt-4 grid gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-3 sm:grid-cols-3 lg:grid-cols-6">
            <Field label="Hari">
              <SelectInput value={slotForm.day} onChange={(e) => setSlotForm({ ...slotForm, day: Number(e.target.value) })}>
                {SCHOOL_DAYS.concat(7).map((d) => (
                  <option key={d} value={d}>{WEEKDAY_LABELS[d]}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Jam ke-">
              <TextInput type="number" min={1} max={20} value={slotForm.period} onChange={(e) => setSlotForm({ ...slotForm, period: Number(e.target.value) })} />
            </Field>
            <Field label="Mulai">
              <TextInput type="time" value={slotForm.starts} onChange={(e) => setSlotForm({ ...slotForm, starts: e.target.value })} />
            </Field>
            <Field label="Selesai">
              <TextInput type="time" value={slotForm.ends} onChange={(e) => setSlotForm({ ...slotForm, ends: e.target.value })} />
            </Field>
            <Field label="Jenis slot">
              <SelectInput value={slotForm.kind} onChange={(e) => setSlotForm({ ...slotForm, kind: e.target.value as TimeSlotKind })}>
                {KIND_OPTIONS.map((k) => (
                  <option key={k} value={k}>{slotKindLabel(k)}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label={slotForm.kind === 'kbm' ? 'Label (opsional)' : 'Label slot tetap'}>
              <TextInput
                value={slotForm.label}
                onChange={(e) => setSlotForm({ ...slotForm, label: e.target.value })}
                placeholder={slotForm.kind === 'kbm' ? '' : 'Contoh: Istirahat'}
                disabled={slotForm.kind === 'kbm'}
              />
            </Field>
            {slotError && <p className="text-sm text-rose-600 sm:col-span-3 lg:col-span-6">{slotError}</p>}
            <div className="sm:col-span-3 lg:col-span-6">
              <Button type="submit" loading={busy}>Tambah slot</Button>
            </div>
          </form>
        )}
        {yearSlots.length === 0 ? (
          <EmptyState title="Belum ada slot waktu" description="Pakai slot bawaan Senin–Sabtu atau tambah slot secara manual." />
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {groupSlotsByDay(yearSlots).entries().map(([day, daySlots]) => (
              <div key={day} className="rounded-2xl border border-slate-200 p-3">
                <p className="text-sm font-bold text-slate-800">{WEEKDAY_LABELS[day]}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {daySlots.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2">
                      <span>
                        Jam ke-{s.period_number} · {s.starts_at.slice(0, 5)}–{s.ends_at.slice(0, 5)}
                        {!isKbmSlot(s) && (
                          <Badge tone="warning">
                            {s.label || slotKindLabel(s.kind)}
                          </Badge>
                        )}
                      </span>
                      {canWrite && (
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Ubah ${slotLabel(s)}`}
                            className="rounded-lg p-1.5 text-brand-700 hover:bg-brand-50"
                            onClick={() => openEditSlot(s)}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus ${slotLabel(s)}`}
                            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                            onClick={() => removeSlot(s)}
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
        )}
      </Card>

      <Card>
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Users className="h-5 w-5 text-brand-700" aria-hidden /> Kendala guru (opsional)
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Hari libur dan batas jam guru dihormati generator. Bila mustahil dipenuhi, generator melaporkannya — bukan dilanggar diam-diam.
        </p>
        {canWrite && (
          <form onSubmit={saveConstraint} className="mt-4 grid gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Guru">
              <SelectInput value={constraintForm.teacherId} onChange={(e) => setConstraintForm({ ...constraintForm, teacherId: e.target.value })}>
                <option value="">Pilih guru…</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Hari">
              <SelectInput value={constraintForm.day} onChange={(e) => setConstraintForm({ ...constraintForm, day: Number(e.target.value) })}>
                <option value={0}>Semua hari efektif</option>
                {SCHOOL_DAYS.concat(7).map((d) => (
                  <option key={d} value={d}>{WEEKDAY_LABELS[d]}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Jenis kendala">
              <SelectInput value={constraintForm.kind} onChange={(e) => setConstraintForm({ ...constraintForm, kind: e.target.value as TeacherConstraintKind })}>
                {(Object.keys(TEACHER_CONSTRAINT_LABELS) as TeacherConstraintKind[]).map((k) => (
                  <option key={k} value={k}>{TEACHER_CONSTRAINT_LABELS[k]}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label={constraintForm.kind === 'day_off' ? 'Nilai' : 'Jam ke- / batas JP'}>
              <TextInput
                type="number"
                min={1}
                value={constraintForm.value}
                onChange={(e) => setConstraintForm({ ...constraintForm, value: e.target.value })}
                disabled={constraintForm.kind === 'day_off'}
                placeholder={constraintForm.kind === 'day_off' ? '—' : 'Contoh: 2'}
              />
            </Field>
            <div className="flex items-end">
              <Button type="submit" loading={busy} className="w-full">Tambah kendala</Button>
            </div>
            {constraintError && <p className="text-sm text-rose-600 sm:col-span-2 lg:col-span-5">{constraintError}</p>}
          </form>
        )}
        {yearConstraints.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada kendala guru untuk tahun ini.</p>
        ) : (
          <ul className="mt-3 space-y-1.5 text-sm">
            {yearConstraints.map((c: TeacherConstraint) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2">
                <span>
                  <strong>{names.teacherName(c.teacher_id)}</strong> — {teacherConstraintLabel(c)}
                </span>
                {canWrite && (
                  <button
                    type="button"
                    aria-label="Hapus kendala"
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                    onClick={() =>
                      void run(async () => {
                        await deleteTeacherConstraint(c.id);
                        setNotice('Kendala guru dihapus.');
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Sparkles className="h-5 w-5 text-brand-700" aria-hidden /> Buat jadwal otomatis
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              Mengisi slot KBM dari penugasan mengajar dan JP struktur kurikulum: tanpa bentrok guru/kelas,
              guru tidak dijadwalkan pada hari libur atau di luar batas jamnya, PJOK hanya hingga jam ke-4,
              dan IPA/Matematika diutamakan pagi (bila tidak terpenuhi, dilaporkan sebagai catatan).
              Jadwal juga dapat diunduh/diimpor lewat Excel (kolom Jadwal).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={excelBusy} disabled={yearEntries.length === 0 && yearSlots.length === 0} onClick={() => void exportExcel()}>
              <Download className="h-4 w-4" aria-hidden /> Unduh Excel
            </Button>
            {canWrite && (
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
                <Upload className="h-4 w-4" aria-hidden /> Impor Excel
                <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" disabled={excelBusy} onChange={(e) => void importExcel(e)} />
              </label>
            )}
            {canWrite && (
              <>
                <Button loading={busy} onClick={() => void generate()}>
                  <Sparkles className="h-4 w-4" aria-hidden /> Buat jadwal otomatis
                </Button>
                <Button
                  variant="danger"
                  loading={busy}
                  disabled={yearEntries.length === 0}
                  onClick={() =>
                    window.confirm(`Kosongkan seluruh jadwal tahun ${yearName}?`) &&
                    void run(async () => {
                      await deleteTimetableEntriesForYear(yearId);
                      setNotice('Jadwal dikosongkan.');
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> Kosongkan jadwal
                </Button>
              </>
            )}
          </div>
        </div>
        {requirements.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">
            Belum ada penugasan mengajar untuk tahun ini. Isi guru pengampu di tab Jam Mengajar / menu Akademik dulu.
          </p>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <CalendarDays className="h-5 w-5 text-brand-700" aria-hidden /> Grid jadwal per kelas
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {canWrite
                ? 'Ketuk sel jam pelajaran untuk mengisi atau mengubah jadwal. Perubahan yang menimbulkan bentrok ditolak dengan penjelasan.'
                : 'Tampilan jadwal (baca saja untuk akun ini).'}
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
            <Button variant="secondary" disabled={!classId || yearEntries.length === 0} onClick={() => setPrintTarget({ kind: 'kelas', classId })}>
              <Printer className="h-4 w-4" aria-hidden /> Cetak kelas ini
            </Button>
          </div>
        </div>

        {selectedClassProgress.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {selectedClassProgress.map((p) => (
              <Badge
                key={p.requirement.assignment.id}
                tone={p.status === 'pas' ? 'success' : p.status === 'kurang' ? 'warning' : p.status === 'lebih' ? 'danger' : 'neutral'}
              >
                {names.subjectName(p.requirement.subjectId)} {p.placedJp}/{p.requirement.requiredJp ?? '?'} JP
              </Badge>
            ))}
          </div>
        )}

        {yearSlots.length === 0 || !selectedClass ? (
          <EmptyState title="Belum ada jadwal untuk ditampilkan" description="Tambahkan slot waktu terlebih dahulu." />
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className="border border-slate-200 bg-slate-50 px-2 py-2 text-left">Jam</th>
                  {days.map((day) => (
                    <th key={day} className="border border-slate-200 bg-slate-50 px-2 py-2 text-left">{WEEKDAY_LABELS[day]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: maxPeriod }, (_, i) => i + 1).map((period) => (
                  <tr key={period}>
                    <td className="border border-slate-200 bg-slate-50 px-2 py-2 font-semibold">Ke-{period}</td>
                    {days.map((day) => {
                      const slotFound = yearSlots.find((s) => s.day_of_week === day && s.period_number === period);
                      if (!slotFound) return <td key={day} className="border border-slate-200 px-2 py-2 text-center text-slate-300">—</td>;
                      if (!isKbmSlot(slotFound)) {
                        return (
                          <td key={day} className="border border-slate-200 bg-amber-50 px-2 py-2 text-center text-xs font-medium text-amber-800">
                            {slotFound.label || slotKindLabel(slotFound.kind)}
                            <span className="block text-[10px] text-amber-600">{slotFound.starts_at.slice(0, 5)}–{slotFound.ends_at.slice(0, 5)}</span>
                          </td>
                        );
                      }
                      const e = yearEntries.find((x) => x.time_slot_id === slotFound.id && x.class_id === classId);
                      return (
                        <td key={day} className="border border-slate-200 p-0">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => openCell(slotFound)}
                            className={`block min-h-12 w-full px-2 py-1.5 text-left ${canWrite ? 'hover:bg-brand-50' : 'cursor-default'}`}
                            aria-label={`Ubah jadwal ${slotLabel(slotFound)} kelas ${selectedClass.name}`}
                          >
                            {e ? (
                              <>
                                <span className="block text-xs font-bold text-slate-800">{names.subjectName(e.subject_id)}</span>
                                <span className="block text-[11px] text-slate-500">{names.teacherName(e.teacher_id)}</span>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">{canWrite ? '＋ Isi jam' : '—'}</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
          <Field label="Cetak jadwal guru">
            <SelectInput value={printTeacherId} onChange={(e) => setPrintTeacherId(e.target.value)} className="min-w-44">
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.full_name}</option>
              ))}
            </SelectInput>
          </Field>
          <Button variant="secondary" disabled={!printTeacherId || yearEntries.length === 0} onClick={() => setPrintTarget({ kind: 'guru', teacherId: printTeacherId })}>
            <Printer className="h-4 w-4" aria-hidden /> Cetak jadwal guru
          </Button>
          <Button variant="secondary" disabled={yearEntries.length === 0} onClick={() => setPrintTarget({ kind: 'semua' })}>
            <Printer className="h-4 w-4" aria-hidden /> Cetak seluruh sekolah (poster)
          </Button>
        </div>
      </Card>

      <Modal
        title={
          cellForm
            ? `${cellForm.existingId ? 'Ubah' : 'Isi'} jadwal — ${slotLabel(cellForm.slot)} · Kelas ${selectedClass?.name ?? ''}`
            : 'Isi jadwal'
        }
        open={cellForm !== null}
        onClose={() => setCellForm(null)}
      >
        {cellForm && (
          <form onSubmit={saveCell} className="space-y-3">
            {classAssignmentSubjects.length === 0 ? (
              <p className="text-sm text-slate-600">
                Kelas ini belum memiliki penugasan mengajar untuk tahun terpilih. Tambahkan guru pengampu di tab Jam Mengajar terlebih dahulu.
              </p>
            ) : (
              <>
                <Field label="Mata pelajaran">
                  <SelectInput
                    value={cellForm.subjectId}
                    onChange={(e) => {
                      const next = e.target.value;
                      const a = classAssignmentSubjects.find((x) => x.subject_id === next);
                      setCellForm({ ...cellForm, subjectId: next, teacherId: a?.teacher_id ?? cellForm.teacherId });
                    }}
                  >
                    <option value="">Pilih mata pelajaran…</option>
                    {classAssignmentSubjects.map((a) => (
                      <option key={a.id} value={a.subject_id}>
                        {names.subjectName(a.subject_id)}
                        {a.teacher_id ? ` — ${names.teacherName(a.teacher_id)}` : ' — guru belum ditentukan'}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="Guru pengampu" hint={cellAssignmentTeacher ? undefined : 'Penugasan kelas ini belum punya guru; pilih guru pengampu jam ini.'}>
                  <SelectInput value={cellForm.teacherId} onChange={(e) => setCellForm({ ...cellForm, teacherId: e.target.value })}>
                    <option value="">— Belum ditentukan —</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.full_name}</option>
                    ))}
                  </SelectInput>
                </Field>
              </>
            )}
            {cellError && <p role="alert" className="text-sm font-medium text-rose-600">{cellError}</p>}
            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <div>
                {cellForm.existingId && (
                  <Button type="button" variant="danger" loading={busy} onClick={() => void deleteCell()}>
                    <Trash2 className="h-4 w-4" aria-hidden /> Kosongkan jam ini
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setCellForm(null)}>Batal</Button>
                <Button type="submit" loading={busy} disabled={classAssignmentSubjects.length === 0}>Simpan jadwal</Button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        title={editingSlot ? `Ubah slot — ${slotLabel(editingSlot)}` : 'Ubah slot waktu'}
        open={editingSlot !== null}
        onClose={() => setEditingSlot(null)}
      >
        {editingSlot && (
          <form onSubmit={saveEditedSlot} className="space-y-3">
            <p className="text-sm text-slate-500">
              Hari dan jam ke- tetap ({weekdayLabelText(editingSlot.day_of_week)} jam ke-{editingSlot.period_number}); yang diubah jam mulai–selesai, jenis, label, dan status aktif.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Mulai">
                <TextInput type="time" value={editSlotForm.starts} onChange={(e) => setEditSlotForm({ ...editSlotForm, starts: e.target.value })} />
              </Field>
              <Field label="Selesai">
                <TextInput type="time" value={editSlotForm.ends} onChange={(e) => setEditSlotForm({ ...editSlotForm, ends: e.target.value })} />
              </Field>
              <Field label="Jenis slot">
                <SelectInput value={editSlotForm.kind} onChange={(e) => setEditSlotForm({ ...editSlotForm, kind: e.target.value as TimeSlotKind })}>
                  {KIND_OPTIONS.map((k) => (
                    <option key={k} value={k}>{slotKindLabel(k)}</option>
                  ))}
                </SelectInput>
              </Field>
              <Field label={editSlotForm.kind === 'kbm' ? 'Label (opsional)' : 'Label slot tetap'}>
                <TextInput
                  value={editSlotForm.label}
                  onChange={(e) => setEditSlotForm({ ...editSlotForm, label: e.target.value })}
                  disabled={editSlotForm.kind === 'kbm'}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={editSlotForm.isActive}
                onChange={(e) => setEditSlotForm({ ...editSlotForm, isActive: e.target.checked })}
                className="h-4 w-4"
              />
              Slot aktif (dapat diisi pelajaran bila berjenis KBM)
            </label>
            {editSlotError && <p role="alert" className="text-sm font-medium text-rose-600">{editSlotError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingSlot(null)}>Batal</Button>
              <Button type="submit" loading={busy}>Simpan perubahan</Button>
            </div>
          </form>
        )}
      </Modal>

      {printTarget &&
        createPortal(
          <div className="print-sheet-root">
            <style>{`@page { size: A4 ${printTarget.kind === 'semua' ? 'landscape' : 'portrait'}; margin: 10mm; }`}</style>
            <div
              className="print-page"
              style={{
                boxSizing: 'border-box',
                width: printTarget.kind === 'semua' ? '277mm' : '190mm',
                padding: '4mm',
                background: '#ffffff',
                color: '#111111',
                fontFamily: "'Times New Roman', Times, serif",
                fontSize: '11pt',
                lineHeight: 1.35
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5mm', borderBottom: '2px double #111', paddingBottom: '2mm' }}>
                {logoUrl && <img src={logoUrl} alt="" style={{ width: '22mm', height: 'auto', objectFit: 'contain' }} />}
                <div style={{ flex: 1, textAlign: 'center', lineHeight: 1.3 }}>
                  {schoolLevelLabel(schoolName) && (
                    <p style={{ fontWeight: 600, letterSpacing: '0.12em', fontSize: '9pt', textTransform: 'uppercase' }}>{schoolLevelLabel(schoolName)}</p>
                  )}
                  <p style={{ fontWeight: 800, fontSize: '15pt', textTransform: 'uppercase', lineHeight: 1.2 }}>{schoolName}</p>
                  {kopAddress.mainAddress && (
                    <p style={{ fontSize: '8pt', lineHeight: 1.35 }}>Alamat : {kopAddress.mainAddress}</p>
                  )}
                  {(kopAddress.postalCode || settings?.phone) && (
                    <p style={{ fontSize: '8pt', lineHeight: 1.35 }}>
                      {kopAddress.postalCode ? `Kode Pos ${kopAddress.postalCode}` : ''}
                      {kopAddress.postalCode && settings?.phone ? '. ' : ''}
                      {settings?.phone ? `Telp : ${settings.phone}` : ''}
                    </p>
                  )}
                  {(settings?.email || settings?.website) && (
                    <p style={{ fontSize: '8pt', lineHeight: 1.35 }}>
                      {settings?.email ? `Email : ${settings.email}` : ''}
                      {settings?.email && settings?.website ? '   ' : ''}
                      {settings?.website ? `Website : ${settings.website}` : ''}
                    </p>
                  )}
                </div>
                {logoUrl && <div style={{ width: '22mm' }} aria-hidden />}
              </div>
              {printTarget.kind === 'kelas' && (
                <>
                  <p style={{ textAlign: 'center', fontWeight: 700, fontSize: '13pt', marginTop: '4mm' }}>
                    JADWAL PELAJARAN KELAS {names.className(printTarget.classId)}
                  </p>
                  <p style={{ textAlign: 'center', fontSize: '10pt' }}>Tahun Pelajaran {yearName}</p>
                  <div style={{ marginTop: '3mm' }}>{printGrid(printTarget.classId)}</div>
                </>
              )}
              {printTarget.kind === 'guru' && (
                <>
                  <p style={{ textAlign: 'center', fontWeight: 700, fontSize: '13pt', marginTop: '4mm' }}>
                    JADWAL MENGAJAR {names.teacherName(printTarget.teacherId).toUpperCase()}
                  </p>
                  <p style={{ textAlign: 'center', fontSize: '10pt' }}>Tahun Pelajaran {yearName}</p>
                  {days.map((day) => {
                    const rows = printTeacherEntries(printTarget.teacherId).filter((r) => r.slot.day_of_week === day);
                    return (
                      <div key={day} style={{ marginTop: '3mm', breakInside: 'avoid' }}>
                        <p style={{ fontWeight: 700 }}>{WEEKDAY_LABELS[day]}</p>
                        {rows.length === 0 ? (
                          <p style={{ fontSize: '9.5pt', color: '#555' }}>Tidak mengajar</p>
                        ) : (
                          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '10pt' }}>
                            <tbody>
                              {rows.map(({ entry, slot }) => (
                                <tr key={entry.id}>
                                  <td style={td}>Jam ke-{slot.period_number} ({slot.starts_at.slice(0, 5)}–{slot.ends_at.slice(0, 5)})</td>
                                  <td style={{ ...td, fontWeight: 700 }}>{names.subjectName(entry.subject_id)}</td>
                                  <td style={td}>Kelas {names.className(entry.class_id)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
              {printTarget.kind === 'semua' && (
                <>
                  <p style={{ textAlign: 'center', fontWeight: 700, fontSize: '14pt', marginTop: '4mm' }}>
                    JADWAL PELAJARAN SELURUH SEKOLAH
                  </p>
                  <p style={{ textAlign: 'center', fontSize: '10pt' }}>Tahun Pelajaran {yearName} — Poster A4</p>
                  {yearClasses.map((c) => (
                    <div key={c.id} style={{ marginTop: '4mm', breakInside: 'avoid' }}>
                      <p style={{ fontWeight: 700, fontSize: '11pt' }}>Kelas {c.name}</p>
                      {printGrid(c.id)}
                    </div>
                  ))}
                </>
              )}
              <p style={{ marginTop: '6mm', fontSize: '9pt' }}>
                Diterbitkan dari SiKANDA 45-3 · {yearName}
              </p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const th: React.CSSProperties = {
  border: '0.3mm solid #888',
  padding: '1.2mm',
  textAlign: 'center',
  background: '#e8e8e8'
};
const td: React.CSSProperties = { border: '0.3mm solid #bbb', padding: '1mm 1.5mm' };
const tdCenter: React.CSSProperties = { ...td, textAlign: 'center', verticalAlign: 'top' };
