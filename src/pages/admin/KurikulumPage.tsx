import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  GraduationCap,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
  Users
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  SelectInput,
  StorageBar, SummaryRows, SummaryPanel,
  TextInput,
  TextareaInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { useSchoolSettings } from '../../hooks/useSchoolSettings';
import {
  createCurriculumEntry,
  deleteCurriculumEntry,
  getAcademicYears,
  getClasses,
  getCurriculumEntries,
  getStudents,
  getSubjects,
  getTeacherSubjects,
  getTeachers,
  getTeachingAssignments,
  insertCurriculumEntries,
  moveStudentsToClass,
  saveTeacherSubjects,
  updateClassRombel,
  updateCurriculumEntry
} from '../../lib/api';
import { errorMessage } from '../../lib/supabase';
import {
  CURRICULUM_GROUPS,
  CURRICULUM_GRADES,
  MAX_TEACHING_JP,
  MIN_TEACHING_JP,
  buildAttendanceNumbers,
  computeClassLoads,
  computeSubjectLoads,
  computeTeacherLoads,
  curriculumGroupLabel,
  effectiveCapacity,
  planTemplateEntries,
  rombelStatus,
  validateClassCapacity,
  validateJpPerWeek,
  type NumberedStudent,
  type RombelStatus,
  type TeacherLoadStatus
} from '../../lib/curriculum';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import { splitPostalCode } from '../../lib/siasDocuments';
import { TimetablePanel } from './TimetablePanel';
import { PiketPanel } from './PiketPanel';
import { DokumenPanel } from './DokumenPanel';
import type {
  AcademicYear,
  ClassRow,
  CurriculumEntry,
  CurriculumGroup,
  Profile,
  SchoolSettings,
  Student,
  Subject,
  TeacherSubject,
  TeachingAssignment
} from '../../lib/types';

type Tab = 'rombel' | 'jam' | 'jadwal' | 'piket' | 'dokumen';
type PrintTarget = 'rombel' | 'sk' | 'jtm' | null;

interface EntryForm {
  id: string | null;
  grade_level: number;
  subject_id: string;
  subject_name: string;
  jp: string;
  group: CurriculumGroup;
  note: string;
  sort_order: number;
}

interface RombelForm {
  classId: string;
  capacity: string;
  homeroom: string;
}

const TEACHING_TABS: Array<{ id: Tab; label: string; icon: typeof Users }> = [
  { id: 'rombel', label: 'Rombel', icon: Users },
  { id: 'jam', label: 'Jam Mengajar', icon: BookOpen },
  { id: 'jadwal', label: 'Jadwal Pelajaran', icon: CalendarDays },
  { id: 'piket', label: 'Piket', icon: ClipboardList },
  { id: 'dokumen', label: 'Dokumen & Impor', icon: FileSpreadsheet }
];

const ROMBEL_STATUS_LABEL: Record<RombelStatus, string> = {
  kosong: 'Kosong',
  tersedia: 'Tersedia',
  penuh: 'Penuh',
  lebih: 'Melebihi kapasitas'
};

const ROMBEL_STATUS_TONE: Record<RombelStatus, 'neutral' | 'success' | 'warning' | 'danger'> = {
  kosong: 'neutral',
  tersedia: 'success',
  penuh: 'warning',
  lebih: 'danger'
};

const LOAD_STATUS_LABEL: Record<TeacherLoadStatus, string> = {
  kurang: 'Kurang',
  cukup: 'Cukup',
  lebih: 'Lebih'
};

const LOAD_STATUS_TONE: Record<TeacherLoadStatus, 'warning' | 'success' | 'danger'> = {
  kurang: 'warning',
  cukup: 'success',
  lebih: 'danger'
};

const PRINT_PAGE_STYLE = {
  boxSizing: 'border-box' as const,
  width: '210mm',
  minHeight: '297mm',
  padding: '15mm',
  background: '#ffffff',
  color: '#111111',
  fontFamily: "'Times New Roman', Times, serif",
  fontSize: '11pt',
  lineHeight: 1.4
};

function PrintLetterhead({
  settings,
  logoUrl
}: {
  settings: SchoolSettings | null;
  logoUrl: string | null;
}) {
  const kopAddress = splitPostalCode(settings?.address ?? '');
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '5mm', borderBottom: '2px double #111', paddingBottom: '2mm' }}>
      {logoUrl && <img src={logoUrl} alt="" style={{ width: '22mm', height: 'auto', objectFit: 'contain' }} />}
      <div style={{ flex: 1, textAlign: 'center', lineHeight: 1.3 }}>
        <p style={{ fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: '9pt' }}>Sekolah Menengah Pertama</p>
        <p style={{ fontWeight: 800, fontSize: '15pt', textTransform: 'uppercase', lineHeight: 1.2 }}>{settings?.school_name}</p>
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

function PrintSignature({
  settings,
  date
}: {
  settings: SchoolSettings | null;
  date: string;
}) {
  return (
    <div style={{ marginTop: '10mm', width: '45%', marginLeft: 'auto', textAlign: 'left' }}>
      <p>Ditetapkan di : Kab. Lamongan</p>
      <p>Pada tanggal : {formatDisplayDate(date)}</p>
      <p>Kepala Sekolah,</p>
      <div style={{ height: '16mm' }} />
      <p style={{ fontWeight: 700, textDecoration: 'underline' }}>{settings?.principal_name || '-'}</p>
    </div>
  );
}

export function KurikulumPage() {
  const { settings, logoUrl } = useSchoolSettings();
  const canWrite = useAdminModuleWrite('kurikulum');

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [years, classes, students, subjects, teachers, assignments, entries, teacherSubjects] = await Promise.all([
      getAcademicYears(),
      getClasses(),
      getStudents(),
      getSubjects(),
      getTeachers(),
      getTeachingAssignments(),
      getCurriculumEntries(),
      getTeacherSubjects()
    ]);
    return { years, classes, students, subjects, teachers, assignments, entries, teacherSubjects };
  }, []);

  const [tab, setTab] = useState<Tab>('rombel');
  const [yearId, setYearId] = useState('');
  const [printTarget, setPrintTarget] = useState<PrintTarget>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal state
  const [entryForm, setEntryForm] = useState<EntryForm | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [rombelForm, setRombelForm] = useState<RombelForm | null>(null);
  const [rombelError, setRombelError] = useState<string | null>(null);
  const [authorityTeacher, setAuthorityTeacher] = useState<Profile | null>(null);
  const [authoritySelection, setAuthoritySelection] = useState<Set<string>>(new Set());
  const [authorityError, setAuthorityError] = useState<string | null>(null);

  // Pilihan siswa untuk pindah kelas massal
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [targetClassId, setTargetClassId] = useState('');
  const [selectedGrade, setSelectedGrade] = useState<number>(7);

  const years = useMemo<AcademicYear[]>(() => data?.years ?? [], [data]);
  const allClasses = useMemo<ClassRow[]>(() => data?.classes ?? [], [data]);
  const allStudents = useMemo<Student[]>(() => data?.students ?? [], [data]);
  const subjects = useMemo<Subject[]>(() => data?.subjects ?? [], [data]);
  const teachers = useMemo<Profile[]>(() => data?.teachers ?? [], [data]);
  const allAssignments = useMemo<TeachingAssignment[]>(() => data?.assignments ?? [], [data]);
  const allEntries = useMemo<CurriculumEntry[]>(() => data?.entries ?? [], [data]);
  const teacherSubjects = useMemo<TeacherSubject[]>(() => data?.teacherSubjects ?? [], [data]);

  useEffect(() => {
    if (!data || yearId) return;
    const active = data.years.find((year) => year.is_active) ?? data.years[0];
    if (active) setYearId(active.id);
  }, [data, yearId]);

  useEffect(() => {
    setSelectedStudentIds(new Set());
    setTargetClassId('');
  }, [yearId]);

  // Dialog cetak: tampilkan lembar cetak lalu buka dialog cetak.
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

  const yearClasses = useMemo(
    () =>
      allClasses
        .filter((kelas) => kelas.academic_year_id === yearId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allClasses, yearId]
  );
  const yearEntries = useMemo(
    () => allEntries.filter((entry) => entry.academic_year_id === yearId),
    [allEntries, yearId]
  );
  const yearAssignments = useMemo(
    () => allAssignments.filter((item) => item.academic_year_id === yearId),
    [allAssignments, yearId]
  );
  const selectedYear = years.find((year) => year.id === yearId) ?? null;
  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const rosterByClass = useMemo(() => {
    const map = new Map<string, NumberedStudent[]>();
    for (const kelas of yearClasses) {
      map.set(kelas.id, buildAttendanceNumbers(allStudents, kelas.id));
    }
    return map;
  }, [allStudents, yearClasses]);

  const activeStudentTotal = useMemo(() => {
    let total = 0;
    for (const roster of rosterByClass.values()) total += roster.length;
    return total;
  }, [rosterByClass]);

  const totalCapacity = useMemo(
    () => yearClasses.reduce((sum, kelas) => sum + effectiveCapacity(kelas), 0),
    [yearClasses]
  );

  const loadInput = useMemo(
    () => ({
      teachers,
      assignments: yearAssignments,
      classes: allClasses,
      subjects,
      entries: yearEntries,
      academicYearId: yearId
    }),
    [teachers, yearAssignments, allClasses, subjects, yearEntries, yearId]
  );
  const teacherLoads = useMemo(() => computeTeacherLoads(loadInput), [loadInput]);
  const subjectLoads = useMemo(() => computeSubjectLoads(loadInput), [loadInput]);
  const classLoads = useMemo(() => computeClassLoads(loadInput), [loadInput]);

  const teacherSubjectMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const row of teacherSubjects) {
      const set = map.get(row.teacher_id) ?? new Set<string>();
      set.add(row.subject_id);
      map.set(row.teacher_id, set);
    }
    return map;
  }, [teacherSubjects]);

  const gradeEntries = useMemo(
    () =>
      yearEntries
        .filter((entry) => entry.grade_level === selectedGrade)
        .sort((a, b) => a.sort_order - b.sort_order || a.subject_name.localeCompare(b.subject_name)),
    [yearEntries, selectedGrade]
  );
  const gradeTotalJp = gradeEntries.reduce((sum, entry) => sum + entry.jp_per_week, 0);

  const loadSummary = useMemo(() => {
    let kurang = 0;
    let cukup = 0;
    let lebih = 0;
    let missing = 0;
    for (const load of teacherLoads) {
      if (load.status === 'kurang') kurang += 1;
      else if (load.status === 'lebih') lebih += 1;
      else cukup += 1;
      missing += load.missingJpCount;
    }
    return { kurang, cukup, lebih, missing };
  }, [teacherLoads]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await action();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <LoadingState label="Memuat data kurikulum…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  // ------------------------------------------------------------------
  // Aksi rombel
  // ------------------------------------------------------------------
  const openRombelForm = (kelas: ClassRow) => {
    setRombelError(null);
    setRombelForm({
      classId: kelas.id,
      capacity: String(effectiveCapacity(kelas)),
      homeroom: kelas.homeroom_teacher_id ?? ''
    });
  };

  const saveRombel = async () => {
    if (!rombelForm) return;
    const capacity = Number(rombelForm.capacity);
    const capacityError = validateClassCapacity(capacity);
    if (capacityError) {
      setRombelError(capacityError);
      return;
    }
    setBusy(true);
    setRombelError(null);
    try {
      await updateClassRombel(rombelForm.classId, {
        capacity,
        homeroom_teacher_id: rombelForm.homeroom || null
      });
      setRombelForm(null);
      setNotice('Data rombel disimpan.');
      reload();
    } catch (caught) {
      setRombelError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const toggleStudent = (studentId: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleClassSelection = (kelasId: string) => {
    const roster = rosterByClass.get(kelasId) ?? [];
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      const allSelected = roster.length > 0 && roster.every((row) => next.has(row.student.id));
      for (const row of roster) {
        if (allSelected) next.delete(row.student.id);
        else next.add(row.student.id);
      }
      return next;
    });
  };

  const moveSelected = async () => {
    if (selectedStudentIds.size === 0) {
      setActionError('Centang minimal satu siswa terlebih dahulu.');
      return;
    }
    const target = yearClasses.find((kelas) => kelas.id === targetClassId);
    if (!target) {
      setActionError('Pilih kelas tujuan terlebih dahulu.');
      return;
    }
    const ids = [...selectedStudentIds].filter((id) => {
      const student = allStudents.find((item) => item.id === id);
      return student && student.class_id !== target.id;
    });
    if (ids.length === 0) {
      setNotice('Siswa yang dipilih sudah berada di kelas tujuan.');
      return;
    }
    if (!window.confirm(`Pindahkan ${ids.length} siswa ke kelas ${target.name}?`)) return;
    await run(async () => {
      const moved = await moveStudentsToClass(ids, target.id);
      setSelectedStudentIds(new Set());
      setNotice(`${moved} siswa dipindahkan ke kelas ${target.name}.`);
      reload();
    });
  };

  // ------------------------------------------------------------------
  // Aksi struktur kurikulum
  // ------------------------------------------------------------------
  const openEntryForm = (entry?: CurriculumEntry) => {
    setEntryError(null);
    if (entry) {
      setEntryForm({
        id: entry.id,
        grade_level: entry.grade_level,
        subject_id: entry.subject_id ?? '',
        subject_name: entry.subject_name,
        jp: String(entry.jp_per_week),
        group: entry.group_kind,
        note: entry.note,
        sort_order: entry.sort_order
      });
      return;
    }
    const firstSubject = subjects[0];
    setEntryForm({
      id: null,
      grade_level: selectedGrade,
      subject_id: firstSubject?.id ?? '',
      subject_name: firstSubject?.name ?? '',
      jp: '2',
      group: 'wajib',
      note: '',
      sort_order: gradeEntries.length
    });
  };

  const saveEntry = async () => {
    if (!entryForm) return;
    const name = entryForm.subject_name.trim();
    if (name.length < 2 || name.length > 80) {
      setEntryError('Nama mapel harus 2–80 karakter.');
      return;
    }
    const jp = Number(entryForm.jp);
    const jpError = validateJpPerWeek(jp);
    if (jpError) {
      setEntryError(jpError);
      return;
    }
    if (!yearId) {
      setEntryError('Pilih tahun pelajaran terlebih dahulu.');
      return;
    }
    setBusy(true);
    setEntryError(null);
    try {
      const input = {
        academic_year_id: yearId,
        grade_level: entryForm.id ? entryForm.grade_level : selectedGrade,
        subject_id: entryForm.subject_id || null,
        subject_name: name,
        jp_per_week: jp,
        group_kind: entryForm.group,
        sort_order: entryForm.sort_order,
        note: entryForm.note.trim()
      };
      if (entryForm.id) await updateCurriculumEntry(entryForm.id, input);
      else await createCurriculumEntry(input);
      setEntryForm(null);
      setNotice('Struktur kurikulum disimpan.');
      reload();
    } catch (caught) {
      setEntryError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const removeEntry = async (entry: CurriculumEntry) => {
    if (!window.confirm(`Hapus "${entry.subject_name}" dari struktur tingkat ${entry.grade_level}?`)) return;
    await run(async () => {
      await deleteCurriculumEntry(entry.id);
      setNotice('Baris struktur kurikulum dihapus.');
      reload();
    });
  };

  const applyTemplate = async () => {
    if (!yearId) return;
    await run(async () => {
      const rows = CURRICULUM_GRADES.flatMap((grade) => {
        const existingCount = yearEntries.filter((entry) => entry.grade_level === grade).length;
        return planTemplateEntries(yearEntries, subjects, yearId, grade).map((row, index) => ({
          academic_year_id: yearId,
          grade_level: grade,
          subject_id: row.subject_id,
          subject_name: row.subject_name,
          jp_per_week: row.jp_per_week,
          group_kind: row.group_kind,
          sort_order: existingCount + index,
          note: ''
        }));
      });
      if (rows.length === 0) {
        setNotice('Template Kurikulum Merdeka sudah lengkap untuk tingkat 7, 8, dan 9.');
        return;
      }
      const inserted = await insertCurriculumEntries(rows);
      setNotice(`${inserted} baris template Kurikulum Merdeka ditambahkan. Silakan koreksi sesuai kebutuhan.`);
      reload();
    });
  };

  // ------------------------------------------------------------------
  // Aksi kewenangan mapel guru
  // ------------------------------------------------------------------
  const openAuthority = (teacher: Profile) => {
    setAuthorityError(null);
    setAuthorityTeacher(teacher);
    setAuthoritySelection(new Set(teacherSubjectMap.get(teacher.id) ?? []));
  };

  const toggleAuthoritySubject = (subjectId: string) => {
    setAuthoritySelection((prev) => {
      const next = new Set(prev);
      if (next.has(subjectId)) next.delete(subjectId);
      else next.add(subjectId);
      return next;
    });
  };

  const saveAuthority = async () => {
    if (!authorityTeacher) return;
    setBusy(true);
    setAuthorityError(null);
    try {
      await saveTeacherSubjects(authorityTeacher.id, [...authoritySelection]);
      setAuthorityTeacher(null);
      setNotice(`Kewenangan mapel ${authorityTeacher.full_name} disimpan.`);
      reload();
    } catch (caught) {
      setAuthorityError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------
  const printDate = todayInJakarta();
  const selectedTarget = yearClasses.find((kelas) => kelas.id === targetClassId) ?? null;

  return (
    <>
      <PageHeader
        title="Kurikulum"
        subtitle="Rombel, struktur kurikulum, kewenangan mapel, beban jam mengajar guru, dan jadwal pelajaran."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="kurikulum-tahun">Tahun pelajaran</label>
            <SelectInput
              id="kurikulum-tahun"
              value={yearId}
              onChange={(event) => setYearId(event.target.value)}
              className="min-w-44"
            >
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name} · Semester {year.semester}
                </option>
              ))}
            </SelectInput>
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}
      {actionError && <ErrorBanner message={actionError} />}
      {notice && (
        <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Bagian modul kurikulum">
        {TEACHING_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === id
                ? 'bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-lg shadow-brand-600/20'
                : 'border border-brand-200 bg-white/80 text-brand-800 hover:bg-brand-50'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {!yearId ? (
        <EmptyState title="Belum ada tahun pelajaran" description="Tambahkan tahun pelajaran di menu Data Induk → Tahun Pelajaran." />
      ) : tab === 'rombel' ? (
        <div className="space-y-4">
          <SummaryPanel>
            <StorageBar
              label="Kapasitas rombel"
              segments={
                [
                { label: 'Terisi', value: activeStudentTotal, color: '#1e4fd6' },
                { label: 'Sisa kapasitas', value: Math.max(0, totalCapacity - activeStudentTotal), color: '#cbd5e1' },
                ]
              }
            />
            <SummaryRows
              rows={
                [
                { label: 'Rombel', note: selectedYear?.name ?? '-', value: yearClasses.length },
                {
                  label: 'Melebihi kapasitas',
                  value: [...rosterByClass.values()].filter((roster, index) => {
                    const kelas = yearClasses[index];
                    return kelas ? rombelStatus(roster.length, effectiveCapacity(kelas)) === 'lebih' : false;
                  }).length
                },
                ]
              }
            />
          </SummaryPanel>

          <Card>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900">Pembagian siswa per rombel</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Centang siswa lalu pilih kelas tujuan untuk pindah kelas massal. Nomor absen tersusun otomatis
                  menurut abjad nama siswa aktif.
                </p>
              </div>
              <Button variant="secondary" onClick={() => setPrintTarget('rombel')}>
                <Printer className="h-4 w-4" aria-hidden /> Cetak rombel
              </Button>
            </div>

            {canWrite && (
              <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-brand-100 bg-brand-50/60 p-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Field label="Kelas tujuan untuk siswa terpilih">
                    <SelectInput value={targetClassId} onChange={(event) => setTargetClassId(event.target.value)}>
                      <option value="">Pilih kelas tujuan…</option>
                      {yearClasses.map((kelas) => (
                        <option key={kelas.id} value={kelas.id}>{kelas.name}</option>
                      ))}
                    </SelectInput>
                  </Field>
                </div>
                <Button loading={busy} onClick={() => void moveSelected()} disabled={selectedStudentIds.size === 0}>
                  <ArrowRightLeft className="h-4 w-4" aria-hidden />
                  Pindahkan siswa terpilih ({selectedStudentIds.size})
                  {selectedTarget ? ` → ${selectedTarget.name}` : ''}
                </Button>
              </div>
            )}
          </Card>

          {yearClasses.length === 0 ? (
            <EmptyState
              title="Belum ada rombel di tahun pelajaran ini"
              description="Buat kelas di menu Data Induk → Data Kelas, lalu kembali ke sini untuk mengatur kapasitas dan wali kelas."
            />
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {yearClasses.map((kelas) => {
                const roster = rosterByClass.get(kelas.id) ?? [];
                const capacity = effectiveCapacity(kelas);
                const status = rombelStatus(roster.length, capacity);
                const homeroom = kelas.homeroom_teacher_id ? teacherById.get(kelas.homeroom_teacher_id) : null;
                const allSelected = roster.length > 0 && roster.every((row) => selectedStudentIds.has(row.student.id));
                return (
                  <Card key={kelas.id}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-bold text-slate-900">Kelas {kelas.name}</h3>
                          <Badge tone={ROMBEL_STATUS_TONE[status]}>{ROMBEL_STATUS_LABEL[status]}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-slate-500">
                          {roster.length} / {capacity} siswa · Wali kelas: {homeroom?.full_name ?? 'Belum ditetapkan'}
                        </p>
                      </div>
                      {canWrite && (
                        <Button variant="secondary" onClick={() => openRombelForm(kelas)}>
                          <Pencil className="h-4 w-4" aria-hidden /> Atur rombel
                        </Button>
                      )}
                    </div>

                    {roster.length === 0 ? (
                      <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                        Belum ada siswa aktif di rombel ini.
                      </p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full min-w-[420px] text-left text-sm">
                          <thead className="text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                              {canWrite && (
                                <th className="w-8 py-2">
                                  <input
                                    type="checkbox"
                                    aria-label={`Pilih semua siswa kelas ${kelas.name}`}
                                    checked={allSelected}
                                    onChange={() => toggleClassSelection(kelas.id)}
                                  />
                                </th>
                              )}
                              <th className="w-14 py-2">No</th>
                              <th className="py-2">Nama siswa</th>
                              <th className="py-2">NIS / NISN</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {roster.map(({ student, attendanceNumber }) => (
                              <tr key={student.id}>
                                {canWrite && (
                                  <td className="py-2">
                                    <input
                                      type="checkbox"
                                      aria-label={`Pilih ${student.full_name}`}
                                      checked={selectedStudentIds.has(student.id)}
                                      onChange={() => toggleStudent(student.id)}
                                    />
                                  </td>
                                )}
                                <td className="py-2 font-semibold text-slate-700">{attendanceNumber}</td>
                                <td className="py-2">
                                  <p className="font-medium text-slate-800">{student.full_name}</p>
                                  <p className="text-xs text-slate-500">
                                    {student.gender === 'male' ? 'Laki-laki' : student.gender === 'female' ? 'Perempuan' : '-'}
                                  </p>
                                </td>
                                <td className="py-2 text-xs text-slate-600">
                                  {student.nis || '-'} / {student.nisn || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'jadwal' ? (
        <TimetablePanel
          yearId={yearId}
          classes={allClasses}
          subjects={subjects}
          teachers={teachers}
          assignments={allAssignments}
          entries={allEntries}
        />
      ) : tab === 'piket' ? (
        <PiketPanel yearId={yearId} classes={allClasses} teachers={teachers} students={allStudents} />
      ) : tab === 'dokumen' ? (
        <DokumenPanel
          yearId={yearId}
          classes={allClasses}
          subjects={subjects}
          teachers={teachers}
          assignments={allAssignments}
          reloadAll={reload}
        />
      ) : (
        <div className="space-y-4">
          <SummaryPanel>
            <StorageBar
              label="Beban guru (JP per guru)"
              segments={
                [
                { label: 'Cukup 24–40 JP', value: loadSummary.cukup, color: '#1e4fd6' },
                { label: 'Kurang <24 JP', value: loadSummary.kurang, color: '#d97706' },
                { label: 'Lebih >40 JP', value: loadSummary.lebih, color: '#dc2626' },
                ]
              }
            />
            <SummaryRows
              rows={
                [
                { label: 'Penugasan belum ber-JP', value: loadSummary.missing },
                ]
              }
            />
          </SummaryPanel>

          {/* Struktur kurikulum */}
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900">Struktur Kurikulum per Tingkat</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Atur mata pelajaran, JP per minggu, dan kelompok untuk tingkat 7, 8, dan 9.
                </p>
              </div>
              {canWrite && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" loading={busy} onClick={() => void applyTemplate()}>
                    <GraduationCap className="h-4 w-4" aria-hidden /> Terapkan template Merdeka
                  </Button>
                  <Button onClick={() => openEntryForm()}>
                    <Plus className="h-4 w-4" aria-hidden /> Tambah mapel
                  </Button>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {CURRICULUM_GRADES.map((grade) => (
                <button
                  key={grade}
                  type="button"
                  onClick={() => setSelectedGrade(grade)}
                  className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition ${
                    selectedGrade === grade
                      ? 'bg-brand-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Tingkat {grade}
                </button>
              ))}
              <span className="ml-auto text-sm text-slate-500">
                Total tingkat {selectedGrade}: <strong className="text-slate-800">{gradeTotalJp} JP/minggu</strong>
              </span>
            </div>

            {gradeEntries.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                Belum ada struktur kurikulum untuk tingkat {selectedGrade}. Gunakan tombol “Terapkan template Merdeka”
                untuk mengisi template awal, lalu koreksi sesuai sekolah.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">No</th>
                      <th className="py-2 pr-2">Mata pelajaran</th>
                      <th className="py-2 pr-2">Kelompok</th>
                      <th className="py-2 pr-2 text-right">JP/minggu</th>
                      <th className="py-2 pr-2">Catatan</th>
                      {canWrite && <th className="py-2 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gradeEntries.map((entry, index) => (
                      <tr key={entry.id}>
                        <td className="py-2 pr-2 text-slate-500">{index + 1}</td>
                        <td className="py-2 pr-2 font-medium text-slate-800">{entry.subject_name}</td>
                        <td className="py-2 pr-2">
                          <Badge tone={entry.group_kind === 'wajib' ? 'info' : entry.group_kind === 'mulok' ? 'warning' : 'neutral'}>
                            {curriculumGroupLabel(entry.group_kind)}
                          </Badge>
                        </td>
                        <td className="py-2 pr-2 text-right font-semibold text-slate-800">{entry.jp_per_week}</td>
                        <td className="py-2 pr-2 text-xs text-slate-500">{entry.note || '-'}</td>
                        {canWrite && (
                          <td className="py-2 text-right">
                            <div className="inline-flex gap-1">
                              <Button variant="ghost" onClick={() => openEntryForm(entry)} aria-label={`Ubah ${entry.subject_name}`}>
                                <Pencil className="h-4 w-4" aria-hidden />
                              </Button>
                              <Button
                                variant="ghost"
                                className="text-rose-700"
                                onClick={() => void removeEntry(entry)}
                                aria-label={`Hapus ${entry.subject_name}`}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Kewenangan mapel */}
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900">Kewenangan Mapel per Guru</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Daftar mata pelajaran yang boleh diampu setiap guru. Dipakai sebagai acuan pembagian tugas dan
                  penjadwalan.
                </p>
              </div>
            </div>
            {teachers.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Belum ada akun guru.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">No</th>
                      <th className="py-2 pr-2">Nama guru</th>
                      <th className="py-2 pr-2">Mapel yang boleh diampu</th>
                      {canWrite && <th className="py-2 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teachers.map((teacher, index) => {
                      const allowed = [...(teacherSubjectMap.get(teacher.id) ?? [])]
                        .map((id) => subjectById.get(id)?.name)
                        .filter((name): name is string => Boolean(name))
                        .sort((a, b) => a.localeCompare(b));
                      return (
                        <tr key={teacher.id}>
                          <td className="py-2 pr-2 text-slate-500">{index + 1}</td>
                          <td className="py-2 pr-2 font-medium text-slate-800">{teacher.full_name}</td>
                          <td className="py-2 pr-2">
                            {allowed.length === 0 ? (
                              <span className="text-xs text-slate-500">Belum diatur</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {allowed.map((name) => (
                                  <Badge key={name} tone="neutral">{name}</Badge>
                                ))}
                              </div>
                            )}
                          </td>
                          {canWrite && (
                            <td className="py-2 text-right">
                              <Button variant="secondary" onClick={() => openAuthority(teacher)}>
                                <Pencil className="h-4 w-4" aria-hidden /> Atur mapel
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Beban JTM */}
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900">Beban Jam Mengajar (JTM)</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Dihitung dari pembagian tugas mengajar di menu{' '}
                  <Link to="/admin/academic" className="font-semibold text-brand-700 underline">Akademik</Link>{' '}
                  dikalikan JP struktur kurikulum. Guru dengan beban di bawah {MIN_TEACHING_JP} JP diberi peringatan
                  (syarat sertifikasi), di atas {MAX_TEACHING_JP} JP ditandai kelebihan.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setPrintTarget('jtm')}>
                  <Printer className="h-4 w-4" aria-hidden /> Cetak rekap JTM
                </Button>
                <Button variant="secondary" onClick={() => setPrintTarget('sk')}>
                  <Printer className="h-4 w-4" aria-hidden /> Cetak SK pembagian tugas
                </Button>
              </div>
            </div>

            {loadSummary.missing > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>
                  Ada {loadSummary.missing} penugasan yang JP-nya belum diatur di struktur kurikulum tingkat
                  kelasnya. Lengkapi struktur kurikulum agar total JTM akurat.
                </p>
              </div>
            )}

            <h3 className="mt-4 text-sm font-bold text-slate-800">Rekap per guru</h3>
            {teacherLoads.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Belum ada guru.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">No</th>
                      <th className="py-2 pr-2">Nama guru</th>
                      <th className="py-2 pr-2 text-right">Total JP</th>
                      <th className="py-2 pr-2">Status</th>
                      <th className="py-2 pr-2">Rincian tugas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teacherLoads.map((load, index) => (
                      <tr key={load.teacher.id}>
                        <td className="py-2 pr-2 text-slate-500">{index + 1}</td>
                        <td className="py-2 pr-2 font-medium text-slate-800">{load.teacher.full_name}</td>
                        <td className="py-2 pr-2 text-right font-semibold text-slate-800">{load.totalJp} JP</td>
                        <td className="py-2 pr-2">
                          <div className="flex flex-col items-start gap-1">
                            <Badge tone={LOAD_STATUS_TONE[load.status]}>{LOAD_STATUS_LABEL[load.status]}</Badge>
                            {load.status === 'kurang' && (
                              <span className="text-xs text-amber-700">
                                Kurang {MIN_TEACHING_JP - load.totalJp} JP dari {MIN_TEACHING_JP} JP (sertifikasi)
                              </span>
                            )}
                            {load.status === 'lebih' && (
                              <span className="text-xs text-rose-700">
                                Melebihi batas {MAX_TEACHING_JP} JP sebanyak {load.totalJp - MAX_TEACHING_JP} JP
                              </span>
                            )}
                            {load.missingJpCount > 0 && (
                              <span className="text-xs text-amber-700">
                                {load.missingJpCount} penugasan JP belum diatur
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 pr-2 text-xs text-slate-600">
                          {load.details.length === 0 ? (
                            <span className="text-slate-500">Belum ada penugasan mengajar</span>
                          ) : (
                            <ul className="space-y-0.5">
                              {load.details.map((detail) => (
                                <li key={detail.assignment.id}>
                                  {detail.subjectName} · {detail.className} ·{' '}
                                  {detail.jpPerWeek === null ? 'JP belum diatur' : `${detail.jpPerWeek} JP`}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Rekap per mata pelajaran</h3>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[360px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="py-2 pr-2">Mata pelajaran</th>
                        <th className="py-2 pr-2 text-right">Kelas</th>
                        <th className="py-2 pr-2 text-right">Total JP</th>
                        <th className="py-2 pr-2 text-right">Belum ber-JP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {subjectLoads.map((row) => (
                        <tr key={row.subjectId}>
                          <td className="py-2 pr-2 font-medium text-slate-800">{row.subjectName}</td>
                          <td className="py-2 pr-2 text-right text-slate-600">{row.assignmentCount}</td>
                          <td className="py-2 pr-2 text-right font-semibold text-slate-800">{row.totalJp}</td>
                          <td className="py-2 pr-2 text-right text-slate-600">{row.missingJpCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800">Rekap per kelas</h3>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[360px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="py-2 pr-2">Kelas</th>
                        <th className="py-2 pr-2 text-right">Jumlah mapel</th>
                        <th className="py-2 pr-2 text-right">Total JP</th>
                        <th className="py-2 pr-2 text-right">Belum ber-JP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {yearClasses.map((kelas) => {
                        const row = classLoads.get(kelas.id) ?? { totalJp: 0, missingJpCount: 0, assignmentCount: 0 };
                        return (
                          <tr key={kelas.id}>
                            <td className="py-2 pr-2 font-medium text-slate-800">{kelas.name}</td>
                            <td className="py-2 pr-2 text-right text-slate-600">{row.assignmentCount}</td>
                            <td className="py-2 pr-2 text-right font-semibold text-slate-800">{row.totalJp}</td>
                            <td className="py-2 pr-2 text-right text-slate-600">{row.missingJpCount}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Modal struktur kurikulum */}
      <Modal open={entryForm !== null} title={entryForm?.id ? 'Ubah Mapel Struktur' : 'Tambah Mapel Struktur'} onClose={() => setEntryForm(null)}>
        {entryForm && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Tingkat {entryForm.grade_level} · Tahun pelajaran {selectedYear?.name ?? '-'}</p>
            <Field label="Mata pelajaran">
              <SelectInput
                value={entryForm.subject_id || '__custom__'}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === '__custom__') {
                    setEntryForm((prev) => (prev ? { ...prev, subject_id: '', subject_name: '' } : prev));
                  } else {
                    const subject = subjectById.get(value);
                    setEntryForm((prev) =>
                      prev ? { ...prev, subject_id: value, subject_name: subject?.name ?? prev.subject_name } : prev
                    );
                  }
                }}
              >
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.name}</option>
                ))}
                <option value="__custom__">Mapel lain (tulis sendiri)</option>
              </SelectInput>
            </Field>
            {(!entryForm.subject_id || entryForm.subject_id === '__custom__') && (
              <Field label="Nama mata pelajaran" hint="Dipakai untuk mencocokkan JP dengan pembagian tugas.">
                <TextInput
                  value={entryForm.subject_name}
                  onChange={(event) => setEntryForm((prev) => (prev ? { ...prev, subject_name: event.target.value } : prev))}
                  placeholder="Contoh: Bahasa Daerah"
                />
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="JP per minggu">
                <TextInput
                  type="number"
                  min={1}
                  max={40}
                  value={entryForm.jp}
                  onChange={(event) => setEntryForm((prev) => (prev ? { ...prev, jp: event.target.value } : prev))}
                />
              </Field>
              <Field label="Kelompok">
                <SelectInput
                  value={entryForm.group}
                  onChange={(event) =>
                    setEntryForm((prev) =>
                      prev ? { ...prev, group: event.target.value as CurriculumGroup } : prev
                    )
                  }
                >
                  {CURRICULUM_GROUPS.map((group) => (
                    <option key={group} value={group}>{curriculumGroupLabel(group)}</option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <Field label="Catatan (opsional)" hint="Misalnya: muatan lokal, pilihan sekolah, atau keterangan lain.">
              <TextareaInput
                rows={2}
                value={entryForm.note}
                onChange={(event) => setEntryForm((prev) => (prev ? { ...prev, note: event.target.value } : prev))}
                maxLength={300}
              />
            </Field>
            {entryError && <ErrorBanner message={entryError} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEntryForm(null)}>Batal</Button>
              <Button loading={busy} onClick={() => void saveEntry()}>
                <Save className="h-4 w-4" aria-hidden /> Simpan
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal rombel */}
      <Modal open={rombelForm !== null} title="Atur Rombel" onClose={() => setRombelForm(null)}>
        {rombelForm && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">
              Kelas {yearClasses.find((kelas) => kelas.id === rombelForm.classId)?.name ?? '-'}
            </p>
            <Field label="Kapasitas siswa" hint="1–60 siswa. Bawaan 32 bila belum diatur.">
              <TextInput
                type="number"
                min={1}
                max={60}
                value={rombelForm.capacity}
                onChange={(event) => setRombelForm((prev) => (prev ? { ...prev, capacity: event.target.value } : prev))}
              />
            </Field>
            <Field label="Wali kelas">
              <SelectInput
                value={rombelForm.homeroom}
                onChange={(event) => setRombelForm((prev) => (prev ? { ...prev, homeroom: event.target.value } : prev))}
              >
                <option value="">Belum ditetapkan</option>
                {teachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>
                ))}
              </SelectInput>
            </Field>
            {rombelError && <ErrorBanner message={rombelError} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRombelForm(null)}>Batal</Button>
              <Button loading={busy} onClick={() => void saveRombel()}>
                <Save className="h-4 w-4" aria-hidden /> Simpan
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal kewenangan mapel */}
      <Modal
        open={authorityTeacher !== null}
        title={`Kewenangan Mapel — ${authorityTeacher?.full_name ?? ''}`}
        onClose={() => setAuthorityTeacher(null)}
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-500">Centang mata pelajaran yang boleh diampu guru ini.</p>
          {subjects.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada mata pelajaran di menu Akademik.</p>
          ) : (
            <div className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
              {subjects.map((subject) => (
                <label key={subject.id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={authoritySelection.has(subject.id)}
                    onChange={() => toggleAuthoritySubject(subject.id)}
                  />
                  {subject.name}
                </label>
              ))}
            </div>
          )}
          {authorityError && <ErrorBanner message={authorityError} />}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAuthorityTeacher(null)}>Batal</Button>
            <Button loading={busy} onClick={() => void saveAuthority()}>
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Simpan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Lembar cetak rombel */}
      {printTarget === 'rombel' &&
        createPortal(
          <div className="print-sheet-root">
            <div className="print-page" style={PRINT_PAGE_STYLE}>
              <PrintLetterhead settings={settings} logoUrl={logoUrl} />
              <p style={{ marginTop: '5mm', textAlign: 'center', fontWeight: 800, fontSize: '13pt', letterSpacing: '0.06em' }}>
                DAFTAR ROMBEL DAN NOMOR ABSEN SISWA
              </p>
              <p style={{ textAlign: 'center', fontSize: '10pt' }}>
                Tahun Pelajaran {selectedYear?.name ?? '-'} · {activeStudentTotal} siswa aktif · {yearClasses.length} rombel
              </p>
              {yearClasses.map((kelas) => {
                const roster = rosterByClass.get(kelas.id) ?? [];
                const homeroom = kelas.homeroom_teacher_id ? teacherById.get(kelas.homeroom_teacher_id) : null;
                return (
                  <div key={kelas.id} style={{ marginTop: '5mm', breakInside: 'avoid' }}>
                    <p style={{ fontWeight: 700 }}>
                      Kelas {kelas.name} — {roster.length}/{effectiveCapacity(kelas)} siswa — Wali kelas:{' '}
                      {homeroom?.full_name ?? '-'}
                    </p>
                    <table style={{ width: '100%', marginTop: '1.5mm', borderCollapse: 'collapse', fontSize: '9.5pt' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                          <th style={{ padding: '1mm', width: '14mm' }}>No Absen</th>
                          <th style={{ padding: '1mm', width: '28mm' }}>NIS</th>
                          <th style={{ padding: '1mm', width: '34mm' }}>NISN</th>
                          <th style={{ padding: '1mm' }}>Nama Siswa</th>
                        </tr>
                      </thead>
                      <tbody>
                        {roster.length === 0 ? (
                          <tr><td colSpan={4} style={{ padding: '1mm' }}>Belum ada siswa aktif.</td></tr>
                        ) : (
                          roster.map(({ student, attendanceNumber }) => (
                            <tr key={student.id} style={{ borderBottom: '1px solid #eee' }}>
                              <td style={{ padding: '0.8mm 1mm' }}>{attendanceNumber}</td>
                              <td style={{ padding: '0.8mm 1mm' }}>{student.nis || '-'}</td>
                              <td style={{ padding: '0.8mm 1mm' }}>{student.nisn || '-'}</td>
                              <td style={{ padding: '0.8mm 1mm' }}>{student.full_name}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })}
              <PrintSignature settings={settings} date={printDate} />
            </div>
          </div>,
          document.body
        )}

      {/* Lembar cetak rekap JTM */}
      {printTarget === 'jtm' &&
        createPortal(
          <div className="print-sheet-root">
            <div className="print-page" style={PRINT_PAGE_STYLE}>
              <PrintLetterhead settings={settings} logoUrl={logoUrl} />
              <p style={{ marginTop: '5mm', textAlign: 'center', fontWeight: 800, fontSize: '13pt', letterSpacing: '0.06em' }}>
                REKAP JAM MENGAJAR GURU
              </p>
              <p style={{ textAlign: 'center', fontSize: '10pt' }}>Tahun Pelajaran {selectedYear?.name ?? '-'}</p>

              <h3 style={{ marginTop: '4mm', fontWeight: 700 }}>A. Rekap per Guru</h3>
              <table style={{ width: '100%', marginTop: '1.5mm', borderCollapse: 'collapse', fontSize: '9.5pt' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                    <th style={{ padding: '1mm', width: '8mm' }}>No</th>
                    <th style={{ padding: '1mm' }}>Nama Guru</th>
                    <th style={{ padding: '1mm', width: '20mm' }}>Total JP</th>
                    <th style={{ padding: '1mm', width: '28mm' }}>Keterangan</th>
                    <th style={{ padding: '1mm' }}>Rincian</th>
                  </tr>
                </thead>
                <tbody>
                  {teacherLoads.map((load, index) => (
                    <tr key={load.teacher.id} style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '0.8mm 1mm' }}>{index + 1}</td>
                      <td style={{ padding: '0.8mm 1mm' }}>{load.teacher.full_name}</td>
                      <td style={{ padding: '0.8mm 1mm' }}>{load.totalJp}</td>
                      <td style={{ padding: '0.8mm 1mm' }}>
                        {LOAD_STATUS_LABEL[load.status]}
                        {load.status === 'kurang' ? ' (<24 JP)' : load.status === 'lebih' ? ' (>40 JP)' : ''}
                      </td>
                      <td style={{ padding: '0.8mm 1mm', fontSize: '8.5pt' }}>
                        {load.details.length === 0
                          ? '-'
                          : load.details
                              .map((d) => `${d.subjectName} ${d.className} (${d.jpPerWeek ?? '?'} JP)`)
                              .join('; ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 style={{ marginTop: '4mm', fontWeight: 700 }}>B. Rekap per Mata Pelajaran</h3>
              <table style={{ width: '100%', marginTop: '1.5mm', borderCollapse: 'collapse', fontSize: '9.5pt' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                    <th style={{ padding: '1mm', width: '8mm' }}>No</th>
                    <th style={{ padding: '1mm' }}>Mata Pelajaran</th>
                    <th style={{ padding: '1mm', width: '25mm' }}>Jumlah Kelas</th>
                    <th style={{ padding: '1mm', width: '22mm' }}>Total JP</th>
                  </tr>
                </thead>
                <tbody>
                  {subjectLoads.map((row, index) => (
                    <tr key={row.subjectId} style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '0.8mm 1mm' }}>{index + 1}</td>
                      <td style={{ padding: '0.8mm 1mm' }}>{row.subjectName}</td>
                      <td style={{ padding: '0.8mm 1mm' }}>{row.assignmentCount}</td>
                      <td style={{ padding: '0.8mm 1mm' }}>{row.totalJp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 style={{ marginTop: '4mm', fontWeight: 700 }}>C. Rekap per Kelas</h3>
              <table style={{ width: '100%', marginTop: '1.5mm', borderCollapse: 'collapse', fontSize: '9.5pt' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                    <th style={{ padding: '1mm', width: '8mm' }}>No</th>
                    <th style={{ padding: '1mm' }}>Kelas</th>
                    <th style={{ padding: '1mm', width: '25mm' }}>Jumlah Mapel</th>
                    <th style={{ padding: '1mm', width: '22mm' }}>Total JP</th>
                  </tr>
                </thead>
                <tbody>
                  {yearClasses.map((kelas, index) => {
                    const row = classLoads.get(kelas.id) ?? { totalJp: 0, missingJpCount: 0, assignmentCount: 0 };
                    return (
                      <tr key={kelas.id} style={{ borderBottom: '1px solid #eee' }}>
                        <td style={{ padding: '0.8mm 1mm' }}>{index + 1}</td>
                        <td style={{ padding: '0.8mm 1mm' }}>{kelas.name}</td>
                        <td style={{ padding: '0.8mm 1mm' }}>{row.assignmentCount}</td>
                        <td style={{ padding: '0.8mm 1mm' }}>{row.totalJp}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <PrintSignature settings={settings} date={printDate} />
            </div>
          </div>,
          document.body
        )}

      {/* Lembar cetak SK pembagian tugas mengajar */}
      {printTarget === 'sk' &&
        createPortal(
          <div className="print-sheet-root">
            <div className="print-page" style={PRINT_PAGE_STYLE}>
              <PrintLetterhead settings={settings} logoUrl={logoUrl} />
              <p style={{ marginTop: '5mm', textAlign: 'center', fontWeight: 800, fontSize: '12.5pt', letterSpacing: '0.04em' }}>
                SURAT KEPUTUSAN KEPALA SEKOLAH
              </p>
              <p style={{ textAlign: 'center', fontWeight: 700, fontSize: '11pt' }}>
                TENTANG PEMBAGIAN TUGAS MENGAJAR GURU
              </p>
              <p style={{ textAlign: 'center', fontSize: '10pt' }}>Tahun Pelajaran {selectedYear?.name ?? '-'}</p>

              <table style={{ width: '100%', marginTop: '4mm', borderCollapse: 'collapse', fontSize: '9.5pt' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                    <th style={{ padding: '1mm', width: '8mm' }}>No</th>
                    <th style={{ padding: '1mm', width: '45mm' }}>Nama Guru</th>
                    <th style={{ padding: '1mm' }}>Mata Pelajaran</th>
                    <th style={{ padding: '1mm', width: '20mm' }}>Kelas</th>
                    <th style={{ padding: '1mm', width: '18mm' }}>JP/Minggu</th>
                  </tr>
                </thead>
                {teacherLoads.map((load, index) => (
                  <tbody key={load.teacher.id} style={{ borderBottom: '1px solid #999' }}>
                    {load.details.length === 0 ? (
                      <tr>
                        <td style={{ padding: '0.8mm 1mm' }}>{index + 1}</td>
                        <td style={{ padding: '0.8mm 1mm' }}>{load.teacher.full_name}</td>
                        <td style={{ padding: '0.8mm 1mm' }} colSpan={2}>Belum ada penugasan</td>
                        <td style={{ padding: '0.8mm 1mm' }}>0</td>
                      </tr>
                    ) : (
                      load.details.map((detail, detailIndex) => (
                        <tr key={detail.assignment.id}>
                          {detailIndex === 0 && (
                            <>
                              <td rowSpan={load.details.length} style={{ padding: '0.8mm 1mm' }}>{index + 1}</td>
                              <td rowSpan={load.details.length} style={{ padding: '0.8mm 1mm' }}>
                                {load.teacher.full_name}
                              </td>
                            </>
                          )}
                          <td style={{ padding: '0.8mm 1mm' }}>{detail.subjectName}</td>
                          <td style={{ padding: '0.8mm 1mm' }}>{detail.className}</td>
                          <td style={{ padding: '0.8mm 1mm' }}>{detail.jpPerWeek ?? '?'}</td>
                        </tr>
                      ))
                    )}
                    {load.details.length > 0 && (
                      <tr>
                        <td colSpan={4} style={{ padding: '0.8mm 1mm', textAlign: 'right', fontWeight: 700 }}>
                          Jumlah JP {load.teacher.full_name}
                        </td>
                        <td style={{ padding: '0.8mm 1mm', fontWeight: 700 }}>{load.totalJp}</td>
                      </tr>
                    )}
                  </tbody>
                ))}
              </table>

              <PrintSignature settings={settings} date={printDate} />
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
