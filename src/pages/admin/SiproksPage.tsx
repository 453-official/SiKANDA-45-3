import { useMemo, useState } from 'react';
import { ClipboardList, Target } from 'lucide-react';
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
  StorageBar, SummaryRows, SummaryPanel,
  TextInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { useAuth } from '../../hooks/useAuth';
import { STAFF_CATEGORIES, STAFF_CATEGORY_LABELS, toStaffCategory } from '../../lib/access';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { enqueueDriveMirror } from '../../lib/googleDrive';
import { siproksFolderFor } from '../../lib/driveTaxonomy';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import type { AcademicYear } from '../../lib/types';
import {
  ACTIVITY_TYPE_LABELS,
  DOCUMENT_KIND_LABELS,
  PROGRAM_BIDANG_LABELS,
  PROGRAM_STATUS_LABELS,
  averageProgress,
  countDocumentsByKind,
  budgetSummary,
  filterPrograms,
  formatRupiah,
  type ActivityType,
  type DocumentKind,
  type ProgramBidang,
  type ProgramStatus,
  type SiproksDocument,
  type SiproksProgram,
  type SiproksReport
} from '../../lib/siproks';

interface ProgramForm {
  id: string | null;
  name: string;
  bidang: ProgramBidang;
  activity_type: ActivityType;
  committee_name: string;
  description: string;
  pic: string;
  starts_on: string;
  ends_on: string;
  target: string;
  budget_planned: string;
  budget_realized: string;
  status: ProgramStatus;
  progress: string;
  note: string;
  ownerCategory: string;
  publishStatus: 'draft' | 'submitted' | 'published';
  academicYearId: string;
  semester: string;
}

interface ReportForm {
  programId: string;
  report_date: string;
  progress: string;
  realized_amount: string;
  note: string;
}

export function SiproksPage() {
  const [filterBidang, setFilterBidang] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterActivity, setFilterActivity] = useState('all');
  const [programForm, setProgramForm] = useState<ProgramForm | null>(null);
  const [reportForm, setReportForm] = useState<ReportForm | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [docsProgram, setDocsProgram] = useState<SiproksProgram | null>(null);
  const [docKind, setDocKind] = useState<DocumentKind>('sk');
  const [docTitle, setDocTitle] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [docIssued, setDocIssued] = useState('');
  const [docNote, setDocNote] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docBusy, setDocBusy] = useState(false);
  const [filterOwn, setFilterOwn] = useState(false);

  const { data, loading, error, reload } = useAsyncData(async () => {
    const client = requireSupabase();
    const [programs, reports, documents, years] = await Promise.all([
      client.from('siproks_programs').select('*').order('created_at', { ascending: false }),
      client.from('siproks_reports').select('*').order('report_date', { ascending: false }),
      client.from('siproks_documents').select('*').order('created_at', { ascending: false }),
      client.from('academic_years').select('*').order('start_date', { ascending: false })
    ]);
    if (programs.error) throw new Error(programs.error.message);
    if (reports.error) throw new Error(reports.error.message);
    if (documents.error) throw new Error(documents.error.message);
    return {
      programs: (programs.data ?? []) as SiproksProgram[],
      reports: (reports.data ?? []) as SiproksReport[],
      documents: (documents.data ?? []) as SiproksDocument[],
      years: (years.data ?? []) as AcademicYear[]
    };
  }, []);

  const canWrite = useAdminModuleWrite('siproks');
  const { profile } = useAuth();
  const myCategory = toStaffCategory(profile?.staff_category);
  const isOwner = (item: SiproksProgram) => (item.owner_category ?? 'admin') === myCategory;
  const canEditProgram = (item: SiproksProgram) => canWrite || (isOwner(item) && item.publish_status === 'draft');
  const programs = useMemo(() => data?.programs ?? [], [data?.programs]);
  const visible = useMemo(
    () =>
      filterPrograms(programs, filterBidang, filterStatus, filterActivity).filter(
        (item) => !filterOwn || (item.owner_category ?? 'admin') === myCategory
      ),
    [programs, filterBidang, filterStatus, filterActivity, filterOwn, myCategory]
  );
  const summary = budgetSummary(programs);
  const running = programs.filter((item) => item.status === 'berjalan' || item.status === 'tertunda');

  const emptyProgram: ProgramForm = {
    id: null,
    name: '',
    bidang: 'kurikulum',
    activity_type: 'akademik',
    committee_name: '',
    description: '',
    pic: '',
    starts_on: todayInJakarta(),
    ends_on: '',
    target: '',
    budget_planned: '0',
    budget_realized: '0',
    status: 'rencana',
    progress: '0',
    note: '',
    ownerCategory: 'admin',
    publishStatus: 'draft',
    academicYearId: '',
    semester: ''
  };

  const editProgram = (item: SiproksProgram) =>
    setProgramForm({
      id: item.id,
      name: item.name,
      bidang: item.bidang,
      activity_type: item.activity_type,
      committee_name: item.committee_name,
      description: item.description,
      pic: item.pic,
      starts_on: item.starts_on ?? '',
      ends_on: item.ends_on ?? '',
      target: item.target,
      budget_planned: String(item.budget_planned),
      budget_realized: String(item.budget_realized),
      status: item.status,
      progress: String(item.progress),
      note: item.note,
      ownerCategory: item.owner_category ?? 'admin',
      publishStatus: item.publish_status ?? 'published',
      academicYearId: item.academic_year_id ?? '',
      semester: item.semester ?? ''
    });

  const saveProgram = async () => {
    if (!programForm || busy) return;
    if (!programForm.name.trim()) {
      setActionError('Nama program wajib diisi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const client = requireSupabase();
      const payload = {
        name: programForm.name.trim(),
        bidang: programForm.bidang,
        activity_type: programForm.activity_type,
        committee_name: programForm.committee_name.trim(),
        description: programForm.description.trim(),
        pic: programForm.pic.trim(),
        starts_on: programForm.starts_on || null,
        ends_on: programForm.ends_on || null,
        target: programForm.target.trim(),
        budget_planned: Math.max(0, Number(programForm.budget_planned) || 0),
        budget_realized: Math.max(0, Number(programForm.budget_realized) || 0),
        status: programForm.status,
        progress: Math.max(0, Math.min(100, Math.round(Number(programForm.progress) || 0))),
        note: programForm.note.trim(),
        owner_category: programForm.ownerCategory,
        publish_status: programForm.publishStatus,
        academic_year_id: programForm.academicYearId || null,
        semester: programForm.semester.trim()
      };
      const result = programForm.id
        ? await client.from('siproks_programs').update(payload).eq('id', programForm.id)
        : await client.from('siproks_programs').insert(payload);
      if (result.error) throw new Error(result.error.message);
      setProgramForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const setProgramPublish = async (id: string, status: 'draft' | 'submitted' | 'published') => {
    setActionError(null);
    const { error: updateError } = await requireSupabase()
      .from('siproks_programs')
      .update({ publish_status: status })
      .eq('id', id);
    if (updateError) setActionError(updateError.message);
    else reload();
  };

  const deleteProgram = async (id: string) => {
    if (!window.confirm('Hapus program kerja ini beserta laporannya?')) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('siproks_programs').delete().eq('id', id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  const saveReport = async () => {
    if (!reportForm || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const { error: insertError } = await requireSupabase().from('siproks_reports').insert({
        program_id: reportForm.programId,
        report_date: reportForm.report_date,
        progress: reportForm.progress === '' ? null : Math.max(0, Math.min(100, Math.round(Number(reportForm.progress)))),
        realized_amount: Math.max(0, Number(reportForm.realized_amount) || 0),
        note: reportForm.note.trim()
      });
      if (insertError) throw new Error(insertError.message);
      setReportForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteReport = async (id: string) => {
    if (!window.confirm('Hapus laporan realisasi ini?')) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('siproks_reports').delete().eq('id', id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  const documentsOf = (programId: string) =>
    (data?.documents ?? []).filter((item) => item.program_id === programId);

  const openDocs = (item: SiproksProgram) => {
    setDocsProgram(item);
    setDocKind('sk');
    setDocTitle('');
    setDocNumber('');
    setDocIssued(todayInJakarta());
    setDocNote('');
    setDocFile(null);
  };

  const fileSafeName = (name: string) => name.replace(/[^\w.-]+/g, '_').slice(-80);

  const saveDocument = async () => {
    if (!docsProgram || docBusy) return;
    if (!docTitle.trim()) {
      setActionError('Judul dokumen wajib diisi.');
      return;
    }
    setDocBusy(true);
    setActionError(null);
    try {
      const client = requireSupabase();
      let filePath = '';
      let fileName = '';
      if (docFile) {
        fileName = docFile.name;
        filePath = `${docsProgram.id}/${Date.now()}-${fileSafeName(docFile.name)}`;
        const { error: uploadError } = await client.storage
          .from('siproks-documents')
          .upload(filePath, docFile, { upsert: false, contentType: docFile.type || undefined });
        if (uploadError) throw new Error(uploadError.message);
      }
      const { error: insertError } = await client.from('siproks_documents').insert({
        program_id: docsProgram.id,
        kind: docKind,
        title: docTitle.trim(),
        number: docNumber.trim(),
        issued_on: docIssued || null,
        file_path: filePath,
        file_name: fileName,
        note: docNote.trim()
      });
      if (insertError) throw new Error(insertError.message);
      if (filePath) {
        void enqueueDriveMirror({
          sourceSystem: 'epresensi-storage',
          sourceBucket: 'siproks-documents',
          sourcePath: filePath,
          folderPath: siproksFolderFor(docsProgram.name, docKind),
          fileName,
          mimeType: docFile?.type || null
        });
      }
      setDocTitle('');
      setDocNumber('');
      setDocNote('');
      setDocFile(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setDocBusy(false);
    }
  };

  const openDocument = async (doc: SiproksDocument) => {
    if (!doc.file_path) return;
    setActionError(null);
    const { data: signed, error: signError } = await requireSupabase()
      .storage.from('siproks-documents')
      .createSignedUrl(doc.file_path, 3600);
    if (signError) {
      setActionError(signError.message);
      return;
    }
    window.open(signed.signedUrl, '_blank', 'noopener');
  };

  const deleteDocument = async (doc: SiproksDocument) => {
    if (!window.confirm('Hapus dokumen ini?')) return;
    setActionError(null);
    const client = requireSupabase();
    if (doc.file_path) await client.storage.from('siproks-documents').remove([doc.file_path]);
    const { error: deleteError } = await client.from('siproks_documents').delete().eq('id', doc.id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  const programOfReport = programs.find((item) => item.id === reportForm?.programId) ?? null;
  const reportsOf = (programId: string) =>
    (data?.reports ?? []).filter((item) => item.program_id === programId);

  const statusTone = (status: ProgramStatus) =>
    status === 'selesai' ? 'success' : status === 'tertunda' ? 'warning' : status === 'batal' ? 'danger' : status === 'berjalan' ? 'info' : 'neutral';

  const progressBar = (value: number) => (
    <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`Progres ${value}%`}>
      <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );

  return (
    <>
      <PageHeader
        title="SIPROKS"
        subtitle="Sistem Informasi Program Kerja Sekolah: program, target, anggaran, dan realisasinya."
        action={
          <Button onClick={() => setProgramForm({ ...emptyProgram, ownerCategory: myCategory })}>
            <ClipboardList className="h-4 w-4" aria-hidden /> Tambah program
          </Button>
        }
      />
      <ErrorBanner message={error ?? actionError} />
      {!loading && !data && error && (
        <Card className="mb-4">
          <p className="text-sm text-slate-600">Data belum dapat dimuat. Periksa koneksi lalu coba lagi.</p>
          <Button variant="secondary" className="mt-2" onClick={reload}>
            Coba lagi
          </Button>
        </Card>
      )}
      {loading && <LoadingState />}
      {!loading && data && (
        <div className="space-y-4">
          <SummaryPanel>
            <StorageBar
              label="Serapan anggaran"
                formatValue={formatRupiah}
              segments={
                [
                { label: 'Terealisasi', value: summary.realized, color: '#1e4fd6' },
                { label: 'Belum', value: Math.max(0, summary.planned - summary.realized), color: '#cbd5e1' },
                ]
              }
            />
            <SummaryRows
              rows={
                [
                { label: 'Total program', note: `${running.length} berjalan/tertunda`, value: programs.length },
                { label: 'Progres rata-rata', value: `${averageProgress(programs)}%` },
                ]
              }
            />
          </SummaryPanel>

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-semibold text-slate-900">Program Kerja</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Setiap program bisa punya laporan realisasi (progres & anggaran terpakai) di riwayatnya.
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:max-w-2xl">
              <SelectInput value={filterBidang} onChange={(event) => setFilterBidang(event.target.value)} aria-label="Filter bidang">
                <option value="all">Semua bidang</option>
                {(Object.keys(PROGRAM_BIDANG_LABELS) as ProgramBidang[]).map((bidang) => (
                  <option key={bidang} value={bidang}>
                    {PROGRAM_BIDANG_LABELS[bidang]}
                  </option>
                ))}
              </SelectInput>
              <SelectInput value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)} aria-label="Filter status">
                <option value="all">Semua status</option>
                {(Object.keys(PROGRAM_STATUS_LABELS) as ProgramStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {PROGRAM_STATUS_LABELS[status]}
                  </option>
                ))}
              </SelectInput>
              <SelectInput value={filterActivity} onChange={(event) => setFilterActivity(event.target.value)} aria-label="Filter jenis kegiatan">
                <option value="all">Semua jenis kegiatan</option>
                {(Object.keys(ACTIVITY_TYPE_LABELS) as ActivityType[]).map((jenis) => (
                  <option key={jenis} value={jenis}>
                    {ACTIVITY_TYPE_LABELS[jenis]}
                  </option>
                ))}
              </SelectInput>
            </div>
            <label className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={filterOwn} onChange={(event) => setFilterOwn(event.target.checked)} />
              Hanya program saya
            </label>
            {visible.length === 0 ? (
              <EmptyState title="Belum ada program" description="Tambahkan program kerja pertama dengan tombol di atas." />
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Program</th>
                      <th className="py-2">Bidang</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Progres</th>
                      <th className="py-2 text-right">Anggaran</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visible.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2">
                          <span className="block font-medium">{item.name}</span>
                          <span className="block text-xs text-slate-500">
                            {ACTIVITY_TYPE_LABELS[item.activity_type] ?? 'Akademik'}
                            {item.committee_name ? ` · ${item.committee_name}` : ''}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {item.pic || '-'}
                            {item.ends_on ? ` · s.d. ${formatDisplayDate(item.ends_on)}` : ''}
                          </span>
                        </td>
                        <td className="py-2 text-slate-500">{PROGRAM_BIDANG_LABELS[item.bidang]}</td>
                        <td className="py-2">
                          <Badge tone={statusTone(item.status)}>{PROGRAM_STATUS_LABELS[item.status]}</Badge>
                          <Badge tone={item.publish_status === 'published' ? 'success' : item.publish_status === 'submitted' ? 'info' : 'warning'}>
                            {item.publish_status === 'published' ? 'Terbit' : item.publish_status === 'submitted' ? 'Diajukan' : 'Draf'}
                          </Badge>
                          <span className="block text-[11px] text-slate-500">{STAFF_CATEGORY_LABELS[toStaffCategory(item.owner_category)]}</span>
                        </td>
                        <td className="py-2">
                          <div className="flex items-center gap-2">
                            {progressBar(item.progress)}
                            <span className="text-xs tabular-nums text-slate-500">{item.progress}%</span>
                          </div>
                        </td>
                        <td className="py-2 text-right text-xs tabular-nums text-slate-600">
                          {formatRupiah(item.budget_realized)}
                          <span className="block text-slate-400">dari {formatRupiah(item.budget_planned)}</span>
                        </td>
                        <td className="py-2 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button variant="secondary" onClick={() => openDocs(item)}>
                              Dokumen ({documentsOf(item.id).length})
                            </Button>
                            {canWrite && item.publish_status === 'submitted' && (
                              <Button variant="secondary" onClick={() => void setProgramPublish(item.id, 'published')}>
                                Terbitkan
                              </Button>
                            )}
                            {canWrite && item.publish_status === 'published' && (
                              <Button variant="secondary" onClick={() => void setProgramPublish(item.id, 'draft')}>
                                Drafkan
                              </Button>
                            )}
                            {!canWrite && isOwner(item) && item.publish_status === 'draft' && (
                              <Button variant="secondary" onClick={() => void setProgramPublish(item.id, 'submitted')}>
                                Ajukan
                              </Button>
                            )}
                            <Button
                              variant="secondary"
                              disabled={!canWrite}
                              onClick={() =>
                                setReportForm({
                                  programId: item.id,
                                  report_date: todayInJakarta(),
                                  progress: String(item.progress),
                                  realized_amount: '0',
                                  note: ''
                                })
                              }
                            >
                              Laporan ({reportsOf(item.id).length})
                            </Button>
                            <Button variant="secondary" disabled={!canEditProgram(item)} onClick={() => editProgram(item)}>
                              Ubah
                            </Button>
                            <Button variant="ghost" className="text-rose-700" disabled={!canEditProgram(item)} onClick={() => void deleteProgram(item.id)}>
                              Hapus
                            </Button>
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
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Target className="h-4 w-4" aria-hidden /> Program Berjalan
            </h2>
            {running.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Tidak ada program berjalan atau tertunda.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {running.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-800">{item.name}</span>
                      <span className="text-xs text-slate-500">
                        {PROGRAM_BIDANG_LABELS[item.bidang]} · {item.target || 'tanpa target tertulis'}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {progressBar(item.progress)}
                      <span className="w-10 text-right text-xs tabular-nums text-slate-500">{item.progress}%</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* ---------- Form program ---------- */}
      <Modal open={programForm !== null} title={programForm?.id ? 'Ubah program kerja' : 'Tambah program kerja'} onClose={() => setProgramForm(null)}>
        {programForm && (
          <div className="space-y-3">
            <Field label="Nama program">
              <TextInput value={programForm.name} onChange={(event) => setProgramForm({ ...programForm, name: event.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Pemilik program (kategori)">
                <SelectInput
                  value={programForm.ownerCategory}
                  disabled={!canWrite}
                  onChange={(event) => setProgramForm({ ...programForm, ownerCategory: event.target.value })}
                >
                  {STAFF_CATEGORIES.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.label}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Status terbit">
                <SelectInput
                  value={programForm.publishStatus}
                  onChange={(event) =>
                    setProgramForm({ ...programForm, publishStatus: event.target.value as ProgramForm['publishStatus'] })
                  }
                >
                  <option value="draft">Draf</option>
                  <option value="submitted">Diajukan</option>
                  <option value="published" disabled={!canWrite}>Terbit</option>
                </SelectInput>
              </Field>
              <Field label="Tahun ajaran">
                <SelectInput
                  value={programForm.academicYearId}
                  onChange={(event) => setProgramForm({ ...programForm, academicYearId: event.target.value })}
                >
                  <option value="">– Tidak ditentukan –</option>
                  {(data?.years ?? []).map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name} {year.is_active ? '(aktif)' : ''}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Semester">
                <TextInput
                  value={programForm.semester}
                  placeholder="Ganjil / Genap"
                  onChange={(event) => setProgramForm({ ...programForm, semester: event.target.value })}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Bidang">
                <SelectInput
                  value={programForm.bidang}
                  onChange={(event) => setProgramForm({ ...programForm, bidang: event.target.value as ProgramBidang })}
                >
                  {(Object.keys(PROGRAM_BIDANG_LABELS) as ProgramBidang[]).map((bidang) => (
                    <option key={bidang} value={bidang}>
                      {PROGRAM_BIDANG_LABELS[bidang]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Jenis kegiatan">
                <SelectInput
                  value={programForm.activity_type}
                  onChange={(event) => setProgramForm({ ...programForm, activity_type: event.target.value as ActivityType })}
                >
                  {(Object.keys(ACTIVITY_TYPE_LABELS) as ActivityType[]).map((jenis) => (
                    <option key={jenis} value={jenis}>
                      {ACTIVITY_TYPE_LABELS[jenis]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Kepanitiaan (opsional)">
                <TextInput
                  value={programForm.committee_name}
                  onChange={(event) => setProgramForm({ ...programForm, committee_name: event.target.value })}
                  placeholder="Panitia / tim pelaksana"
                />
              </Field>
              <Field label="Penanggung jawab">
                <TextInput value={programForm.pic} onChange={(event) => setProgramForm({ ...programForm, pic: event.target.value })} />
              </Field>
              <Field label="Mulai">
                <TextInput
                  type="date"
                  value={programForm.starts_on}
                  onChange={(event) => setProgramForm({ ...programForm, starts_on: event.target.value })}
                />
              </Field>
              <Field label="Selesai">
                <TextInput
                  type="date"
                  value={programForm.ends_on}
                  onChange={(event) => setProgramForm({ ...programForm, ends_on: event.target.value })}
                />
              </Field>
              <Field label="Status">
                <SelectInput
                  value={programForm.status}
                  onChange={(event) => setProgramForm({ ...programForm, status: event.target.value as ProgramStatus })}
                >
                  {(Object.keys(PROGRAM_STATUS_LABELS) as ProgramStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {PROGRAM_STATUS_LABELS[status]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Progres (%)">
                <TextInput
                  type="number"
                  min={0}
                  max={100}
                  value={programForm.progress}
                  onChange={(event) => setProgramForm({ ...programForm, progress: event.target.value })}
                />
              </Field>
              <Field label="Anggaran rencana (Rp)">
                <TextInput
                  type="number"
                  min={0}
                  value={programForm.budget_planned}
                  onChange={(event) => setProgramForm({ ...programForm, budget_planned: event.target.value })}
                />
              </Field>
              <Field label="Anggaran terpakai (Rp)">
                <TextInput
                  type="number"
                  min={0}
                  value={programForm.budget_realized}
                  onChange={(event) => setProgramForm({ ...programForm, budget_realized: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Target / indikator">
              <TextInput value={programForm.target} onChange={(event) => setProgramForm({ ...programForm, target: event.target.value })} />
            </Field>
            <Field label="Deskripsi">
              <textarea
                value={programForm.description}
                onChange={(event) => setProgramForm({ ...programForm, description: event.target.value })}
                rows={2}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Catatan">
              <TextInput value={programForm.note} onChange={(event) => setProgramForm({ ...programForm, note: event.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setProgramForm(null)}>
                Batal
              </Button>
              <Button loading={busy} disabled={!canWrite} onClick={() => void saveProgram()}>
                Simpan program
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Form laporan realisasi ---------- */}
      <Modal
        open={reportForm !== null}
        title={`Laporan realisasi${programOfReport ? ` · ${programOfReport.name}` : ''}`}
        onClose={() => setReportForm(null)}
      >
        {reportForm && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Tanggal">
                <TextInput
                  type="date"
                  value={reportForm.report_date}
                  onChange={(event) => setReportForm({ ...reportForm, report_date: event.target.value })}
                />
              </Field>
              <Field label="Progres (%)">
                <TextInput
                  type="number"
                  min={0}
                  max={100}
                  value={reportForm.progress}
                  onChange={(event) => setReportForm({ ...reportForm, progress: event.target.value })}
                />
              </Field>
              <Field label="Anggaran terpakai (Rp)">
                <TextInput
                  type="number"
                  min={0}
                  value={reportForm.realized_amount}
                  onChange={(event) => setReportForm({ ...reportForm, realized_amount: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Uraian laporan">
              <textarea
                value={reportForm.note}
                onChange={(event) => setReportForm({ ...reportForm, note: event.target.value })}
                rows={3}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReportForm(null)}>
                Batal
              </Button>
              <Button loading={busy} disabled={!canWrite} onClick={() => void saveReport()}>
                Simpan laporan
              </Button>
            </div>
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-1.5 text-xs font-semibold text-slate-700">Riwayat laporan</p>
              {reportsOf(reportForm.programId).length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada laporan.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {reportsOf(reportForm.programId).map((report) => (
                    <li key={report.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
                      <span className="min-w-0">
                        <span className="font-semibold text-slate-700">
                          {formatDisplayDate(report.report_date)}
                          {report.progress != null ? ` · ${report.progress}%` : ''}
                        </span>
                        {report.realized_amount > 0 && (
                          <span className="block text-slate-500">Anggaran: {formatRupiah(report.realized_amount)}</span>
                        )}
                        {report.note && <span className="block text-slate-500">{report.note}</span>}
                      </span>
                      <button
                        type="button"
                        onClick={() => void deleteReport(report.id)}
                        disabled={!canWrite}
                        className="shrink-0 font-semibold text-rose-700 hover:underline disabled:opacity-40"
                      >
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Arsip dokumen program ---------- */}
      <Modal
        open={docsProgram !== null}
        title={`Dokumen · ${docsProgram?.name ?? ''}`.trim()}
        onClose={() => setDocsProgram(null)}
      >
        {docsProgram && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              SK, berita acara, surat izin/rekomendasi, proposal, laporan, dan dokumen pendukung lainnya. Berkas
              disimpan privat dan hanya bisa dibuka pengelola yang berhak.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Jenis dokumen">
                <SelectInput value={docKind} onChange={(event) => setDocKind(event.target.value as DocumentKind)}>
                  {(Object.keys(DOCUMENT_KIND_LABELS) as DocumentKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {DOCUMENT_KIND_LABELS[kind]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Nomor dokumen">
                <TextInput value={docNumber} onChange={(event) => setDocNumber(event.target.value)} placeholder="421.3/…" />
              </Field>
              <Field label="Judul dokumen">
                <TextInput value={docTitle} onChange={(event) => setDocTitle(event.target.value)} />
              </Field>
              <Field label="Tanggal dokumen">
                <TextInput type="date" value={docIssued} onChange={(event) => setDocIssued(event.target.value)} />
              </Field>
            </div>
            <Field label="Keterangan">
              <TextInput value={docNote} onChange={(event) => setDocNote(event.target.value)} />
            </Field>
            <Field label="Berkas (PDF/gambar/dokumen, opsional)" hint="Maksimal 10 MB. Berkas privat; dibuka lewat tautan sementara.">
              <input
                type="file"
                accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx"
                disabled={!canWrite}
                onChange={(event) => setDocFile(event.target.files?.[0] ?? null)}
                className="w-full text-xs text-slate-600 file:mr-2 file:min-h-9 file:rounded-lg file:border-0 file:bg-brand-700 file:px-3 file:text-sm file:font-semibold file:text-white"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDocsProgram(null)}>
                Tutup
              </Button>
              <Button loading={docBusy} disabled={!canWrite} onClick={() => void saveDocument()}>
                Simpan dokumen
              </Button>
            </div>
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-1.5 text-xs font-semibold text-slate-700">
                Arsip tersimpan ({documentsOf(docsProgram.id).length})
              </p>
              {documentsOf(docsProgram.id).length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada dokumen untuk program ini.</p>
              ) : (
                <>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {countDocumentsByKind(documentsOf(docsProgram.id)).map((item) => (
                      <Badge key={item.kind} tone="neutral">
                        {DOCUMENT_KIND_LABELS[item.kind]}: {item.count}
                      </Badge>
                    ))}
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {documentsOf(docsProgram.id).map((doc) => (
                      <li key={doc.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
                        <span className="min-w-0">
                          <span className="font-semibold text-slate-700">{doc.title}</span>
                          <span className="block text-slate-500">
                            {DOCUMENT_KIND_LABELS[doc.kind]}
                            {doc.number ? ` · ${doc.number}` : ''}
                            {doc.issued_on ? ` · ${formatDisplayDate(doc.issued_on)}` : ''}
                          </span>
                          {doc.file_name && <span className="block truncate text-slate-400">{doc.file_name}</span>}
                          {doc.note && <span className="block text-slate-500">{doc.note}</span>}
                        </span>
                        <span className="flex shrink-0 gap-2">
                          {doc.file_path && (
                            <button type="button" onClick={() => void openDocument(doc)} className="font-semibold text-brand-700 hover:underline">
                              Buka
                            </button>
                          )}
                          <button type="button" onClick={() => void deleteDocument(doc)} disabled={!canWrite} className="font-semibold text-rose-700 hover:underline disabled:opacity-40">
                            Hapus
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
