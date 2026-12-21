import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BarChart3, BookOpen, GraduationCap, Pencil, Plus, Trash2 } from 'lucide-react';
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
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import {
  createAssessment,
  createSubject,
  deleteAssessment,
  deleteSubject,
  deleteTeachingAssignment,
  getAcademicYears,
  getAssessmentScores,
  getAssessments,
  getClasses,
  getStudents,
  getSubjects,
  getTeachers,
  getTeachingAssignments,
  saveAssessmentScores,
  saveTeachingAssignment,
  updateSubject
} from '../../lib/api';
import { detectTeachingAssignmentIssues } from '../../lib/scheduleConflicts';
import {
  ASSESSMENT_KINDS,
  assessmentKindLabel,
  assessmentKindShort,
  gradeLetter,
  weightedAverage
} from '../../lib/academic';
import { errorMessage } from '../../lib/supabase';
import { formatDisplayDate } from '../../lib/time';
import { todayInJakarta } from '../../lib/time';
import type { Assessment, AssessmentKind, AssessmentScore } from '../../lib/types';

type Tab = 'mapel' | 'nilai' | 'rekap';

const TABS: Array<{ id: Tab; label: string; icon: typeof BookOpen }> = [
  { id: 'mapel', label: 'Mata Pelajaran', icon: BookOpen },
  { id: 'nilai', label: 'Penilaian', icon: GraduationCap },
  { id: 'rekap', label: 'Rekap Nilai', icon: BarChart3 }
];

interface SubjectForm {
  id: string | null;
  name: string;
  code: string;
}

export function AcademicPage() {
  const [tab, setTab] = useState<Tab>('mapel');
  const canWrite = useAdminModuleWrite('academic');
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [subjects, assignments, classes, years, teachers, students] = await Promise.all([
      getSubjects(),
      getTeachingAssignments(),
      getClasses(),
      getAcademicYears(),
      getTeachers(),
      getStudents()
    ]);
    return { subjects, assignments, classes, years, teachers, students };
  }, []);

  // Filter akademik (dipakai tab Penilaian dan Rekap).
  const [yearId, setYearId] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');

  useEffect(() => {
    if (!data) return;
    setYearId((prev) => prev || data.years.find((year) => year.is_active)?.id || data.years[0]?.id || '');
    setClassId((prev) => prev || data.classes[0]?.id || '');
    setSubjectId((prev) => prev || data.subjects[0]?.id || '');
  }, [data]);

  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [scores, setScores] = useState<AssessmentScore[]>([]);
  const [academicLoading, setAcademicLoading] = useState(false);
  const [academicError, setAcademicError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!yearId || !classId || !subjectId) {
      setAssessments([]);
      setScores([]);
      return;
    }
    let cancelled = false;
    setAcademicLoading(true);
    setAcademicError(null);
    getAssessments({ classId, subjectId, academicYearId: yearId })
      .then(async (list) => {
        const rows = await getAssessmentScores(list.map((item) => item.id));
        if (cancelled) return;
        setAssessments(list);
        setScores(rows);
      })
      .catch((caught) => {
        if (!cancelled) setAcademicError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setAcademicLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [yearId, classId, subjectId, refreshTick]);

  // ------------------------------------------------------------------
  // Mata pelajaran
  // ------------------------------------------------------------------
  const [subjectForm, setSubjectForm] = useState<SubjectForm | null>(null);
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [subjectFormError, setSubjectFormError] = useState<string | null>(null);

  const saveSubject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!subjectForm) return;
    if (subjectForm.name.trim().length < 2) {
      setSubjectFormError('Nama mata pelajaran minimal 2 karakter.');
      return;
    }
    setSubjectBusy(true);
    setSubjectFormError(null);
    try {
      if (subjectForm.id) {
        await updateSubject(subjectForm.id, { name: subjectForm.name, code: subjectForm.code });
      } else {
        await createSubject({ name: subjectForm.name, code: subjectForm.code });
      }
      setSubjectForm(null);
      reload();
    } catch (caught) {
      setSubjectFormError(errorMessage(caught));
    } finally {
      setSubjectBusy(false);
    }
  };

  const removeSubject = async (id: string, name: string) => {
    if (!window.confirm(`Hapus mata pelajaran "${name}"? Penilaian dan nilai terkait juga akan terhapus.`)) return;
    try {
      await deleteSubject(id);
      reload();
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  // ------------------------------------------------------------------
  // Guru pengampu
  // ------------------------------------------------------------------
  const [assignForm, setAssignForm] = useState({ subject_id: '', class_id: '', year_id: '', teacher_id: '' });
  const [assignBusy, setAssignBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setAssignForm((prev) => ({
      subject_id: prev.subject_id || data.subjects[0]?.id || '',
      class_id: prev.class_id || data.classes[0]?.id || '',
      year_id: prev.year_id || data.years.find((year) => year.is_active)?.id || data.years[0]?.id || '',
      teacher_id: prev.teacher_id
    }));
  }, [data]);

  const saveAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!assignForm.subject_id || !assignForm.class_id || !assignForm.year_id) return;
    setAssignBusy(true);
    try {
      const existing = data?.assignments.find(
        (item) =>
          item.subject_id === assignForm.subject_id &&
          item.class_id === assignForm.class_id &&
          item.academic_year_id === assignForm.year_id
      );
      await saveTeachingAssignment({
        id: existing?.id,
        subject_id: assignForm.subject_id,
        class_id: assignForm.class_id,
        academic_year_id: assignForm.year_id,
        teacher_id: assignForm.teacher_id || null
      });
      reload();
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setAssignBusy(false);
    }
  };

  const removeAssignment = async (id: string) => {
    if (!window.confirm('Hapus penugasan mengajar ini?')) return;
    try {
      await deleteTeachingAssignment(id);
      reload();
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  // ------------------------------------------------------------------
  // Penilaian & nilai
  // ------------------------------------------------------------------
  const [assessmentForm, setAssessmentForm] = useState<{
    title: string;
    kind: AssessmentKind;
    weight: string;
    maxScore: string;
    assessedOn: string;
  } | null>(null);
  const [assessmentBusy, setAssessmentBusy] = useState(false);
  const [assessmentFormError, setAssessmentFormError] = useState<string | null>(null);

  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(null);
  const activeAssessment = assessments.find((item) => item.id === activeAssessmentId) ?? null;
  const [scoreDraft, setScoreDraft] = useState<Record<string, string>>({});
  const [savingScores, setSavingScores] = useState(false);

  useEffect(() => {
    if (!activeAssessmentId) {
      setScoreDraft({});
      return;
    }
    const draft: Record<string, string> = {};
    scores
      .filter((row) => row.assessment_id === activeAssessmentId)
      .forEach((row) => {
        draft[row.student_id] = row.score === null ? '' : String(row.score);
      });
    setScoreDraft(draft);
  }, [activeAssessmentId, scores]);

  const classStudents = useMemo(
    () => (data?.students ?? []).filter((student) => student.class_id === classId && student.is_active),
    [data?.students, classId]
  );

  const openAssessmentForm = () => {
    setAssessmentFormError(null);
    setAssessmentForm({
      title: '',
      kind: 'tugas',
      weight: '1',
      maxScore: '100',
      assessedOn: todayInJakarta()
    });
  };

  const saveAssessment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!assessmentForm || !yearId || !classId || !subjectId) return;
    const weight = Number(assessmentForm.weight);
    const maxScore = Number(assessmentForm.maxScore);
    if (!assessmentForm.title.trim()) {
      setAssessmentFormError('Judul penilaian wajib diisi.');
      return;
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      setAssessmentFormError('Bobot harus lebih dari 0.');
      return;
    }
    if (!Number.isFinite(maxScore) || maxScore <= 0) {
      setAssessmentFormError('Nilai maksimum harus lebih dari 0.');
      return;
    }
    setAssessmentBusy(true);
    setAssessmentFormError(null);
    try {
      await createAssessment({
        subject_id: subjectId,
        class_id: classId,
        academic_year_id: yearId,
        title: assessmentForm.title.trim(),
        kind: assessmentForm.kind,
        weight,
        max_score: maxScore,
        assessed_on: assessmentForm.assessedOn
      });
      setAssessmentForm(null);
      setRefreshTick((tick) => tick + 1);
    } catch (caught) {
      setAssessmentFormError(errorMessage(caught));
    } finally {
      setAssessmentBusy(false);
    }
  };

  const removeAssessment = async (item: Assessment) => {
    if (!window.confirm(`Hapus penilaian "${item.title}" beserta seluruh nilainya?`)) return;
    try {
      await deleteAssessment(item.id);
      if (activeAssessmentId === item.id) setActiveAssessmentId(null);
      setRefreshTick((tick) => tick + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  const saveScores = async () => {
    if (!activeAssessment) return;
    const rows = classStudents.map((student) => {
      const raw = (scoreDraft[student.id] ?? '').trim().replace(',', '.');
      if (raw === '') return { student_id: student.id, score: null };
      const parsed = Number(raw);
      return {
        student_id: student.id,
        score: Number.isFinite(parsed) ? Math.min(activeAssessment.max_score, Math.max(0, parsed)) : null
      };
    });
    setSavingScores(true);
    try {
      await saveAssessmentScores(activeAssessment.id, rows);
      setRefreshTick((tick) => tick + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setSavingScores(false);
    }
  };

  const scoresByStudent = useMemo(() => {
    const map = new Map<string, Map<string, number | null>>();
    for (const row of scores) {
      if (!map.has(row.student_id)) map.set(row.student_id, new Map());
      map.get(row.student_id)!.set(row.assessment_id, row.score);
    }
    return map;
  }, [scores]);

  const rekapRows = useMemo(
    () =>
      classStudents.map((student) => {
        const entries = assessments.map((item) => ({
          score: scoresByStudent.get(student.id)?.get(item.id) ?? null,
          maxScore: item.max_score,
          weight: item.weight
        }));
        return { student, average: weightedAverage(entries) };
      }),
    [assessments, classStudents, scoresByStudent]
  );

  const hasFilter = Boolean(yearId && classId && subjectId);

  return (
    <>
      <PageHeader
        title="Akademik"
        subtitle="Mata pelajaran, guru pengampu, penilaian, dan rekap nilai siswa."
      />
      <ErrorBanner message={error} />
      {loading && <LoadingState />}
      {!loading && data && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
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

          {tab === 'mapel' && (
            <>
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Mata pelajaran</h2>
                  <Button disabled={!canWrite} onClick={() => { setSubjectFormError(null); setSubjectForm({ id: null, name: '', code: '' }); }}>
                    <Plus className="h-4 w-4" /> Tambah mapel
                  </Button>
                </div>
                {data.subjects.length === 0 ? (
                  <EmptyState title="Belum ada mata pelajaran" description="Tambahkan mata pelajaran terlebih dahulu." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[480px] text-left text-sm">
                      <thead className="text-xs uppercase text-slate-500">
                        <tr>
                          <th className="py-2">Nama</th>
                          <th className="py-2">Kode</th>
                          <th className="py-2 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.subjects.map((subject) => (
                          <tr key={subject.id}>
                            <td className="py-2 font-medium">{subject.name}</td>
                            <td className="py-2 text-slate-500">{subject.code || '–'}</td>
                            <td className="py-2 text-right">
                              <div className="inline-flex gap-1">
                                <button
                                  type="button"
                                  aria-label={`Ubah ${subject.name}`}
                                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                                  onClick={() => { setSubjectFormError(null); setSubjectForm({ id: subject.id, name: subject.name, code: subject.code }); }}
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Hapus ${subject.name}`}
                                  className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                                  onClick={() => removeSubject(subject.id, subject.name)}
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
                )}
              </Card>

              <Card>
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Guru pengampu</h2>
                <form onSubmit={saveAssignment} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <Field label="Mata pelajaran">
                    <SelectInput
                      value={assignForm.subject_id}
                      onChange={(event) => setAssignForm({ ...assignForm, subject_id: event.target.value })}
                    >
                      {data.subjects.map((subject) => (
                        <option key={subject.id} value={subject.id}>{subject.name}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field label="Kelas">
                    <SelectInput
                      value={assignForm.class_id}
                      onChange={(event) => setAssignForm({ ...assignForm, class_id: event.target.value })}
                    >
                      {data.classes.map((item) => (
                        <option key={item.id} value={item.id}>{item.name}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field label="Tahun pelajaran">
                    <SelectInput
                      value={assignForm.year_id}
                      onChange={(event) => setAssignForm({ ...assignForm, year_id: event.target.value })}
                    >
                      {data.years.map((year) => (
                        <option key={year.id} value={year.id}>{year.name} · Sem {year.semester}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field label="Guru">
                    <SelectInput
                      value={assignForm.teacher_id}
                      onChange={(event) => setAssignForm({ ...assignForm, teacher_id: event.target.value })}
                    >
                      <option value="">– Belum ditentukan –</option>
                      {data.teachers.map((teacher) => (
                        <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <div className="flex items-end">
                    <Button type="submit" disabled={!canWrite || assignBusy || data.subjects.length === 0} className="w-full">
                      {assignBusy ? 'Menyimpan…' : 'Simpan pengampu'}
                    </Button>
                  </div>
                </form>

                <div className="mt-4 overflow-x-auto">
                                  {(() => {
                  const issues = detectTeachingAssignmentIssues(data.assignments, {
                    className: (id) => data.classes.find((item) => item.id === id)?.name ?? id,
                    subjectName: (id) => data.subjects.find((item) => item.id === id)?.name ?? id,
                    teacherName: (id) => data.teachers.find((item) => item.id === id)?.full_name ?? 'guru'
                  });
                  return issues.length > 0 ? (
                    <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
                      <p className="font-semibold">Periksa penugasan mengajar:</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5">
                        {issues.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null;
                })()}
{data.assignments.length === 0 ? (
                    <p className="text-sm text-slate-500">Belum ada penugasan mengajar.</p>
                  ) : (
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead className="text-xs uppercase text-slate-500">
                        <tr>
                          <th className="py-2">Mata pelajaran</th>
                          <th className="py-2">Kelas</th>
                          <th className="py-2">Guru</th>
                          <th className="py-2">Tahun</th>
                          <th className="py-2 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.assignments.map((item) => (
                          <tr key={item.id}>
                            <td className="py-2 font-medium">
                              {data.subjects.find((subject) => subject.id === item.subject_id)?.name ?? '–'}
                            </td>
                            <td className="py-2">{data.classes.find((kelas) => kelas.id === item.class_id)?.name ?? '–'}</td>
                            <td className="py-2">
                              {item.teacher_id
                                ? data.teachers.find((teacher) => teacher.id === item.teacher_id)?.full_name ?? 'Guru'
                                : <span className="text-slate-400">Belum ditentukan</span>}
                            </td>
                            <td className="py-2 text-slate-500">
                              {data.years.find((year) => year.id === item.academic_year_id)?.name ?? '–'}
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                aria-label="Hapus penugasan"
                                className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                                onClick={() => removeAssignment(item.id)}
                              >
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
            </>
          )}

          {tab !== 'mapel' && (
            <Card>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Tahun pelajaran">
                  <SelectInput value={yearId} onChange={(event) => setYearId(event.target.value)}>
                    {data.years.map((year) => (
                      <option key={year.id} value={year.id}>{year.name} · Sem {year.semester}</option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="Kelas">
                  <SelectInput value={classId} onChange={(event) => setClassId(event.target.value)}>
                    {data.classes.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="Mata pelajaran">
                  <SelectInput value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
                    {data.subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>{subject.name}</option>
                    ))}
                  </SelectInput>
                </Field>
              </div>
              {!hasFilter && (
                <p className="mt-3 text-sm text-slate-500">
                  Pilih tahun pelajaran, kelas, dan mata pelajaran (tambah mapel bila belum ada).
                </p>
              )}
              <ErrorBanner message={academicError} />
              {hasFilter && academicLoading && <LoadingState label="Memuat penilaian…" />}
            </Card>
          )}

          {tab === 'nilai' && hasFilter && !academicLoading && (
            <>
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Daftar penilaian</h2>
                  <Button disabled={!canWrite} onClick={openAssessmentForm}>
                    <Plus className="h-4 w-4" /> Tambah penilaian
                  </Button>
                </div>
                {assessments.length === 0 ? (
                  <EmptyState title="Belum ada penilaian" description="Buat penilaian untuk kelas dan mapel ini." />
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {assessments.map((item) => (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                          activeAssessmentId === item.id ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => setActiveAssessmentId(item.id === activeAssessmentId ? null : item.id)}
                        >
                          <p className="truncate text-sm font-semibold text-slate-800">{item.title}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <Badge tone="info">{assessmentKindLabel(item.kind)}</Badge>
                            <span>bobot {item.weight}</span>
                            <span>· maks {item.max_score}</span>
                            <span>· {formatDisplayDate(item.assessed_on)}</span>
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${item.title}`}
                          className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                          onClick={() => removeAssessment(item)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {activeAssessment && (
                <Card>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">
                        Nilai · {activeAssessment.title}{' '}
                        <Badge tone="info">{assessmentKindLabel(activeAssessment.kind)}</Badge>
                      </h2>
                      <p className="text-xs text-slate-500">
                        Maks {activeAssessment.max_score} · bobot {activeAssessment.weight} · isi kosong untuk menghapus nilai.
                      </p>
                    </div>
                    <Button onClick={saveScores} disabled={!canWrite || savingScores || classStudents.length === 0}>
                      {savingScores ? 'Menyimpan…' : 'Simpan nilai'}
                    </Button>
                  </div>
                  {classStudents.length === 0 ? (
                    <EmptyState title="Tidak ada siswa aktif" description="Kelas ini belum memiliki siswa aktif." />
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {classStudents.map((student) => (
                        <label key={student.id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                          <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{student.full_name}</span>
                          <input
                            type="number"
                            min={0}
                            max={activeAssessment.max_score}
                            step="0.01"
                            inputMode="decimal"
                            aria-label={`Nilai ${student.full_name}`}
                            value={scoreDraft[student.id] ?? ''}
                            onChange={(event) =>
                              setScoreDraft({ ...scoreDraft, [student.id]: event.target.value })
                            }
                            className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-600/15"
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </>
          )}

          {tab === 'rekap' && hasFilter && !academicLoading && (
            <Card>
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Rekap nilai</h2>
              {assessments.length === 0 ? (
                <EmptyState title="Belum ada penilaian" description="Buat penilaian di tab Penilaian terlebih dahulu." />
              ) : classStudents.length === 0 ? (
                <EmptyState title="Tidak ada siswa aktif" description="Kelas ini belum memiliki siswa aktif." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr>
                        <th className="sticky left-0 bg-white py-2 pr-3">Siswa</th>
                        {assessments.map((item) => (
                          <th key={item.id} className="px-2 py-2 text-center" title={`${item.title} (bobot ${item.weight})`}>
                            {assessmentKindShort(item.kind)}
                            <span className="block text-[10px] font-normal normal-case text-slate-400">b{item.weight}</span>
                          </th>
                        ))}
                        <th className="px-2 py-2 text-center">Nilai</th>
                        <th className="px-2 py-2 text-center">Predikat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rekapRows.map(({ student, average }) => (
                        <tr key={student.id}>
                          <td className="sticky left-0 bg-white py-2 pr-3 font-medium">{student.full_name}</td>
                          {assessments.map((item) => (
                            <td key={item.id} className="px-2 py-2 text-center text-slate-600">
                              {scoresByStudent.get(student.id)?.get(item.id) ?? '–'}
                            </td>
                          ))}
                          <td className="px-2 py-2 text-center font-semibold">{average ?? '–'}</td>
                          <td className="px-2 py-2 text-center">
                            {average === null ? '–' : <Badge tone={average >= 75 ? 'success' : average >= 60 ? 'warning' : 'danger'}>{gradeLetter(average)}</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      <Modal title={subjectForm?.id ? 'Ubah mata pelajaran' : 'Tambah mata pelajaran'} open={subjectForm !== null} onClose={() => setSubjectForm(null)}>
        {subjectForm && (
          <form onSubmit={saveSubject} className="space-y-3">
            <Field label="Nama mata pelajaran">
              <TextInput
                value={subjectForm.name}
                onChange={(event) => setSubjectForm({ ...subjectForm, name: event.target.value })}
                placeholder="Contoh: Matematika"
                autoFocus
              />
            </Field>
            <Field label="Kode (opsional)">
              <TextInput
                value={subjectForm.code}
                onChange={(event) => setSubjectForm({ ...subjectForm, code: event.target.value })}
                placeholder="Contoh: MTK"
              />
            </Field>
            {subjectFormError && <p className="text-sm text-rose-600">{subjectFormError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setSubjectForm(null)}>Batal</Button>
              <Button type="submit" disabled={!canWrite || subjectBusy}>{subjectBusy ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal title="Tambah penilaian" open={assessmentForm !== null} onClose={() => setAssessmentForm(null)}>
        {assessmentForm && (
          <form onSubmit={saveAssessment} className="space-y-3">
            <Field label="Judul penilaian">
              <TextInput
                value={assessmentForm.title}
                onChange={(event) => setAssessmentForm({ ...assessmentForm, title: event.target.value })}
                placeholder="Contoh: Ulangan Bab 3"
                autoFocus
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Jenis">
                <SelectInput
                  value={assessmentForm.kind}
                  onChange={(event) => setAssessmentForm({ ...assessmentForm, kind: event.target.value as AssessmentKind })}
                >
                  {ASSESSMENT_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>{kind.label}</option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Tanggal">
                <TextInput
                  type="date"
                  value={assessmentForm.assessedOn}
                  onChange={(event) => setAssessmentForm({ ...assessmentForm, assessedOn: event.target.value })}
                />
              </Field>
              <Field label="Bobot">
                <TextInput
                  type="number"
                  min={0.01}
                  max={100}
                  step="0.01"
                  value={assessmentForm.weight}
                  onChange={(event) => setAssessmentForm({ ...assessmentForm, weight: event.target.value })}
                />
              </Field>
              <Field label="Nilai maksimum">
                <TextInput
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={assessmentForm.maxScore}
                  onChange={(event) => setAssessmentForm({ ...assessmentForm, maxScore: event.target.value })}
                />
              </Field>
            </div>
            {assessmentFormError && <p className="text-sm text-rose-600">{assessmentFormError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setAssessmentForm(null)}>Batal</Button>
              <Button type="submit" disabled={!canWrite || assessmentBusy}>{assessmentBusy ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
