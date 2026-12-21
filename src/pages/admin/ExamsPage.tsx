import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, FileText, IdCard, Plus, Printer, Trash2, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  SelectInput,
  TextInput
} from '../../components/ui';
import { ExamAttendanceSheet } from '../../components/ExamAttendanceSheet';
import { ExamCardSheet } from '../../components/ExamCardSheet';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import {
  createExam,
  createExamSchedule,
  deleteExam,
  deleteExamParticipant,
  deleteExamSchedule,
  generateExamParticipants,
  getAcademicYears,
  getClasses,
  getExamParticipants,
  getExamSchedules,
  getExams,
  getSchoolSettings,
  getStudents,
  getSubjects,
  getTeachers,
  renumberExamParticipants,
  updateExam,
  updateExamParticipant
} from '../../lib/api';
import { detectScheduleConflicts } from '../../lib/scheduleConflicts';
import { errorMessage } from '../../lib/supabase';
import { schoolLogoUrl, studentPhotoUrl } from '../../lib/school';
import { formatDisplayDate } from '../../lib/time';
import type { Exam, ExamKind, ExamParticipant, ExamSchedule, Student } from '../../lib/types';

type Tab = 'jadwal' | 'peserta' | 'cetak';

const EXAM_KINDS: Array<{ value: ExamKind; label: string }> = [
  { value: 'pts', label: 'PTS (Tengah Semester)' },
  { value: 'pas', label: 'PAS (Akhir Semester)' },
  { value: 'sumatif', label: 'Sumatif' },
  { value: 'ujian_sekolah', label: 'Ujian Sekolah' },
  { value: 'lainnya', label: 'Lainnya' }
];

const TABS: Array<{ id: Tab; label: string; icon: typeof CalendarDays }> = [
  { id: 'jadwal', label: 'Jadwal', icon: CalendarDays },
  { id: 'peserta', label: 'Peserta', icon: Users },
  { id: 'cetak', label: 'Cetak', icon: Printer }
];

interface ExamForm {
  id: string | null;
  name: string;
  code: string;
  kind: ExamKind;
  academic_year_id: string;
  start_date: string;
  end_date: string;
}

export function ExamsPage() {
  const canWrite = useAdminModuleWrite('kegiatan');
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [exams, subjects, classes, years, teachers, students, settings] = await Promise.all([
      getExams(),
      getSubjects(),
      getClasses(),
      getAcademicYears(),
      getTeachers(),
      getStudents(),
      getSchoolSettings()
    ]);
    return {
      exams,
      subjects,
      classes,
      years,
      teachers,
      students,
      schoolName: settings?.school_name ?? '',
      logoUrl: schoolLogoUrl(settings?.logo_path ?? null, settings?.updated_at)
    };
  }, []);

  const [selectedExamId, setSelectedExamId] = useState('');
  const exam = data?.exams.find((item) => item.id === selectedExamId) ?? null;
  const [tab, setTab] = useState<Tab>('jadwal');

  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [participants, setParticipants] = useState<ExamParticipant[]>([]);
  const [examDataLoading, setExamDataLoading] = useState(false);
  const [examDataError, setExamDataError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!exam) {
      setSchedules([]);
      setParticipants([]);
      return;
    }
    let cancelled = false;
    setExamDataLoading(true);
    setExamDataError(null);
    Promise.all([getExamSchedules(exam.id), getExamParticipants(exam.id)])
      .then(([scheduleRows, participantRows]) => {
        if (cancelled) return;
        setSchedules(scheduleRows);
        setParticipants(participantRows);
      })
      .catch((caught) => {
        if (!cancelled) setExamDataError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setExamDataLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [exam, tick]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    data?.students.forEach((student) => map.set(student.id, student));
    return map;
  }, [data?.students]);

  // ------------------------------------------------------------------
  // Form ujian
  // ------------------------------------------------------------------
  const [examForm, setExamForm] = useState<ExamForm | null>(null);
  const [examBusy, setExamBusy] = useState(false);
  const [examFormError, setExamFormError] = useState<string | null>(null);

  const openExamForm = (item?: Exam) => {
    setExamFormError(null);
    setExamForm(
      item
        ? {
            id: item.id,
            name: item.name,
            code: item.code,
            kind: item.kind,
            academic_year_id: item.academic_year_id,
            start_date: item.start_date ?? '',
            end_date: item.end_date ?? ''
          }
        : {
            id: null,
            name: '',
            code: 'UJ',
            kind: 'pts',
            academic_year_id: data?.years.find((year) => year.is_active)?.id ?? '',
            start_date: '',
            end_date: ''
          }
    );
  };

  const saveExam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!examForm) return;
    const code = examForm.code.trim().toUpperCase();
    if (examForm.name.trim().length < 3) {
      setExamFormError('Nama ujian minimal 3 karakter.');
      return;
    }
    if (!/^[A-Z0-9]{2,10}$/.test(code)) {
      setExamFormError('Kode ujian 2–10 karakter, hanya huruf dan angka (mis. PTS1).');
      return;
    }
    if (!examForm.academic_year_id) {
      setExamFormError('Tahun pelajaran wajib dipilih.');
      return;
    }
    if (examForm.start_date && examForm.end_date && examForm.end_date < examForm.start_date) {
      setExamFormError('Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    setExamBusy(true);
    setExamFormError(null);
    const payload = {
      name: examForm.name.trim(),
      code,
      kind: examForm.kind,
      academic_year_id: examForm.academic_year_id,
      start_date: examForm.start_date || null,
      end_date: examForm.end_date || null
    };
    try {
      if (examForm.id) {
        await updateExam(examForm.id, payload);
      } else {
        await createExam(payload);
      }
      setExamForm(null);
      reload();
    } catch (caught) {
      setExamFormError(errorMessage(caught));
    } finally {
      setExamBusy(false);
    }
  };

  const removeExam = async (item: Exam) => {
    if (!window.confirm(`Hapus ujian "${item.name}"? Jadwal dan peserta terkait juga terhapus.`)) return;
    try {
      await deleteExam(item.id);
      if (selectedExamId === item.id) setSelectedExamId('');
      reload();
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  // ------------------------------------------------------------------
  // Form jadwal
  // ------------------------------------------------------------------
  const [scheduleForm, setScheduleForm] = useState({
    subject_id: '',
    class_id: '',
    exam_date: '',
    start_time: '07:30',
    end_time: '09:30',
    room: '',
    supervisor_id: ''
  });
  const [scheduleBusy, setScheduleBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setScheduleForm((prev) => ({
      ...prev,
      subject_id: prev.subject_id || data.subjects[0]?.id || '',
      class_id: prev.class_id || data.classes[0]?.id || ''
    }));
  }, [data]);

  const saveSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!exam || !scheduleForm.subject_id || !scheduleForm.class_id || !scheduleForm.exam_date) return;
    if (scheduleForm.end_time <= scheduleForm.start_time) {
      window.alert('Jam selesai harus setelah jam mulai.');
      return;
    }
    setScheduleBusy(true);
    try {
      await createExamSchedule({
        exam_id: exam.id,
        subject_id: scheduleForm.subject_id,
        class_id: scheduleForm.class_id,
        exam_date: scheduleForm.exam_date,
        start_time: scheduleForm.start_time,
        end_time: scheduleForm.end_time,
        room: scheduleForm.room.trim(),
        supervisor_id: scheduleForm.supervisor_id || null
      });
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setScheduleBusy(false);
    }
  };

  const removeSchedule = async (item: ExamSchedule) => {
    if (!window.confirm('Hapus jadwal ujian ini?')) return;
    try {
      await deleteExamSchedule(item.id);
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  // ------------------------------------------------------------------
  // Peserta
  // ------------------------------------------------------------------
  const [participantBusy, setParticipantBusy] = useState(false);

  const generateParticipants = async () => {
    if (!exam) return;
    setParticipantBusy(true);
    try {
      const added = await generateExamParticipants(exam.id);
      window.alert(added > 0 ? `${added} peserta ditambahkan.` : 'Tidak ada peserta baru (semua siswa sudah terdaftar).');
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setParticipantBusy(false);
    }
  };

  const renumberParticipants = async () => {
    if (!exam || !window.confirm('Atur ulang nomor peserta berurutan (kelas lalu nama)?')) return;
    setParticipantBusy(true);
    try {
      const count = await renumberExamParticipants(exam.id);
      window.alert(`${count} nomor peserta diatur ulang.`);
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setParticipantBusy(false);
    }
  };

  const saveParticipantRoom = async (item: ExamParticipant, room: string) => {
    if (item.room === room) return;
    try {
      await updateExamParticipant(item.id, { room });
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  const removeParticipant = async (item: ExamParticipant) => {
    if (!window.confirm('Hapus peserta ini dari ujian?')) return;
    try {
      await deleteExamParticipant(item.id);
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  // ------------------------------------------------------------------
  // Cetak
  // ------------------------------------------------------------------
  const [printMode, setPrintMode] = useState<'none' | 'attendance' | 'cards'>('none');
  const [printScheduleId, setPrintScheduleId] = useState('');
  const [cardClassId, setCardClassId] = useState('');

  useEffect(() => {
    const clear = () => setPrintMode('none');
    window.addEventListener('afterprint', clear);
    return () => window.removeEventListener('afterprint', clear);
  }, []);

  const printNow = (mode: 'attendance' | 'cards') => {
    setPrintMode(mode);
    window.setTimeout(() => window.print(), 120);
  };

  const printSchedule = schedules.find((item) => item.id === printScheduleId) ?? null;
  const scheduleWarnings = detectScheduleConflicts(schedules, {
    className: (id) => data?.classes.find((item) => item.id === id)?.name ?? id,
    subjectName: (id) => data?.subjects.find((item) => item.id === id)?.name ?? id,
    teacherName: (id) => data?.teachers.find((item) => item.id === id)?.full_name ?? 'pengawas'
  });

  const attendanceRows = useMemo(() => {
    if (!printSchedule) return [];
    return participants
      .map((item) => ({ participant: item, student: studentById.get(item.student_id) }))
      .filter((row) => row.student && row.student.class_id === printSchedule.class_id)
      .map((row) => ({
        participantNumber: row.participant.participant_number,
        fullName: row.student!.full_name
      }));
  }, [participants, printSchedule, studentById]);

  const cardItems = useMemo(() => {
    return participants
      .map((item) => ({ participant: item, student: studentById.get(item.student_id) }))
      .filter((row) => row.student && (!cardClassId || row.student.class_id === cardClassId))
      .map((row) => ({
        participantNumber: row.participant.participant_number,
        fullName: row.student!.full_name,
        className: data?.classes.find((kelas) => kelas.id === row.student!.class_id)?.name ?? '–',
        photoUrl: studentPhotoUrl(row.student!.photo_path)
      }));
  }, [participants, cardClassId, data?.classes, studentById]);

  const detail = exam && (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-800">{exam.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <Badge tone="info">{EXAM_KINDS.find((kind) => kind.value === exam.kind)?.label ?? exam.kind}</Badge>
            <span>kode {exam.code}</span>
            <span>· {data?.years.find((year) => year.id === exam.academic_year_id)?.name ?? '–'}</span>
            {exam.start_date && (
              <span>· {formatDisplayDate(exam.start_date)} s.d. {exam.end_date ? formatDisplayDate(exam.end_date) : '–'}</span>
            )}
          </p>
        </div>
        <Button variant="secondary" disabled={!canWrite} onClick={() => openExamForm(exam)}>Ubah ujian</Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                tab === item.id
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" /> {item.label}
            </button>
          );
        })}
      </div>
      <ErrorBanner message={examDataError} />
      {examDataLoading && <LoadingState label="Memuat data ujian…" />}
    </Card>
  );

  return (
    <>
      <PageHeader
        title="Manajemen Ujian"
        subtitle="Ujian, jadwal per kelas, nomor peserta otomatis, daftar hadir, dan kartu peserta."
        action={canWrite ? <Button onClick={() => openExamForm()}><Plus className="h-4 w-4" /> Buat ujian</Button> : undefined}
      />
      <ErrorBanner message={error} />
      {loading && <LoadingState />}
      {!loading && data && (
        <div className="space-y-4">
          {data.exams.length === 0 ? (
            <Card>
              <EmptyState title="Belum ada ujian" description="Buat ujian pertama untuk mulai menyusun jadwal dan peserta." />
            </Card>
          ) : (
            <Card>
              <Field label="Pilih ujian">
                <SelectInput value={selectedExamId} onChange={(event) => setSelectedExamId(event.target.value)}>
                  <option value="">– Pilih ujian –</option>
                  {data.exams.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.code})
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Nama</th>
                      <th className="py-2">Kode</th>
                      <th className="py-2">Jenis</th>
                      <th className="py-2">Tahun</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.exams.map((item) => (
                      <tr key={item.id} className={item.id === selectedExamId ? 'bg-brand-50/50' : ''}>
                        <td className="py-2 font-medium">{item.name}</td>
                        <td className="py-2 text-slate-500">{item.code}</td>
                        <td className="py-2">{EXAM_KINDS.find((kind) => kind.value === item.kind)?.label ?? item.kind}</td>
                        <td className="py-2 text-slate-500">
                          {data.years.find((year) => year.id === item.academic_year_id)?.name ?? '–'}
                        </td>
                        <td className="py-2 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                              onClick={() => setSelectedExamId(item.id)}
                            >
                              Buka
                            </button>
                            <button
                              type="button"
                              aria-label={`Hapus ${item.name}`}
                              disabled={!canWrite}
                              className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40"
                              onClick={() => removeExam(item)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {detail}

          {exam && tab === 'jadwal' && (
            <Card>
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Tambah jadwal</h2>
              {data.subjects.length === 0 || data.classes.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Tambahkan mata pelajaran (menu Akademik) dan kelas terlebih dahulu.
                </p>
              ) : (
                <form onSubmit={saveSchedule} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Mata pelajaran">
                    <SelectInput value={scheduleForm.subject_id} onChange={(event) => setScheduleForm({ ...scheduleForm, subject_id: event.target.value })}>
                      {data.subjects.map((subject) => (
                        <option key={subject.id} value={subject.id}>{subject.name}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field label="Kelas">
                    <SelectInput value={scheduleForm.class_id} onChange={(event) => setScheduleForm({ ...scheduleForm, class_id: event.target.value })}>
                      {data.classes.map((item) => (
                        <option key={item.id} value={item.id}>{item.name}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field label="Tanggal">
                    <TextInput type="date" value={scheduleForm.exam_date} onChange={(event) => setScheduleForm({ ...scheduleForm, exam_date: event.target.value })} />
                  </Field>
                  <Field label="Ruang">
                    <TextInput value={scheduleForm.room} onChange={(event) => setScheduleForm({ ...scheduleForm, room: event.target.value })} placeholder="Contoh: R-01" />
                  </Field>
                  <Field label="Jam mulai">
                    <TextInput type="time" value={scheduleForm.start_time} onChange={(event) => setScheduleForm({ ...scheduleForm, start_time: event.target.value })} />
                  </Field>
                  <Field label="Jam selesai">
                    <TextInput type="time" value={scheduleForm.end_time} onChange={(event) => setScheduleForm({ ...scheduleForm, end_time: event.target.value })} />
                  </Field>
                  <Field label="Pengawas">
                    <SelectInput value={scheduleForm.supervisor_id} onChange={(event) => setScheduleForm({ ...scheduleForm, supervisor_id: event.target.value })}>
                      <option value="">– Belum ditentukan –</option>
                      {data.teachers.map((teacher) => (
                        <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <div className="flex items-end">
                    <Button type="submit" disabled={!canWrite || scheduleBusy} className="w-full">
                      {scheduleBusy ? 'Menyimpan…' : 'Tambah jadwal'}
                    </Button>
                  </div>
                </form>
              )}

              <div className="mt-4 overflow-x-auto">
                {schedules.length === 0 ? (
                  <p className="text-sm text-slate-500">Belum ada jadwal untuk ujian ini.</p>
                ) : (
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2">Tanggal</th>
                        <th className="py-2">Waktu</th>
                        <th className="py-2">Mata pelajaran</th>
                        <th className="py-2">Kelas</th>
                        <th className="py-2">Ruang</th>
                        <th className="py-2">Pengawas</th>
                        <th className="py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {schedules.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2">{formatDisplayDate(item.exam_date)}</td>
                          <td className="py-2 text-slate-500">{item.start_time.slice(0, 5)}–{item.end_time.slice(0, 5)}</td>
                          <td className="py-2 font-medium">{data.subjects.find((subject) => subject.id === item.subject_id)?.name ?? '–'}</td>
                          <td className="py-2">{data.classes.find((kelas) => kelas.id === item.class_id)?.name ?? '–'}</td>
                          <td className="py-2">{item.room || '–'}</td>
                          <td className="py-2">
                            {item.supervisor_id
                              ? data.teachers.find((teacher) => teacher.id === item.supervisor_id)?.full_name ?? 'Guru'
                              : <span className="text-slate-400">–</span>}
                          </td>
                          <td className="py-2 text-right">
                            <button type="button" aria-label="Hapus jadwal" disabled={!canWrite} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40" onClick={() => removeSchedule(item)}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </Card>
          )}

          {exam && tab === 'peserta' && (
            <Card>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Peserta ujian</h2>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={generateParticipants} disabled={!canWrite || participantBusy || schedules.length === 0}>
                    <Users className="h-4 w-4" /> Tambah dari jadwal
                  </Button>
                  <Button variant="secondary" onClick={renumberParticipants} disabled={!canWrite || participantBusy || participants.length === 0}>
                    Atur ulang nomor
                  </Button>
                </div>
              </div>
                            {scheduleWarnings.length > 0 && (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
                  <p className="font-semibold">Bentrok jadwal terdeteksi:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {scheduleWarnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}
{schedules.length === 0 && (
                <p className="mb-3 text-sm text-amber-700">Tambahkan jadwal ujian terlebih dahulu agar peserta bisa dibuat otomatis.</p>
              )}
              {participants.length === 0 ? (
                <EmptyState title="Belum ada peserta" description="Klik “Tambah dari jadwal” untuk mengisi siswa dari kelas yang punya jadwal." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2">No. peserta</th>
                        <th className="py-2">Nama</th>
                        <th className="py-2">Kelas</th>
                        <th className="py-2">Ruang</th>
                        <th className="py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {participants.map((item) => {
                        const student = studentById.get(item.student_id);
                        return (
                          <tr key={item.id}>
                            <td className="py-2 font-mono text-xs font-semibold">{item.participant_number}</td>
                            <td className="py-2 font-medium">{student?.full_name ?? '–'}</td>
                            <td className="py-2">{data.classes.find((kelas) => kelas.id === student?.class_id)?.name ?? '–'}</td>
                            <td className="py-2">
                              <TextInput
                                defaultValue={item.room}
                                placeholder="Ruang"
                                className="max-w-28"
                                onBlur={(event) => saveParticipantRoom(item, event.target.value.trim())}
                              />
                            </td>
                            <td className="py-2 text-right">
                              <button type="button" aria-label="Hapus peserta" disabled={!canWrite} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40" onClick={() => removeParticipant(item)}>
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {exam && tab === 'cetak' && (
            <Card>
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Cetak</h2>
              {schedules.length === 0 ? (
                <EmptyState title="Belum ada jadwal" description="Tambahkan jadwal ujian untuk mencetak daftar hadir." />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                      <FileText className="h-4 w-4" /> Daftar hadir
                    </p>
                    <Field label="Jadwal">
                      <SelectInput value={printScheduleId} onChange={(event) => setPrintScheduleId(event.target.value)}>
                        <option value="">– Pilih jadwal –</option>
                        {schedules.map((item) => (
                          <option key={item.id} value={item.id}>
                            {formatDisplayDate(item.exam_date)} · {data.subjects.find((subject) => subject.id === item.subject_id)?.name} ·{' '}
                            {data.classes.find((kelas) => kelas.id === item.class_id)?.name}
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                    <p className="mt-2 text-xs text-slate-500">
                      {printSchedule
                        ? `${attendanceRows.length} peserta dari kelas ${data.classes.find((kelas) => kelas.id === printSchedule.class_id)?.name ?? ''}.`
                        : 'Pilih satu jadwal untuk melihat jumlah peserta.'}
                    </p>
                    <Button className="mt-3 w-full" disabled={!printSchedule || attendanceRows.length === 0} onClick={() => printNow('attendance')}>
                      <Printer className="h-4 w-4" /> Cetak daftar hadir
                    </Button>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                      <IdCard className="h-4 w-4" /> Kartu peserta
                    </p>
                    <Field label="Filter kelas (opsional)">
                      <SelectInput value={cardClassId} onChange={(event) => setCardClassId(event.target.value)}>
                        <option value="">Semua kelas</option>
                        {data.classes.map((item) => (
                          <option key={item.id} value={item.id}>{item.name}</option>
                        ))}
                      </SelectInput>
                    </Field>
                    <p className="mt-2 text-xs text-slate-500">{cardItems.length} kartu akan dicetak (10 kartu per halaman A4).</p>
                    <Button className="mt-3 w-full" disabled={cardItems.length === 0} onClick={() => printNow('cards')}>
                      <Printer className="h-4 w-4" /> Cetak kartu peserta
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      <Modal title={examForm?.id ? 'Ubah ujian' : 'Buat ujian'} open={examForm !== null} onClose={() => setExamForm(null)}>
        {examForm && (
          <form onSubmit={saveExam} className="space-y-3">
            <Field label="Nama ujian">
              <TextInput value={examForm.name} onChange={(event) => setExamForm({ ...examForm, name: event.target.value })} placeholder="Contoh: PTS Semester 1" autoFocus />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Kode (untuk nomor peserta)">
                <TextInput value={examForm.code} onChange={(event) => setExamForm({ ...examForm, code: event.target.value.toUpperCase() })} placeholder="PTS1" maxLength={10} />
              </Field>
              <Field label="Jenis">
                <SelectInput value={examForm.kind} onChange={(event) => setExamForm({ ...examForm, kind: event.target.value as ExamKind })}>
                  {EXAM_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>{kind.label}</option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <Field label="Tahun pelajaran">
              <SelectInput value={examForm.academic_year_id} onChange={(event) => setExamForm({ ...examForm, academic_year_id: event.target.value })}>
                {data?.years.map((year) => (
                  <option key={year.id} value={year.id}>{year.name} · Sem {year.semester}</option>
                ))}
              </SelectInput>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mulai (opsional)">
                <TextInput type="date" value={examForm.start_date} onChange={(event) => setExamForm({ ...examForm, start_date: event.target.value })} />
              </Field>
              <Field label="Selesai (opsional)">
                <TextInput type="date" value={examForm.end_date} onChange={(event) => setExamForm({ ...examForm, end_date: event.target.value })} />
              </Field>
            </div>
            {examFormError && <p className="text-sm text-rose-600">{examFormError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setExamForm(null)}>Batal</Button>
              <Button type="submit" disabled={!canWrite || examBusy}>{examBusy ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ExamAttendanceSheet
        open={printMode === 'attendance' && printSchedule !== null}
        schoolName={data?.schoolName ?? ''}
        examName={exam?.name ?? ''}
        subjectName={data?.subjects.find((subject) => subject.id === printSchedule?.subject_id)?.name ?? ''}
        className={data?.classes.find((kelas) => kelas.id === printSchedule?.class_id)?.name ?? ''}
        examDate={printSchedule?.exam_date ?? ''}
        startTime={printSchedule?.start_time.slice(0, 5) ?? ''}
        endTime={printSchedule?.end_time.slice(0, 5) ?? ''}
        room={printSchedule?.room ?? ''}
        supervisorName={
          data?.teachers.find((teacher) => teacher.id === printSchedule?.supervisor_id)?.full_name ?? ''
        }
        participants={attendanceRows}
      />

      <ExamCardSheet
        open={printMode === 'cards'}
        schoolName={data?.schoolName ?? ''}
        examName={exam?.name ?? ''}
        logoUrl={data?.logoUrl ?? null}
        items={cardItems}
      />
    </>
  );
}
