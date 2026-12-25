import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, BookOpenCheck, GraduationCap, Printer, Save, Search } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  FormSection,
  LoadingState,
  PageHeader,
  SelectInput,
  TextInput,
  TextareaInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAuth } from '../../hooks/useAuth';
import { useSchoolSettings } from '../../hooks/useSchoolSettings';
import { getAcademicYears, getClasses, getStudents, getSubjects } from '../../lib/api';
import { canWriteModule, toStaffCategory } from '../../lib/access';
import {
  groupScoresBySemester,
  sectionCompleteness,
  summarizeAttendance,
  summarizeScores,
  type ParentKind,
  type StudentDetails,
  type StudentHealthCheck,
  type StudentParent
} from '../../lib/studentRecord';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { formatDisplayDate, formatDateTimeJakarta } from '../../lib/time';
import type { AcademicYear, ClassRow, Student } from '../../lib/types';

type DetailsForm = Omit<StudentDetails, 'student_id'>;
type ParentForm = Omit<StudentParent, 'id' | 'student_id'> & { id?: string };
type HealthForm = Omit<StudentHealthCheck, 'id' | 'student_id'> & { id?: string };

const emptyDetails = (): DetailsForm => ({
  nickname: '',
  nik: '',
  kk_number: '',
  birth_cert_number: '',
  religion: '',
  citizenship: 'Indonesia',
  child_order: null,
  siblings_count: null,
  child_status: 'kandung',
  daily_language: '',
  blood_type: '',
  illness_history: '',
  special_needs: '',
  street: '',
  rt: '',
  rw: '',
  village: '',
  district: '',
  regency: '',
  province: '',
  postal_code: '',
  phone: '',
  email: '',
  transportation: '',
  distance_km: null,
  entry_path: '',
  registration_number: '',
  registration_date: null,
  origin_school: '',
  origin_school_address: '',
  origin_school_year: '',
  origin_ijazah: '',
  origin_average: null
});

const emptyParent = (kind: ParentKind): ParentForm => ({
  kind,
  full_name: '',
  nik: '',
  religion: '',
  education: '',
  occupation: '',
  income: '',
  is_alive: true,
  address: '',
  phone: '',
  guardian_relation: ''
});

const emptyHealth = (academicYearId: string | null): HealthForm => ({
  academic_year_id: academicYearId,
  weight_kg: null,
  height_cm: null,
  nutrition_status: '',
  immunization: '',
  illness: '',
  special_needs: '',
  vision: '',
  hearing: '',
  dental: '',
  uks_note: ''
});

const PARENT_LABEL: Record<ParentKind, string> = { ayah: 'Ayah', ibu: 'Ibu', wali: 'Wali' };

interface ExtraColumn {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'date';
}

interface ExtraTable {
  table: string;
  title: string;
  description?: string;
  yearScoped?: boolean;
  keyColumn: 'id' | 'student_id';
  columns: ExtraColumn[];
}

/** Seksi buku induk yang disimpan per baris (bukan agregasi modul lain). */
const EXTRA_TABLES: ExtraTable[] = [
  {
    table: 'student_class_history',
    title: 'F. Riwayat kelas & wali kelas',
    yearScoped: true,
    keyColumn: 'id',
    columns: [
      { key: 'class_name', label: 'Kelas' },
      { key: 'homeroom_name', label: 'Wali kelas' },
      { key: 'attendance_no', label: 'No. absen' },
      { key: 'student_count', label: 'Jumlah siswa', type: 'number' },
      { key: 'outcome', label: 'Keterangan (naik/tinggal)' }
    ]
  },
  {
    table: 'student_extracurriculars',
    title: 'J. Ekstrakurikuler & pengembangan diri',
    yearScoped: true,
    keyColumn: 'id',
    columns: [
      { key: 'name', label: 'Jenis kegiatan' },
      { key: 'grade', label: 'Nilai' },
      { key: 'note', label: 'Keterangan' }
    ]
  },
  {
    table: 'student_scholarships',
    title: 'K. Beasiswa / bantuan',
    keyColumn: 'id',
    columns: [
      { key: 'kind', label: 'Jenis (PIP/KIP/lain)' },
      { key: 'year', label: 'Tahun' },
      { key: 'source', label: 'Sumber' },
      { key: 'note', label: 'Keterangan' }
    ]
  },
  {
    table: 'student_character_notes',
    title: 'L. Catatan kepribadian & bimbingan',
    yearScoped: true,
    keyColumn: 'id',
    columns: [
      { key: 'kind', label: 'Jenis (karakter/pelanggaran/konseling/wali_kelas)' },
      { key: 'recorded_on', label: 'Tanggal', type: 'date' },
      { key: 'note', label: 'Catatan' }
    ]
  },
  {
    table: 'student_graduations',
    title: 'N. Kelulusan / meninggalkan sekolah',
    keyColumn: 'student_id',
    columns: [
      { key: 'graduation_year', label: 'Tahun lulus' },
      { key: 'graduation_date', label: 'Tanggal', type: 'date' },
      { key: 'ijazah_number', label: 'No. ijazah' },
      { key: 'skl_number', label: 'No. SKL' },
      { key: 'next_school', label: 'Melanjutkan ke' },
      { key: 'note', label: 'Keterangan' }
    ]
  }
];

export function StudentRecordPage() {
  const { profile } = useAuth();
  const { settings, logoUrl } = useSchoolSettings();
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [details, setDetails] = useState<DetailsForm>(emptyDetails());
  const [parents, setParents] = useState<Record<ParentKind, ParentForm>>({
    ayah: emptyParent('ayah'),
    ibu: emptyParent('ibu'),
    wali: emptyParent('wali')
  });
  const [health, setHealth] = useState<HealthForm[]>([]);
  const [related, setRelated] = useState<{
    attendance: Array<{ status: 'present' | 'late' | 'absent' | 'sick' | 'excused' }>;
    scores: Array<{ title: string; score: number; maxScore: number; academicYearId: string | null; subjectId: string | null }>;
    achievements: Array<{ id: string; title: string; level: string; issuer: string; achieved_on: string }>;
    mutations: Array<{ id: string; kind: string; effective_date: string; note: string }>;
  }>({ attendance: [], scores: [], achievements: [], mutations: [] });
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'data' | 'nilai'>('data');
  const [printOpen, setPrintOpen] = useState(false);
  const [printRecap, setPrintRecap] = useState(false);
  const [activeYearId, setActiveYearId] = useState('');
  const [extras, setExtras] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [revisions, setRevisions] = useState<Array<{ id: string; note: string; changed_at: string }>>([]);

  const subject = { role: profile?.role, staff_category: profile?.staff_category, is_super_admin: profile?.is_super_admin };
  const category = toStaffCategory(profile?.staff_category);
  const isAdmin = profile?.role === 'administrator';
  const canEditRecord = canWriteModule(subject, 'sias') && (isAdmin || ['kepala_tu', 'operator'].includes(category));

  const { data, loading, error } = useAsyncData(async () => {
    const [students, classes, years, subjects] = await Promise.all([
      getStudents(),
      getClasses(),
      getAcademicYears(),
      getSubjects()
    ]);
    return { students, classes, years, subjects };
  }, []);

  const students = useMemo(() => data?.students ?? [], [data?.students]);
  const classes: ClassRow[] = data?.classes ?? [];
  const years: AcademicYear[] = useMemo(() => data?.years ?? [], [data?.years]);
  const subjects = useMemo(() => data?.subjects ?? [], [data?.subjects]);
  const activeYear = years.find((year) => year.is_active) ?? null;
  const selected = students.find((student) => student.id === selectedId) ?? null;

  useEffect(() => {
    if (!activeYearId && activeYear) setActiveYearId(activeYear.id);
  }, [activeYear, activeYearId]);

  useEffect(() => {
    setDetailTab('data');
  }, [selectedId]);

  // Lembar cetak hanya tampil di media cetak; panggil dialog cetak setelah siap.
  useEffect(() => {
    if (!printOpen && !printRecap) return;
    const close = () => {
      setPrintOpen(false);
      setPrintRecap(false);
    };
    window.addEventListener('afterprint', close);
    const timer = window.setTimeout(() => window.print(), 300);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', close);
    };
  }, [printOpen, printRecap]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const load = async () => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const client = requireSupabase();
        const [detailsRes, parentsRes, healthRes, attendanceRes, scoreRes, achievementRes, mutationRes] = await Promise.all([
          client.from('student_details').select('*').eq('student_id', selectedId).maybeSingle(),
          client.from('student_parents').select('*').eq('student_id', selectedId),
          client.from('student_health_checks').select('*').eq('student_id', selectedId),
          client.from('attendance_records').select('status').eq('student_id', selectedId).limit(2000),
          client
            .from('assessment_scores')
            .select('score, assessments(title, max_score, academic_year_id, subject_id)')
            .eq('student_id', selectedId),
          client.from('student_achievements').select('*').eq('student_id', selectedId).order('achieved_on', { ascending: false }),
          client.from('student_mutations').select('*').eq('student_id', selectedId).order('effective_date', { ascending: false })
        ]);
        if (!active) return;
        const firstError = [detailsRes, parentsRes, healthRes, attendanceRes, scoreRes, achievementRes, mutationRes].find((res) => res.error);
        if (firstError?.error) throw new Error(firstError.error.message);
        setDetails(detailsRes.data ? ({ ...detailsRes.data } as DetailsForm) : emptyDetails());
        const byKind = { ayah: emptyParent('ayah'), ibu: emptyParent('ibu'), wali: emptyParent('wali') };
        for (const row of (parentsRes.data ?? []) as StudentParent[]) {
          if (row.kind in byKind) byKind[row.kind] = { ...row };
        }
        setParents(byKind);
        setHealth(((healthRes.data ?? []) as StudentHealthCheck[]).map((row) => ({ ...row })));
        setRelated({
          attendance: (attendanceRes.data ?? []) as Array<{ status: 'present' | 'late' | 'absent' | 'sick' | 'excused' }>,
          scores: ((scoreRes.data ?? []) as unknown as Array<{
            score: number | null;
            assessments: { title: string; max_score: number; academic_year_id: string | null; subject_id: string | null } | null;
          }>)
            .filter((row) => row.assessments && row.score !== null)
            .map((row) => ({
              title: row.assessments?.title ?? '-',
              score: Number(row.score),
              maxScore: Number(row.assessments?.max_score ?? 100),
              academicYearId: row.assessments?.academic_year_id ?? null,
              subjectId: row.assessments?.subject_id ?? null
            })),
          achievements: (achievementRes.data ?? []) as Array<{ id: string; title: string; level: string; issuer: string; achieved_on: string }>,
          mutations: (mutationRes.data ?? []) as Array<{ id: string; kind: string; effective_date: string; note: string }>
        });
      } catch (caught) {
        if (active) setDetailError(errorMessage(caught));
      } finally {
        if (active) setDetailLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const loadExtras = async () => {
      try {
        const client = requireSupabase();
        const entries = await Promise.all(
          EXTRA_TABLES.map(async (cfg) => {
            const res = await client.from(cfg.table).select('*').eq('student_id', selectedId);
            return [cfg.table, (res.data ?? []) as Array<Record<string, unknown>>] as const;
          })
        );
        const revisionRes = await client
          .from('student_record_revisions')
          .select('id, note, changed_at')
          .eq('student_id', selectedId)
          .order('changed_at', { ascending: false })
          .limit(50);
        if (!active) return;
        setExtras(Object.fromEntries(entries));
        setRevisions((revisionRes.data ?? []) as Array<{ id: string; note: string; changed_at: string }>);
      } catch (caught) {
        if (active) setDetailError(errorMessage(caught));
      }
    };
    void loadExtras();
    return () => {
      active = false;
    };
  }, [selectedId, message]);

  const patchExtra = (table: string, index: number, patch: Record<string, unknown>) =>
    setExtras((prev) => ({
      ...prev,
      [table]: (prev[table] ?? []).map((row, i) => (i === index ? { ...row, ...patch } : row))
    }));

  const saveExtraRow = async (cfg: ExtraTable, row: Record<string, unknown>) => {
    if (!selected) return;
    setBusy(true);
    setMessage(null);
    try {
      const client = requireSupabase();
      const { __new, ...fields } = row;
      void __new;
      const result =
        cfg.keyColumn === 'student_id'
          ? await client.from(cfg.table).upsert({ ...fields, student_id: selected.id })
          : fields.id
            ? await client.from(cfg.table).update(fields).eq('id', String(fields.id))
            : await client.from(cfg.table).insert({ ...fields, student_id: selected.id });
      if (result.error) throw new Error(result.error.message);
      setMessage(`${cfg.title} tersimpan.`);
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteExtraRow = async (cfg: ExtraTable, row: Record<string, unknown>) => {
    if (!selected || !window.confirm('Hapus baris ini?')) return;
    const client = requireSupabase();
    const result =
      cfg.keyColumn === 'student_id'
        ? await client.from(cfg.table).delete().eq('student_id', selected.id)
        : await client.from(cfg.table).delete().eq('id', String(row.id));
    if (result.error) setDetailError(result.error.message);
    else {
      setMessage('Baris dihapus.');
      setExtras((prev) => ({ ...prev, [cfg.table]: (prev[cfg.table] ?? []).filter((item) => item !== row) }));
    }
  };

  const attendance = useMemo(() => summarizeAttendance(related.attendance), [related.attendance]);
  const scores = useMemo(() => summarizeScores(related.scores.map((row) => ({ score: row.score, maxScore: row.maxScore }))), [related.scores]);
  const semesterGroups = useMemo(() => groupScoresBySemester(related.scores, years, subjects), [related.scores, years, subjects]);
  const formatNilai = (value: number) =>
    value.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  const completeness = useMemo(
    () =>
      selected
        ? sectionCompleteness({
            student: selected,
            details: { ...details, student_id: selected.id } as StudentDetails,
            parents: Object.values(parents).map((parent) => ({ ...parent, student_id: selected.id })) as StudentParent[],
            health: health.map((row) => ({ ...row, student_id: selected.id })) as StudentHealthCheck[],
            hasGrades: related.scores.length > 0,
            hasAttendance: related.attendance.length > 0,
            hasAchievements: related.achievements.length > 0
          })
        : null,
    [selected, details, parents, health, related]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter((student) => {
      const matchTerm = !term || student.full_name.toLowerCase().includes(term) || (student.nis ?? '').includes(term) || (student.nisn ?? '').includes(term);
      return matchTerm && (classFilter === 'all' || student.class_id === classFilter);
    });
  }, [students, search, classFilter]);

  const saveDetails = async () => {
    if (!selected) return;
    setBusy(true);
    setMessage(null);
    try {
      const { error: saveError } = await requireSupabase()
        .from('student_details')
        .upsert({ ...details, student_id: selected.id, updated_by: profile?.id ?? null, updated_at: new Date().toISOString() });
      if (saveError) throw new Error(saveError.message);
      setMessage('Identitas buku induk tersimpan.');
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const saveParents = async () => {
    if (!selected) return;
    setBusy(true);
    setMessage(null);
    try {
      for (const parent of Object.values(parents)) {
        const { id, ...fields } = parent;
        const row = { ...fields, student_id: selected.id, updated_at: new Date().toISOString() };
        const result = id
          ? await requireSupabase().from('student_parents').update(row).eq('id', id)
          : await requireSupabase().from('student_parents').upsert(row, { onConflict: 'student_id,kind' });
        if (result.error) throw new Error(result.error.message);
      }
      setMessage('Data orang tua/wali tersimpan.');
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const saveHealth = async () => {
    if (!selected) return;
    setBusy(true);
    setMessage(null);
    try {
      for (const row of health) {
        const { id, ...fields } = row;
        const payload = { ...fields, student_id: selected.id };
        const result = id
          ? await requireSupabase().from('student_health_checks').update(payload).eq('id', id)
          : await requireSupabase().from('student_health_checks').upsert(payload, { onConflict: 'student_id,academic_year_id' });
        if (result.error) throw new Error(result.error.message);
      }
      setMessage('Data kesehatan tersimpan.');
    } catch (caught) {
      setDetailError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const className = (id: string | null) => classes.find((item) => item.id === id)?.name ?? '-';
  const currentHealth = health.find((row) => row.academic_year_id === activeYearId);

  return (
    <>
      <PageHeader
        title="Buku Induk Peserta Didik"
        subtitle="Identitas, kesehatan, orang tua, nilai, kehadiran, prestasi, dan mutasi dalam satu tempat."
      />
      <ErrorBanner message={error} />

      {!selected && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Daftar siswa</h2>
            <Button variant="secondary" onClick={() => setPrintRecap(true)}>
              <Printer className="h-4 w-4" aria-hidden /> Cetak rekap
            </Button>
          </div>
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <TextInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, NIS, atau NISN…" className="pl-9" aria-label="Cari siswa" />
            </div>
            <SelectInput value={classFilter} onChange={(event) => setClassFilter(event.target.value)} aria-label="Filter kelas">
              <option value="all">Semua kelas</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </SelectInput>
          </div>
          {loading ? (
            <LoadingState />
          ) : filtered.length === 0 ? (
            <EmptyState title="Tidak ada siswa" description="Ubah pencarian atau filter kelas." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((student: Student) => (
                <li key={student.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(student.id)}
                    className="flex w-full items-center gap-2 py-2.5 text-left transition hover:text-brand-800"
                  >
                    <BookOpenCheck className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{student.full_name}</span>
                      <span className="block text-xs text-slate-500">
                        {student.nisn ?? '-'} / {student.nis ?? '-'} · {className(student.class_id)}
                      </span>
                    </span>
                    <Badge tone={student.is_active ? 'success' : 'neutral'}>{student.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {selected && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <button type="button" onClick={() => setSelectedId(null)} className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Pilih siswa lain
                </button>
                <h2 className="font-heading text-lg font-bold text-slate-900">{selected.full_name}</h2>
                <p className="text-sm text-slate-500">
                  {selected.nisn ?? '-'} / {selected.nis ?? '-'} · {className(selected.class_id)} ·{' '}
                  {selected.gender === 'male' ? 'Laki-laki' : selected.gender === 'female' ? 'Perempuan' : '-'} ·{' '}
                  {selected.date_of_birth ? formatDisplayDate(selected.date_of_birth) : '-'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setPrintOpen(true)}>
                  <Printer className="h-4 w-4" aria-hidden /> Cetak buku induk
                </Button>
                {!canEditRecord && <Badge tone="warning">Mode baca-saja</Badge>}
              </div>
            </div>
            {completeness && (
              <div className="mt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
                  <span>Kelengkapan buku induk</span>
                  <span>{completeness.filled} dari {completeness.total} seksi terisi · {completeness.percent}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Kelengkapan buku induk" aria-valuenow={completeness.percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700" style={{ width: `${completeness.percent}%` }} />
                </div>
                {completeness.missing.length > 0 && (
                  <p className="mt-1 text-[11px] text-amber-700">Belum terisi: {completeness.missing.join(', ')}</p>
                )}
              </div>
            )}
          </Card>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Bagian buku induk">
            {(
              [
                ['data', 'Buku Induk (A–O)', BookOpenCheck],
                ['nilai', 'Nilai per Semester', GraduationCap]
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={detailTab === id}
                onClick={() => setDetailTab(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  detailTab === id
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden /> {label}
              </button>
            ))}
          </div>

          <ErrorBanner message={detailError} />
          {message && <p className="text-sm font-medium text-emerald-700">{message}</p>}
          {detailLoading ? (
            <LoadingState label="Memuat data buku induk…" />
          ) : detailTab === 'nilai' ? (
            <Card>
              <h2 className="font-semibold text-slate-900">G. Nilai per semester</h2>
              <p className="mt-1 text-sm text-slate-500">
                Kumpulan nilai {selected.full_name} per tahun pelajaran dari menu Akademik. Keseluruhan:{' '}
                {scores.count} penilaian · rata-rata {formatNilai(scores.average)} · tertinggi {formatNilai(scores.best)} ·
                terendah {formatNilai(scores.worst)}.
              </p>
              {semesterGroups.length === 0 ? (
                <EmptyState
                  title="Belum ada nilai"
                  description="Siswa ini belum memiliki penilaian. Nilai yang diinput guru di menu Akademik akan terkumpul di sini per semester."
                />
              ) : (
                semesterGroups.map((group) => (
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
                            <th className="py-2">Rincian</th>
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
          ) : (
            <>
              <Card>
                <FormSection title="A. Identitas peserta didik" description="Data pokok siswa; NIS/NISN/kelas diatur di Data Siswa.">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {([
                      ['nickname', 'Nama panggilan'],
                      ['nik', 'NIK'],
                      ['kk_number', 'No. Kartu Keluarga'],
                      ['birth_cert_number', 'No. akta kelahiran'],
                      ['religion', 'Agama'],
                      ['citizenship', 'Kewarganegaraan'],
                      ['blood_type', 'Golongan darah'],
                      ['daily_language', 'Bahasa sehari-hari'],
                      ['transportation', 'Transportasi ke sekolah']
                    ] as Array<[keyof DetailsForm, string]>).map(([key, label]) => (
                      <Field key={key} label={label}>
                        <TextInput
                          value={String(details[key] ?? '')}
                          disabled={!canEditRecord}
                          onChange={(event) => setDetails({ ...details, [key]: event.target.value })}
                        />
                      </Field>
                    ))}
                    <Field label="Anak ke-">
                      <TextInput type="number" min={1} value={details.child_order ?? ''} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, child_order: event.target.value ? Number(event.target.value) : null })} />
                    </Field>
                    <Field label="Jumlah saudara">
                      <TextInput type="number" min={0} value={details.siblings_count ?? ''} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, siblings_count: event.target.value ? Number(event.target.value) : null })} />
                    </Field>
                    <Field label="Status anak">
                      <SelectInput value={details.child_status} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, child_status: event.target.value as DetailsForm['child_status'] })}>
                        {['kandung', 'yatim', 'piatu', 'yatim piatu', 'angkat'].map((status) => (
                          <option key={status} value={status}>{status}</option>
                        ))}
                      </SelectInput>
                    </Field>
                    <Field label="Jarak ke sekolah (km)">
                      <TextInput type="number" min={0} step="0.1" value={details.distance_km ?? ''} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, distance_km: event.target.value ? Number(event.target.value) : null })} />
                    </Field>
                    <Field label="Telepon/HP">
                      <TextInput value={details.phone} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, phone: event.target.value })} />
                    </Field>
                    <Field label="Email">
                      <TextInput type="email" value={details.email} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, email: event.target.value })} />
                    </Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-4">
                    {([
                      ['street', 'Jalan'],
                      ['rt', 'RT'],
                      ['rw', 'RW'],
                      ['village', 'Desa/Kelurahan'],
                      ['district', 'Kecamatan'],
                      ['regency', 'Kabupaten'],
                      ['province', 'Provinsi'],
                      ['postal_code', 'Kode pos']
                    ] as Array<[keyof DetailsForm, string]>).map(([key, label]) => (
                      <Field key={key} label={label}>
                        <TextInput
                          value={String(details[key] ?? '')}
                          disabled={!canEditRecord}
                          onChange={(event) => setDetails({ ...details, [key]: event.target.value })}
                        />
                      </Field>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Riwayat penyakit/kelainan">
                      <TextareaInput rows={2} value={details.illness_history} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, illness_history: event.target.value })} />
                    </Field>
                    <Field label="Berkebutuhan khusus">
                      <TextareaInput rows={2} value={details.special_needs} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, special_needs: event.target.value })} />
                    </Field>
                  </div>
                  {canEditRecord && (
                    <div className="flex justify-end">
                      <Button loading={busy} onClick={() => void saveDetails()}>
                        <Save className="h-4 w-4" aria-hidden /> Simpan identitas
                      </Button>
                    </div>
                  )}
                </FormSection>
              </Card>

              <Card>
                <FormSection title="B. Kesehatan per tahun pelajaran" description="Berat/tinggi, status gizi, imunisasi, dan catatan UKS.">
                  <Field label="Tahun pelajaran">
                    <SelectInput value={activeYearId} onChange={(event) => setActiveYearId(event.target.value)}>
                      <option value="">– Pilih –</option>
                      {years.map((year) => (
                        <option key={year.id} value={year.id}>{year.name} {year.is_active ? '(aktif)' : ''}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {([
                      ['weight_kg', 'Berat (kg)'],
                      ['height_cm', 'Tinggi (cm)']
                    ] as Array<[keyof HealthForm, string]>).map(([key, label]) => (
                      <Field key={key} label={label}>
                        <TextInput
                          type="number"
                          min={0}
                          step="0.1"
                          value={(currentHealth?.[key] as number | null | undefined) ?? ''}
                          disabled={!canEditRecord || !activeYearId}
                          onChange={(event) =>
                            setHealth((prev) => {
                              const exists = prev.some((row) => row.academic_year_id === activeYearId);
                              if (!exists) return [...prev, { ...emptyHealth(activeYearId || null), [key]: event.target.value ? Number(event.target.value) : null }];
                              return prev.map((row) => (row.academic_year_id === activeYearId ? { ...row, [key]: event.target.value ? Number(event.target.value) : null } : row));
                            })
                          }
                        />
                      </Field>
                    ))}
                    {([
                      ['nutrition_status', 'Status gizi'],
                      ['immunization', 'Imunisasi'],
                      ['illness', 'Riwayat sakit'],
                      ['vision', 'Penglihatan'],
                      ['hearing', 'Pendengaran'],
                      ['dental', 'Gigi'],
                      ['uks_note', 'Catatan UKS']
                    ] as Array<[keyof HealthForm, string]>).map(([key, label]) => (
                      <Field key={key} label={label}>
                        <TextInput
                          value={String(currentHealth?.[key] ?? '')}
                          disabled={!canEditRecord || !activeYearId}
                          onChange={(event) =>
                            setHealth((prev) => {
                              const exists = prev.some((row) => row.academic_year_id === activeYearId);
                              if (!exists) return [...prev, { ...emptyHealth(activeYearId || null), [key]: event.target.value }];
                              return prev.map((row) => (row.academic_year_id === activeYearId ? { ...row, [key]: event.target.value } : row));
                            })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                  {health.length > 0 && (
                    <ul className="text-xs text-slate-500">
                      {health.map((row) => (
                        <li key={row.id ?? row.academic_year_id ?? 'baru'}>
                          {years.find((year) => year.id === row.academic_year_id)?.name ?? 'Tanpa tahun'}: BB {row.weight_kg ?? '-'} kg, TB {row.height_cm ?? '-'} cm
                          {row.uks_note ? ` · ${row.uks_note}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                  {canEditRecord && (
                    <div className="flex justify-end">
                      <Button loading={busy} onClick={() => void saveHealth()}>
                        <Save className="h-4 w-4" aria-hidden /> Simpan kesehatan
                      </Button>
                    </div>
                  )}
                </FormSection>
              </Card>

              <Card>
                <FormSection title="C. Orang tua & wali" description="Ayah, ibu, dan wali; isi wali bila berbeda dengan orang tua.">
                  {(Object.keys(PARENT_LABEL) as ParentKind[]).map((kind) => (
                    <div key={kind} className="rounded-xl border border-slate-200 p-3">
                      <p className="mb-2 text-sm font-bold text-slate-800">{PARENT_LABEL[kind]}</p>
                      <div className="grid gap-3 sm:grid-cols-3">
                        {([
                          ['full_name', 'Nama'],
                          ['nik', 'NIK'],
                          ['religion', 'Agama'],
                          ['education', 'Pendidikan'],
                          ['occupation', 'Pekerjaan'],
                          ['income', 'Penghasilan'],
                          ['phone', 'Telepon'],
                          ['address', 'Alamat']
                        ] as Array<[Exclude<keyof ParentForm, 'id' | 'kind' | 'is_alive' | 'guardian_relation'>, string]>).map(([key, label]) => (
                          <Field key={key} label={label}>
                            <TextInput
                              value={String(parents[kind][key] ?? '')}
                              disabled={!canEditRecord}
                              onChange={(event) => setParents({ ...parents, [kind]: { ...parents[kind], [key]: event.target.value } })}
                            />
                          </Field>
                        ))}
                        {kind === 'wali' && (
                          <Field label="Hubungan wali">
                            <TextInput value={parents.wali.guardian_relation} disabled={!canEditRecord} onChange={(event) => setParents({ ...parents, wali: { ...parents.wali, guardian_relation: event.target.value } })} />
                          </Field>
                        )}
                        <label className="flex items-center gap-2 text-sm text-slate-600">
                          <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={parents[kind].is_alive} disabled={!canEditRecord} onChange={(event) => setParents({ ...parents, [kind]: { ...parents[kind], is_alive: event.target.checked } })} />
                          Masih hidup
                        </label>
                      </div>
                    </div>
                  ))}
                  {canEditRecord && (
                    <div className="flex justify-end">
                      <Button loading={busy} onClick={() => void saveParents()}>
                        <Save className="h-4 w-4" aria-hidden /> Simpan orang tua
                      </Button>
                    </div>
                  )}
                </FormSection>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <h2 className="font-semibold text-slate-900">D–E. Pendidikan asal & riwayat masuk</h2>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Sekolah asal (SD/MI)">
                      <TextInput value={details.origin_school} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, origin_school: event.target.value })} />
                    </Field>
                    <Field label="Tahun lulus">
                      <TextInput value={details.origin_school_year} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, origin_school_year: event.target.value })} />
                    </Field>
                    <Field label="No. ijazah">
                      <TextInput value={details.origin_ijazah} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, origin_ijazah: event.target.value })} />
                    </Field>
                    <Field label="Nilai rata-rata">
                      <TextInput type="number" step="0.01" value={details.origin_average ?? ''} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, origin_average: event.target.value ? Number(event.target.value) : null })} />
                    </Field>
                    <Field label="Alamat sekolah asal">
                      <TextInput value={details.origin_school_address} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, origin_school_address: event.target.value })} />
                    </Field>
                    <Field label="Jalur masuk">
                      <TextInput value={details.entry_path} disabled={!canEditRecord} placeholder="PPDB / online / mutasi" onChange={(event) => setDetails({ ...details, entry_path: event.target.value })} />
                    </Field>
                    <Field label="No. pendaftaran">
                      <TextInput value={details.registration_number} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, registration_number: event.target.value })} />
                    </Field>
                    <Field label="Tanggal daftar">
                      <TextInput type="date" value={details.registration_date ?? ''} disabled={!canEditRecord} onChange={(event) => setDetails({ ...details, registration_date: event.target.value || null })} />
                    </Field>
                  </div>
                  {canEditRecord && (
                    <div className="mt-3 flex justify-end">
                      <Button loading={busy} onClick={() => void saveDetails()}>
                        <Save className="h-4 w-4" aria-hidden /> Simpan D–E
                      </Button>
                    </div>
                  )}
                </Card>

                <Card>
                  <h2 className="font-semibold text-slate-900">G–I. Ringkasan otomatis</h2>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-3"><dt className="text-slate-500">Nilai tercatat</dt><dd className="font-medium">{scores.count} · rata-rata {scores.average} · tertinggi {scores.best} · terendah {scores.worst}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-slate-500">Kehadiran</dt><dd className="font-medium">Hadir {attendance.present}, telat {attendance.late}, sakit {attendance.sick}, izin {attendance.excused}, alpa {attendance.absent} ({attendance.attendanceRate}%)</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-slate-500">Prestasi</dt><dd className="font-medium">{related.achievements.length} tercatat</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-slate-500">Mutasi</dt><dd className="font-medium">{related.mutations.length} tercatat</dd></div>
                  </dl>
                  {related.scores.length > 0 && (
                    <Button variant="secondary" className="mt-3" onClick={() => setDetailTab('nilai')}>
                      <GraduationCap className="h-4 w-4" aria-hidden /> Lihat nilai per semester
                    </Button>
                  )}
                  {related.achievements.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      {related.achievements.map((row) => (
                        <li key={row.id}>{row.title} · {row.level} · {formatDisplayDate(row.achieved_on)}</li>
                      ))}
                    </ul>
                  )}
                  {related.mutations.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      {related.mutations.map((row) => (
                        <li key={row.id}>{row.kind} · {formatDisplayDate(row.effective_date)} {row.note ? `· ${row.note}` : ''}</li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>

              {EXTRA_TABLES.map((cfg) => (
                <Card key={cfg.table}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-slate-900">{cfg.title}</h2>
                      {cfg.description && <p className="mt-0.5 text-sm text-slate-500">{cfg.description}</p>}
                    </div>
                    {canEditRecord && (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          setExtras((prev) => ({
                            ...prev,
                            [cfg.table]: [
                              ...(prev[cfg.table] ?? []),
                              { __new: true, ...(cfg.yearScoped ? { academic_year_id: activeYearId } : {}) }
                            ]
                          }))
                        }
                      >
                        Tambah baris
                      </Button>
                    )}
                  </div>
                  {(extras[cfg.table] ?? []).length === 0 ? (
                    <p className="mt-2 text-sm text-slate-500">Belum ada data.</p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {(extras[cfg.table] ?? []).map((row, index) => (
                        <li key={String(row.id ?? row.student_id ?? `baru-${index}`)} className="rounded-xl border border-slate-200 p-2.5">
                          <div className="grid gap-2 sm:grid-cols-3">
                            {cfg.yearScoped && (
                              <Field label="Tahun pelajaran">
                                <SelectInput
                                  value={String(row.academic_year_id ?? '')}
                                  disabled={!canEditRecord}
                                  onChange={(event) => patchExtra(cfg.table, index, { academic_year_id: event.target.value || null })}
                                >
                                  <option value="">– Tidak ditentukan –</option>
                                  {years.map((year) => (
                                    <option key={year.id} value={year.id}>{year.name}</option>
                                  ))}
                                </SelectInput>
                              </Field>
                            )}
                            {cfg.columns.map((column) => (
                              <Field key={column.key} label={column.label}>
                                <TextInput
                                  type={column.type ?? 'text'}
                                  value={String(row[column.key] ?? '')}
                                  disabled={!canEditRecord}
                                  onChange={(event) =>
                                    patchExtra(cfg.table, index, {
                                      [column.key]:
                                        column.type === 'number'
                                          ? event.target.value
                                            ? Number(event.target.value)
                                            : null
                                          : event.target.value
                                    })
                                  }
                                />
                              </Field>
                            ))}
                          </div>
                          {canEditRecord && (
                            <div className="mt-2 flex justify-end gap-2">
                              <Button variant="secondary" loading={busy} onClick={() => void saveExtraRow(cfg, row)}>
                                Simpan
                              </Button>
                              <Button variant="ghost" className="text-rose-700" disabled={Boolean(row.__new)} onClick={() => void deleteExtraRow(cfg, row)}>
                                Hapus
                              </Button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              ))}

              <Card>
                <h2 className="font-semibold text-slate-900">O. Lembar revisi data</h2>
                <p className="mt-1 text-sm text-slate-500">Perubahan identitas buku induk tercatat otomatis.</p>
                {revisions.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Belum ada revisi.</p>
                ) : (
                  <ul className="mt-3 space-y-1 text-xs text-slate-600">
                    {revisions.map((row) => (
                      <li key={row.id}>{formatDateTimeJakarta(row.changed_at)} · {row.note || '-'}</li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {printOpen && selected &&
        createPortal(
          <div className="print-sheet-root">
            <div className="print-page" style={{ boxSizing: 'border-box', width: '210mm', minHeight: '297mm', padding: '15mm', background: '#ffffff', color: '#111111', fontFamily: "'Times New Roman', Times, serif", fontSize: '11pt', lineHeight: 1.4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5mm', borderBottom: '2px double #111', paddingBottom: '2mm' }}>
                {logoUrl && <img src={logoUrl} alt="" style={{ width: '20mm', height: 'auto', objectFit: 'contain' }} />}
                <div style={{ flex: 1, textAlign: 'center', lineHeight: 1.3 }}>
                  <p style={{ fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: '9pt' }}>Sekolah Menengah Pertama</p>
                  <p style={{ fontWeight: 800, fontSize: '15pt', textTransform: 'uppercase' }}>{settings?.school_name}</p>
                  <p style={{ fontSize: '8.5pt' }}>{settings?.address}</p>
                  <p style={{ fontSize: '8.5pt' }}>
                    {settings?.phone ? `Telp : ${settings.phone}` : ''} {settings?.email ? ` · Email : ${settings.email}` : ''}
                  </p>
                  <p style={{ fontSize: '8.5pt' }}>{settings?.website ? `Website : ${settings.website}` : ''}</p>
                </div>
                {logoUrl && <div style={{ width: '20mm' }} aria-hidden />}
              </div>

              <p style={{ marginTop: '5mm', textAlign: 'center', fontWeight: 800, fontSize: '14pt', letterSpacing: '0.06em' }}>BUKU INDUK PESERTA DIDIK</p>
              <p style={{ textAlign: 'center', fontSize: '10pt' }}>Tahun Pelajaran {activeYear?.name ?? '-'}</p>

              <h3 style={{ marginTop: '4mm', fontWeight: 700 }}>A. Identitas Peserta Didik</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
                <tbody>
                  {[
                    ['Nama lengkap', selected.full_name],
                    ['Nama panggilan', details.nickname],
                    ['NISN / NIS', `${selected.nisn ?? '-'} / ${selected.nis ?? '-'}`],
                    ['NIK / No. KK', `${details.nik || '-'} / ${details.kk_number || '-'}`],
                    ['Jenis kelamin', selected.gender === 'male' ? 'Laki-laki' : selected.gender === 'female' ? 'Perempuan' : '-'],
                    ['Tempat & tanggal lahir', selected.date_of_birth ? formatDisplayDate(selected.date_of_birth) : '-'],
                    ['Agama', details.religion || '-'],
                    ['Alamat', [details.street, details.rt && `RT ${details.rt}`, details.rw && `RW ${details.rw}`, details.village, details.district, details.regency, details.province, details.postal_code].filter(Boolean).join(', ') || '-'],
                    ['Telepon / Email', `${details.phone || '-'} / ${details.email || '-'}`],
                    ['Kelas', className(selected.class_id)]
                  ].map(([label, value]) => (
                    <tr key={label}>
                      <td style={{ padding: '1mm 0', width: '38%', color: '#333' }}>{label}</td>
                      <td style={{ padding: '1mm 0' }}>: {value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 style={{ marginTop: '4mm', fontWeight: 700 }}>C. Orang Tua & Wali</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10pt' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #999', textAlign: 'left' }}>
                    <th style={{ padding: '1mm 0' }}>Status</th><th>Nama</th><th>Pekerjaan</th><th>Telepon</th>
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(PARENT_LABEL) as ParentKind[]).map((kind) => (
                    <tr key={kind} style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '1mm 0' }}>{PARENT_LABEL[kind]}</td>
                      <td>{parents[kind].full_name || '-'}</td>
                      <td>{parents[kind].occupation || '-'}</td>
                      <td>{parents[kind].phone || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 style={{ marginTop: '4mm', fontWeight: 700 }}>G–I. Nilai, Kehadiran, Prestasi</h3>
              {semesterGroups.length > 0 ? (
                <>
                  <p style={{ fontSize: '10pt' }}>
                    Nilai keseluruhan: {scores.count} penilaian, rata-rata {formatNilai(scores.average)}, tertinggi{' '}
                    {formatNilai(scores.best)}, terendah {formatNilai(scores.worst)}.
                  </p>
                  {semesterGroups.map((group) => (
                    <div key={group.yearId ?? 'tanpa-tahun'} style={{ marginTop: '2mm' }}>
                      <p style={{ fontWeight: 700, fontSize: '10pt' }}>
                        {group.yearLabel}
                        {group.semester !== null ? ` — Semester ${group.semester}` : ''} (rata-rata {formatNilai(group.average)})
                      </p>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9.5pt' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                            <th style={{ padding: '1mm' }}>Mata Pelajaran</th>
                            <th style={{ padding: '1mm', textAlign: 'right' }}>Nilai Rata-rata</th>
                            <th style={{ padding: '1mm', textAlign: 'right' }}>Penilaian</th>
                            <th style={{ padding: '1mm' }}>Rincian</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.subjects.map((s) => (
                            <tr key={s.subjectName} style={{ borderBottom: '1px solid #eee' }}>
                              <td style={{ padding: '1mm' }}>{s.subjectName}</td>
                              <td style={{ padding: '1mm', textAlign: 'right' }}>{formatNilai(s.average)}</td>
                              <td style={{ padding: '1mm', textAlign: 'right' }}>{s.count}</td>
                              <td style={{ padding: '1mm' }}>
                                {s.assessments.map((a) => `${a.title}: ${a.score}/${a.maxScore}`).join(' · ')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </>
              ) : (
                <p style={{ fontSize: '10pt' }}>Nilai: belum ada catatan.</p>
              )}
              <p style={{ fontSize: '10pt' }}>
                Kehadiran: hadir {attendance.present}, telat {attendance.late}, sakit {attendance.sick}, izin {attendance.excused}, alpa {attendance.absent} ({attendance.attendanceRate}%).<br />
                Prestasi: {related.achievements.map((row) => row.title).join('; ') || '-'}
              </p>

              <h3 style={{ marginTop: '4mm', fontWeight: 700 }}>M. Mutasi</h3>
              <p style={{ fontSize: '10pt' }}>
                {related.mutations.map((row) => `${row.kind} ${formatDisplayDate(row.effective_date)}${row.note ? ` (${row.note})` : ''}`).join('; ') || 'Tidak ada mutasi.'}
              </p>

              <div style={{ marginTop: '10mm', width: '45%', marginLeft: 'auto', textAlign: 'left' }}>
                <p>Kedungpring, {formatDisplayDate(new Date().toISOString().slice(0, 10))}</p>
                <p>Kepala Sekolah,</p>
                <div style={{ height: '16mm' }} />
                <p style={{ fontWeight: 700, textDecoration: 'underline' }}>{settings?.principal_name || '-'}</p>
              </div>
              <p style={{ marginTop: '6mm', fontSize: '8pt', color: '#555' }}>
                Dicetak {formatDateTimeJakarta(new Date().toISOString())} dari SiKANDA 45-3.
              </p>
            </div>
          </div>,
          document.body
        )}

      {printRecap &&
        createPortal(
          <div className="print-sheet-root">
            <div className="print-page" style={{ boxSizing: 'border-box', width: '210mm', minHeight: '297mm', padding: '15mm', background: '#ffffff', color: '#111111', fontFamily: "'Times New Roman', Times, serif", fontSize: '11pt', lineHeight: 1.4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5mm', borderBottom: '2px double #111', paddingBottom: '2mm' }}>
                {logoUrl && <img src={logoUrl} alt="" style={{ width: '20mm', height: 'auto', objectFit: 'contain' }} />}
                <div style={{ flex: 1, textAlign: 'center', lineHeight: 1.3 }}>
                  <p style={{ fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: '9pt' }}>Sekolah Menengah Pertama</p>
                  <p style={{ fontWeight: 800, fontSize: '15pt', textTransform: 'uppercase' }}>{settings?.school_name}</p>
                  <p style={{ fontSize: '8.5pt' }}>{settings?.address}</p>
                </div>
                {logoUrl && <div style={{ width: '20mm' }} aria-hidden />}
              </div>

              <p style={{ marginTop: '5mm', textAlign: 'center', fontWeight: 800, fontSize: '13pt', letterSpacing: '0.06em' }}>REKAP BUKU INDUK PESERTA DIDIK</p>
              <p style={{ textAlign: 'center', fontSize: '10pt' }}>
                Tahun Pelajaran {activeYear?.name ?? '-'} · {filtered.length} siswa
                {classFilter !== 'all' ? ` · Kelas ${className(classFilter)}` : ''}
              </p>

              <table style={{ width: '100%', marginTop: '4mm', borderCollapse: 'collapse', fontSize: '9.5pt' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #333', textAlign: 'left' }}>
                    <th style={{ padding: '1.2mm', width: '8mm' }}>No</th>
                    <th style={{ padding: '1.2mm' }}>Nama</th>
                    <th style={{ padding: '1.2mm' }}>NISN</th>
                    <th style={{ padding: '1.2mm' }}>NIS</th>
                    <th style={{ padding: '1.2mm' }}>Kelas</th>
                    <th style={{ padding: '1.2mm' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((student, index) => (
                    <tr key={student.id} style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '1.2mm' }}>{index + 1}</td>
                      <td style={{ padding: '1.2mm' }}>{student.full_name}</td>
                      <td style={{ padding: '1.2mm' }}>{student.nisn ?? '-'}</td>
                      <td style={{ padding: '1.2mm' }}>{student.nis ?? '-'}</td>
                      <td style={{ padding: '1.2mm' }}>{className(student.class_id)}</td>
                      <td style={{ padding: '1.2mm' }}>{student.is_active ? 'Aktif' : 'Nonaktif/alumni'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ marginTop: '10mm', width: '45%', marginLeft: 'auto', textAlign: 'left' }}>
                <p>Kedungpring, {formatDisplayDate(new Date().toISOString().slice(0, 10))}</p>
                <p>Kepala Sekolah,</p>
                <div style={{ height: '16mm' }} />
                <p style={{ fontWeight: 700, textDecoration: 'underline' }}>{settings?.principal_name || '-'}</p>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
