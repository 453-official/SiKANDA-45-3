import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { GraduationCap, Printer, Search } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingState,
  PageHeader,
  SelectInput,
  TextInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useSchoolSettings } from '../../hooks/useSchoolSettings';
import { getAcademicYears, getClasses, getStudents, getSubjects, getTeachers } from '../../lib/api';
import { groupScoresBySemester, type SemesterScoreGroup, type SemesterScoreInput } from '../../lib/studentRecord';
import { schoolLevelLabel, splitPostalCode } from '../../lib/siasDocuments';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import type { AcademicYear, ClassRow, SchoolSettings, Student } from '../../lib/types';

const formatNilai = (value: number) =>
  value.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

interface ScoreRow {
  score: number | null;
  student_id: string;
  assessments: {
    title: string;
    max_score: number;
    academic_year_id: string | null;
    subject_id: string | null;
  } | null;
}

function toSemesterInputs(rows: ScoreRow[]): SemesterScoreInput[] {
  return rows
    .filter((row) => row.assessments && row.score !== null)
    .map((row) => ({
      title: row.assessments?.title ?? '-',
      score: Number(row.score),
      maxScore: Number(row.assessments?.max_score ?? 100),
      academicYearId: row.assessments?.academic_year_id ?? null,
      subjectId: row.assessments?.subject_id ?? null
    }));
}

function PrintLetterhead({ settings, logoUrl }: { settings: SchoolSettings | null; logoUrl: string | null }) {
  const kopAddress = splitPostalCode(settings?.address ?? '');
  const schoolName = settings?.school_name ?? '';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '5mm', borderBottom: '2px double #111', paddingBottom: '2mm' }}>
      {logoUrl && <img src={logoUrl} alt="" style={{ width: '22mm', height: 'auto', objectFit: 'contain' }} />}
      <div style={{ flex: 1, textAlign: 'center', lineHeight: 1.3 }}>
        {schoolLevelLabel(schoolName) && (
          <p style={{ fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: '9pt' }}>{schoolLevelLabel(schoolName)}</p>
        )}
        <p style={{ fontWeight: 800, fontSize: '15pt', textTransform: 'uppercase', lineHeight: 1.2 }}>{schoolName}</p>
        {kopAddress.mainAddress && <p style={{ fontSize: '8pt', lineHeight: 1.35 }}>Alamat : {kopAddress.mainAddress}</p>}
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
  );
}

function PrintSemesterTable({ group }: { group: SemesterScoreGroup }) {
  const td: React.CSSProperties = { padding: '1.2mm', borderBottom: '1px solid #eee' };
  return (
    <div style={{ marginTop: '3mm', breakInside: 'avoid' }}>
      <p style={{ fontWeight: 700, fontSize: '11pt' }}>
        {group.yearLabel}
        {group.semester !== null ? ` — Semester ${group.semester}` : ''} (rata-rata {formatNilai(group.average)})
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
            <th style={{ ...td, width: '10mm' }}>No</th>
            <th style={td}>Mata Pelajaran</th>
            <th style={{ ...td, textAlign: 'right', width: '26mm' }}>Nilai</th>
            <th style={td}>Capaian (rincian penilaian)</th>
          </tr>
        </thead>
        <tbody>
          {group.subjects.map((subject, index) => (
            <tr key={subject.subjectName}>
              <td style={td}>{index + 1}</td>
              <td style={td}>{subject.subjectName}</td>
              <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{formatNilai(subject.average)}</td>
              <td style={td}>{subject.assessments.map((a) => `${a.title}: ${a.score}/${a.maxScore}`).join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface ClassPrintStudent {
  student: Student;
  groups: SemesterScoreGroup[];
}

export function StudentScoresPage() {
  const { settings, logoUrl } = useSchoolSettings();
  const [searchParams] = useSearchParams();
  const { data, loading, error } = useAsyncData(async () => {
    const [years, classes, students, subjects, teachers] = await Promise.all([
      getAcademicYears(),
      getClasses(),
      getStudents(),
      getSubjects(),
      getTeachers()
    ]);
    return { years, classes, students, subjects, teachers };
  }, []);

  const [yearId, setYearId] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('siswa'));
  const [selectedScores, setSelectedScores] = useState<SemesterScoreInput[]>([]);
  const [scoresLoading, setScoresLoading] = useState(false);
  const [scoresError, setScoresError] = useState<string | null>(null);
  const [printKind, setPrintKind] = useState<'siswa' | 'kelas' | null>(null);
  const [classPrint, setClassPrint] = useState<ClassPrintStudent[] | null>(null);
  const [printBusy, setPrintBusy] = useState(false);

  const years: AcademicYear[] = useMemo(() => data?.years ?? [], [data?.years]);
  const allClasses: ClassRow[] = useMemo(() => data?.classes ?? [], [data?.classes]);
  const students: Student[] = useMemo(() => data?.students ?? [], [data?.students]);
  const subjects = useMemo(() => data?.subjects ?? [], [data?.subjects]);
  const teachers = useMemo(() => data?.teachers ?? [], [data?.teachers]);

  useEffect(() => {
    if (!yearId && years.length > 0) {
      setYearId(years.find((y) => y.is_active)?.id ?? years[0].id);
    }
  }, [years, yearId]);

  const yearClasses = useMemo(
    () => allClasses.filter((c) => c.academic_year_id === yearId).sort((a, b) => a.name.localeCompare(b.name)),
    [allClasses, yearId]
  );

  useEffect(() => {
    setClassFilter('all');
  }, [yearId]);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students
      .filter((s) => classFilter === 'all' || s.class_id === classFilter)
      .filter(
        (s) =>
          !term ||
          s.full_name.toLowerCase().includes(term) ||
          (s.nis ?? '').includes(term) ||
          (s.nisn ?? '').includes(term)
      )
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [students, classFilter, search]);

  const selected = students.find((s) => s.id === selectedId) ?? null;
  const classNameOf = (id: string | null) => allClasses.find((c) => c.id === id)?.name ?? '-';
  const homeroomNameOf = (student: Student) => {
    const homeroomId = allClasses.find((c) => c.id === student.class_id)?.homeroom_teacher_id;
    return homeroomId ? (teachers.find((tc) => tc.id === homeroomId)?.full_name ?? '-') : '-';
  };

  useEffect(() => {
    if (!selectedId) {
      setSelectedScores([]);
      return;
    }
    let active = true;
    const load = async () => {
      setScoresLoading(true);
      setScoresError(null);
      try {
        const { data: rows, error: scoreError } = await requireSupabase()
          .from('assessment_scores')
          .select('score, student_id, assessments(title, max_score, academic_year_id, subject_id)')
          .eq('student_id', selectedId);
        if (scoreError) throw new Error(scoreError.message);
        if (active) setSelectedScores(toSemesterInputs((rows ?? []) as unknown as ScoreRow[]));
      } catch (caught) {
        if (active) setScoresError(errorMessage(caught));
      } finally {
        if (active) setScoresLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [selectedId]);

  const selectedGroups = useMemo(
    () => groupScoresBySemester(selectedScores, years, subjects),
    [selectedScores, years, subjects]
  );

  useEffect(() => {
    if (!printKind) return;
    if (printKind === 'kelas' && !classPrint) return;
    const close = () => {
      setPrintKind(null);
      setClassPrint(null);
    };
    window.addEventListener('afterprint', close);
    const timer = window.setTimeout(() => window.print(), 300);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', close);
    };
  }, [printKind, classPrint]);

  const prepareClassPrint = async () => {
    if (classFilter === 'all') return;
    setPrintBusy(true);
    setScoresError(null);
    try {
      const list = filteredStudents.filter((s) => s.is_active);
      const byStudent = new Map<string, SemesterScoreInput[]>();
      if (list.length > 0) {
        const { data: rows, error: scoreError } = await requireSupabase()
          .from('assessment_scores')
          .select('score, student_id, assessments(title, max_score, academic_year_id, subject_id)')
          .in(
            'student_id',
            list.map((s) => s.id)
          );
        if (scoreError) throw new Error(scoreError.message);
        const grouped = new Map<string, ScoreRow[]>();
        for (const row of (rows ?? []) as unknown as ScoreRow[]) {
          grouped.set(row.student_id, [...(grouped.get(row.student_id) ?? []), row]);
        }
        for (const [studentId, studentRows] of grouped.entries()) {
          byStudent.set(studentId, toSemesterInputs(studentRows));
        }
      }
      setClassPrint(
        list.map((student) => ({
          student,
          groups: groupScoresBySemester(byStudent.get(student.id) ?? [], years, subjects)
        }))
      );
      setPrintKind('kelas');
    } catch (caught) {
      setScoresError(errorMessage(caught));
    } finally {
      setPrintBusy(false);
    }
  };

  const printDate = todayInJakarta();

  const renderReport = (
    student: Student,
    groups: SemesterScoreGroup[],
    key: string,
    breakAfter?: React.CSSProperties['breakAfter']
  ) => (
    <div key={key} className="print-page" style={{ breakAfter }}>
      <div
        style={{
          boxSizing: 'border-box',
          width: '210mm',
          minHeight: '297mm',
          padding: '15mm',
          background: '#ffffff',
          color: '#111111',
          fontFamily: "'Times New Roman', Times, serif",
          fontSize: '11pt',
          lineHeight: 1.4
        }}
      >
        <PrintLetterhead settings={settings} logoUrl={logoUrl} />
        <p style={{ marginTop: '5mm', textAlign: 'center', fontWeight: 800, fontSize: '14pt', letterSpacing: '0.06em' }}>
          RAPOR SISWA
        </p>
        <table style={{ marginTop: '3mm', fontSize: '10.5pt' }}>
          <tbody>
            {[
              ['Nama', student.full_name],
              ['NISN / NIS', `${student.nisn ?? '-'} / ${student.nis ?? '-'}`],
              ['Kelas', classNameOf(student.class_id)],
              ['Wali kelas', homeroomNameOf(student)]
            ].map(([label, value]) => (
              <tr key={label}>
                <td style={{ padding: '0.6mm 3mm 0.6mm 0', width: '32mm', color: '#333' }}>{label}</td>
                <td style={{ padding: '0.6mm 0' }}>: {value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {groups.length === 0 ? (
          <p style={{ marginTop: '4mm', fontSize: '10pt' }}>Belum ada nilai tercatat untuk siswa ini.</p>
        ) : (
          groups.map((group) => <PrintSemesterTable key={`${group.yearId ?? 'tanpa'}|${group.semester ?? 0}`} group={group} />)
        )}
        <div style={{ marginTop: '10mm', width: '45%', marginLeft: 'auto', textAlign: 'left' }}>
          <p>Ditetapkan di : Kab. Lamongan</p>
          <p>Pada tanggal : {formatDisplayDate(printDate)}</p>
          <p>Kepala Sekolah,</p>
          <div style={{ height: '16mm' }} />
          <p style={{ fontWeight: 700, textDecoration: 'underline' }}>{settings?.principal_name || '-'}</p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Nilai Siswa per Semester"
        subtitle="Kumpulan nilai rapor digital per siswa dan per kelas, dari penilaian di menu Akademik."
        action={
          <Button
            variant="secondary"
            disabled={classFilter === 'all' || filteredStudents.filter((s) => s.is_active).length === 0}
            loading={printBusy}
            onClick={() => void prepareClassPrint()}
          >
            <Printer className="h-4 w-4" aria-hidden /> Cetak rapor sekelas
          </Button>
        }
      />
      <ErrorBanner message={error ?? scoresError} />

      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Tahun pelajaran">
            <SelectInput value={yearId} onChange={(e) => setYearId(e.target.value)} aria-label="Tahun pelajaran">
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name} · Semester {year.semester}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Kelas">
            <SelectInput value={classFilter} onChange={(e) => setClassFilter(e.target.value)} aria-label="Filter kelas">
              <option value="all">Semua kelas</option>
              {yearClasses.map((kelas) => (
                <option key={kelas.id} value={kelas.id}>
                  {kelas.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Cari siswa">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <TextInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nama, NIS, atau NISN…"
                className="pl-9"
                aria-label="Cari siswa"
              />
            </div>
          </Field>
        </div>
        {classFilter === 'all' && (
          <p className="mt-2 text-xs text-slate-400">Pilih kelas tertentu pada filter untuk mencetak rapor sekelas.</p>
        )}
      </Card>

      {loading ? (
        <LoadingState label="Memuat data nilai siswa…" />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Card>
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <GraduationCap className="h-4 w-4 text-brand-700" aria-hidden /> Daftar siswa ({filteredStudents.length})
            </h2>
            {filteredStudents.length === 0 ? (
              <EmptyState title="Tidak ada siswa" description="Ubah tahun pelajaran, kelas, atau kata pencarian." />
            ) : (
              <ul className="mt-3 max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
                {filteredStudents.map((student) => (
                  <li key={student.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(student.id)}
                      aria-pressed={selectedId === student.id}
                      className={`flex w-full items-center gap-2 py-2.5 text-left transition hover:text-brand-800 ${
                        selectedId === student.id ? 'rounded-lg bg-brand-50 px-2 font-semibold text-brand-900' : ''
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{student.full_name}</span>
                        <span className="block text-xs text-slate-500">
                          {student.nisn ?? '-'} / {student.nis ?? '-'} · {classNameOf(student.class_id)}
                        </span>
                      </span>
                      <Badge tone={student.is_active ? 'success' : 'neutral'}>{student.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="lg:col-span-2">
            {!selected ? (
              <EmptyState
                title="Pilih siswa"
                description="Pilih siswa pada daftar untuk melihat kumpulan nilai per semesternya."
              />
            ) : scoresLoading ? (
              <LoadingState label="Memuat nilai siswa…" />
            ) : (
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-slate-900">{selected.full_name}</h2>
                    <p className="text-sm text-slate-500">
                      {selected.nisn ?? '-'} / {selected.nis ?? '-'} · Kelas {classNameOf(selected.class_id)} · Wali kelas{' '}
                      {homeroomNameOf(selected)}
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => setPrintKind('siswa')}>
                    <Printer className="h-4 w-4" aria-hidden /> Cetak rapor siswa
                  </Button>
                </div>

                {selectedGroups.length === 0 ? (
                  <div className="mt-4">
                    <EmptyState
                      title="Belum ada nilai"
                      description="Siswa ini belum memiliki penilaian. Nilai yang diinput guru di menu Akademik akan terkumpul di sini per semester."
                    />
                  </div>
                ) : (
                  selectedGroups.map((group) => (
                    <div key={group.yearId ?? 'tanpa-tahun'} className="mt-5">
                      <h3 className="font-semibold text-slate-800">
                        {group.yearLabel}
                        {group.semester !== null ? ` · Semester ${group.semester}` : ''}
                        <span className="ml-2 text-sm font-normal text-slate-500">
                          rata-rata {formatNilai(group.average)} dari {group.count} penilaian
                        </span>
                      </h3>
                      <div className="mt-2 overflow-x-auto">
                        <table className="w-full min-w-[560px] text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                              <th className="py-2 pr-3">Mata pelajaran</th>
                              <th className="py-2 pr-3 text-right">Nilai rata-rata</th>
                              <th className="py-2 pr-3 text-right">Penilaian</th>
                              <th className="py-2">Capaian (rincian)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.subjects.map((s) => (
                              <tr key={s.subjectName} className="border-b border-slate-100 align-top">
                                <td className="py-2 pr-3 font-medium">{s.subjectName}</td>
                                <td className="py-2 pr-3 text-right font-bold tabular-nums">{formatNilai(s.average)}</td>
                                <td className="py-2 pr-3 text-right tabular-nums">{s.count}</td>
                                <td className="py-2 text-xs text-slate-500">
                                  {s.assessments.map((a) => `${a.title}: ${a.score}/${a.maxScore}`).join(' · ')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))
                )}
                <p className="mt-4 text-xs text-slate-400">
                  Nilai per mata pelajaran adalah rata-rata ternormalisasi (skor ÷ skor maks × 100). Perubahan nilai dilakukan di menu Akademik.
                </p>
              </Card>
            )}
          </div>
        </div>
      )}

      {printKind === 'siswa' &&
        selected &&
        createPortal(
          <div className="print-sheet-root">
            <style>{'@page { size: A4 portrait; margin: 0; }'}</style>
            {renderReport(selected, selectedGroups, selected.id)}
          </div>,
          document.body
        )}
      {printKind === 'kelas' &&
        classPrint &&
        createPortal(
          <div className="print-sheet-root">
            <style>{'@page { size: A4 portrait; margin: 0; }'}</style>
            {classPrint.map((entry, i) =>
              renderReport(entry.student, entry.groups, entry.student.id, i === classPrint.length - 1 ? 'auto' : 'page')
            )}
          </div>,
          document.body
        )}
    </>
  );
}
