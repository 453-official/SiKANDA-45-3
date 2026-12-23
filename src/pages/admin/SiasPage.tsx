import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CalendarDays, FileText, History, LibraryBig, Megaphone, Package, Users } from 'lucide-react';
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
  StatCard,
  TextInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAuth } from '../../hooks/useAuth';
import { getClasses, getStudents } from '../../lib/api';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import {
  AGENDA_KIND_LABELS,
  ASSET_CONDITION_LABELS,
  EMPLOYMENT_LABELS,
  MUTATION_LABELS,
  TARGET_LABELS,
  upcomingAgenda,
  mutationStudentActive,
  nextLetterNumber,
  type EmploymentStatus,
  type LetterDirection,
  type AgendaKind,
  type AnnouncementTarget,
  type AssetCondition,
  type MutationKind,
  type SiasAgenda,
  type SiasAnnouncement,
  type SiasAsset,
  type SiasLetter,
  type SiasStaff,
  type StudentMutation
} from '../../lib/sias';

type Tab = 'ringkasan' | 'induk' | 'pegawai' | 'surat' | 'inventaris' | 'agenda' | 'pengumuman';

const TABS: Array<{ id: Tab; label: string; icon: typeof Building2 }> = [
  { id: 'ringkasan', label: 'Ringkasan', icon: Building2 },
  { id: 'induk', label: 'Buku Induk', icon: LibraryBig },
  { id: 'pegawai', label: 'Kepegawaian', icon: Users },
  { id: 'surat', label: 'Surat', icon: FileText },
  { id: 'inventaris', label: 'Inventaris', icon: Package },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays },
  { id: 'pengumuman', label: 'Pengumuman', icon: Megaphone }
];

const MUTATION_KINDS: MutationKind[] = ['masuk', 'pindah_masuk', 'pindah_keluar', 'lulus', 'keluar'];

interface MutationForm {
  studentId: string;
  kind: MutationKind;
  effective_date: string;
  note: string;
}

interface StaffForm {
  id: string | null;
  full_name: string;
  nip: string;
  jabatan: string;
  employment_status: EmploymentStatus;
  joined_on: string;
  note: string;
}

interface AssetForm {
  id: string | null;
  name: string;
  category: string;
  code: string;
  quantity: string;
  condition: AssetCondition;
  location: string;
  acquired_on: string;
  note: string;
}

interface AgendaForm {
  id: string | null;
  title: string;
  kind: AgendaKind;
  starts_on: string;
  ends_on: string;
  location: string;
  note: string;
}

interface AnnouncementForm {
  id: string | null;
  title: string;
  body: string;
  target: AnnouncementTarget;
  published_on: string;
  is_active: boolean;
}

interface LetterForm {
  direction: LetterDirection;
  number: string;
  subject: string;
  sender: string;
  recipient: string;
  letter_date: string;
  summary: string;
}

export function SiasPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('ringkasan');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, loading, error, reload } = useAsyncData(async () => {
    const client = requireSupabase();
    const [students, classes, mutations, letters, staff, assets, agenda, announcements] = await Promise.all([
      getStudents(),
      getClasses(),
      client.from('student_mutations').select('*').order('effective_date', { ascending: false }),
      client.from('sias_letters').select('*').order('letter_date', { ascending: false }),
      client.from('sias_staff').select('*').order('full_name'),
      client.from('sias_assets').select('*').order('name'),
      client.from('sias_agenda').select('*').order('starts_on', { ascending: false }),
      client.from('sias_announcements').select('*').order('published_on', { ascending: false })
    ]);
    if (mutations.error) throw new Error(mutations.error.message);
    if (letters.error) throw new Error(letters.error.message);
    if (staff.error) throw new Error(staff.error.message);
    if (assets.error) throw new Error(assets.error.message);
    if (agenda.error) throw new Error(agenda.error.message);
    if (announcements.error) throw new Error(announcements.error.message);
    return {
      students,
      classes,
      mutations: (mutations.data ?? []) as StudentMutation[],
      letters: (letters.data ?? []) as SiasLetter[],
      staff: (staff.data ?? []) as SiasStaff[],
      assets: (assets.data ?? []) as SiasAsset[],
      agenda: (agenda.data ?? []) as SiasAgenda[],
      announcements: (announcements.data ?? []) as SiasAnnouncement[]
    };
  }, []);

  // ---------- Buku Induk ----------
  const [indukSearch, setIndukSearch] = useState('');
  const [indukClass, setIndukClass] = useState('all');
  const [indukStatus, setIndukStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [mutationForm, setMutationForm] = useState<MutationForm | null>(null);

  const filteredStudents = useMemo(() => {
    const term = indukSearch.trim().toLowerCase();
    return (data?.students ?? []).filter((student) => {
      const matchTerm =
        !term ||
        student.full_name.toLowerCase().includes(term) ||
        (student.nis ?? '').includes(term) ||
        (student.nisn ?? '').includes(term);
      const matchClass = indukClass === 'all' || student.class_id === indukClass;
      const matchStatus =
        indukStatus === 'all' || (indukStatus === 'active' ? student.is_active : !student.is_active);
      return matchTerm && matchClass && matchStatus;
    });
  }, [data, indukSearch, indukClass, indukStatus]);

  const className = (id: string | null) => data?.classes.find((c) => c.id === id)?.name ?? '-';

  const saveMutation = async () => {
    if (!mutationForm || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const client = requireSupabase();
      const { error: insertError } = await client.from('student_mutations').insert({
        student_id: mutationForm.studentId,
        kind: mutationForm.kind,
        effective_date: mutationForm.effective_date,
        note: mutationForm.note.trim(),
        created_by: user?.id ?? null
      });
      if (insertError) throw new Error(insertError.message);
      const { error: updateError } = await client
        .from('students')
        .update({ is_active: mutationStudentActive(mutationForm.kind) })
        .eq('id', mutationForm.studentId);
      if (updateError) throw new Error(updateError.message);
      setMutationForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  // ---------- Kepegawaian ----------
  const [staffForm, setStaffForm] = useState<StaffForm | null>(null);
  const emptyStaff: StaffForm = {
    id: null,
    full_name: '',
    nip: '',
    jabatan: 'Guru',
    employment_status: 'aktif',
    joined_on: '',
    note: ''
  };

  const saveStaff = async () => {
    if (!staffForm || busy) return;
    if (!staffForm.full_name.trim()) {
      setActionError('Nama staf wajib diisi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const client = requireSupabase();
      const payload = {
        full_name: staffForm.full_name.trim(),
        nip: staffForm.nip.trim(),
        jabatan: staffForm.jabatan.trim() || 'Guru',
        employment_status: staffForm.employment_status,
        joined_on: staffForm.joined_on || null,
        note: staffForm.note.trim()
      };
      const result = staffForm.id
        ? await client.from('sias_staff').update(payload).eq('id', staffForm.id)
        : await client.from('sias_staff').insert(payload);
      if (result.error) throw new Error(result.error.message);
      setStaffForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteStaff = async (id: string) => {
    if (!window.confirm('Hapus data staf ini?')) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('sias_staff').delete().eq('id', id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  // ---------- Surat ----------
  const [letterFilter, setLetterFilter] = useState<'all' | LetterDirection>('all');
  const [letterForm, setLetterForm] = useState<LetterForm | null>(null);
  const [assetForm, setAssetForm] = useState<AssetForm | null>(null);
  const [agendaForm, setAgendaForm] = useState<AgendaForm | null>(null);
  const [announcementForm, setAnnouncementForm] = useState<AnnouncementForm | null>(null);

  const openLetterForm = (direction: LetterDirection) => {
    const numbers = (data?.letters ?? [])
      .filter((letter) => letter.direction === direction)
      .map((letter) => letter.number);
    const today = todayInJakarta();
    setLetterForm({
      direction,
      number: nextLetterNumber(numbers, direction, today),
      subject: '',
      sender: '',
      recipient: '',
      letter_date: today,
      summary: ''
    });
  };

  const filteredLetters = (data?.letters ?? []).filter(
    (letter) => letterFilter === 'all' || letter.direction === letterFilter
  );

  const saveLetter = async () => {
    if (!letterForm || busy) return;
    if (!letterForm.subject.trim()) {
      setActionError('Perihal surat wajib diisi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const { error: insertError } = await requireSupabase().from('sias_letters').insert({
        direction: letterForm.direction,
        number: letterForm.number.trim(),
        subject: letterForm.subject.trim(),
        sender: letterForm.sender.trim(),
        recipient: letterForm.recipient.trim(),
        letter_date: letterForm.letter_date,
        summary: letterForm.summary.trim(),
        created_by: user?.id ?? null
      });
      if (insertError) throw new Error(insertError.message);
      setLetterForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteLetter = async (id: string) => {
    if (!window.confirm('Hapus surat ini dari arsip?')) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('sias_letters').delete().eq('id', id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  // ---------- Inventaris / Agenda / Pengumuman ----------
  const saveAsset = async () => {
    if (!assetForm || busy) return;
    if (!assetForm.name.trim()) {
      setActionError('Nama aset wajib diisi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const client = requireSupabase();
      const payload = {
        name: assetForm.name.trim(),
        category: assetForm.category.trim() || 'lainnya',
        code: assetForm.code.trim(),
        quantity: Math.max(0, Math.round(Number(assetForm.quantity) || 0)),
        condition: assetForm.condition,
        location: assetForm.location.trim(),
        acquired_on: assetForm.acquired_on || null,
        note: assetForm.note.trim()
      };
      const result = assetForm.id
        ? await client.from('sias_assets').update(payload).eq('id', assetForm.id)
        : await client.from('sias_assets').insert(payload);
      if (result.error) throw new Error(result.error.message);
      setAssetForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteAsset = async (id: string) => {
    if (!window.confirm('Hapus aset ini?')) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('sias_assets').delete().eq('id', id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  const saveAgenda = async () => {
    if (!agendaForm || busy) return;
    if (!agendaForm.title.trim() || !agendaForm.starts_on) {
      setActionError('Judul dan tanggal mulai agenda wajib diisi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const client = requireSupabase();
      const payload = {
        title: agendaForm.title.trim(),
        kind: agendaForm.kind,
        starts_on: agendaForm.starts_on,
        ends_on: agendaForm.ends_on || null,
        location: agendaForm.location.trim(),
        note: agendaForm.note.trim()
      };
      const result = agendaForm.id
        ? await client.from('sias_agenda').update(payload).eq('id', agendaForm.id)
        : await client.from('sias_agenda').insert(payload);
      if (result.error) throw new Error(result.error.message);
      setAgendaForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteAgenda = async (id: string) => {
    if (!window.confirm('Hapus agenda ini?')) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('sias_agenda').delete().eq('id', id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  const saveAnnouncement = async () => {
    if (!announcementForm || busy) return;
    if (!announcementForm.title.trim()) {
      setActionError('Judul pengumuman wajib diisi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const client = requireSupabase();
      const payload = {
        title: announcementForm.title.trim(),
        body: announcementForm.body.trim(),
        target: announcementForm.target,
        published_on: announcementForm.published_on,
        is_active: announcementForm.is_active
      };
      const result = announcementForm.id
        ? await client.from('sias_announcements').update(payload).eq('id', announcementForm.id)
        : await client.from('sias_announcements').insert(payload);
      if (result.error) throw new Error(result.error.message);
      setAnnouncementForm(null);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteAnnouncement = async (id: string) => {
    if (!window.confirm('Hapus pengumuman ini?')) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('sias_announcements').delete().eq('id', id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  // ---------- Ringkasan ----------
  const year = todayInJakarta().slice(0, 4);
  const activeStudents = (data?.students ?? []).filter((s) => s.is_active).length;
  const inactiveStudents = (data?.students ?? []).length - activeStudents;
  const mutationsThisYear = (data?.mutations ?? []).filter((m) => m.effective_date.startsWith(year)).length;
  const lettersThisMonth = (data?.letters ?? []).filter((l) => l.letter_date.startsWith(todayInJakarta().slice(0, 7))).length;
  const staffActive = (data?.staff ?? []).filter((s) => s.employment_status === 'aktif').length;

  const tabButton = (id: Tab, label: string, Icon: typeof Building2) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
        tab === id
          ? 'bg-brand-600 text-white shadow-sm'
          : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden /> {label}
    </button>
  );

  return (
    <>
      <PageHeader
        title="SIAS"
        subtitle="Sistem Informasi Administrasi Sekolah: buku induk, kepegawaian, dan surat-menyurat."
      />
      <div className="mb-4">
        <Button onClick={() => navigate('/admin/sias/dokumen')}>
          <FileText className="h-4 w-4" aria-hidden /> Dokumen &amp; Template Administrasi
        </Button>
      </div>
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
        <>
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Modul SIAS">
            {TABS.map((item) => tabButton(item.id, item.label, item.icon))}
          </div>

          {tab === 'ringkasan' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard label="Siswa aktif" value={activeStudents} hint={`${inactiveStudents} nonaktif/alumni`} />
                <StatCard label="Mutasi tahun ini" value={mutationsThisYear} hint={year} />
                <StatCard label="Surat bulan ini" value={lettersThisMonth} />
                <StatCard label="Staf aktif" value={staffActive} hint={`${data.staff.length} tercatat`} />
                <StatCard
                  label="Inventaris"
                  value={data.assets.reduce((total, asset) => total + asset.quantity, 0)}
                  hint={`${data.assets.length} jenis aset`}
                />
                <StatCard label="Agenda mendatang" value={upcomingAgenda(data.agenda, todayInJakarta()).length} />
                <StatCard
                  label="Pengumuman aktif"
                  value={data.announcements.filter((item) => item.is_active).length}
                  hint={`${data.announcements.length} total`}
                />
              </div>
              <Card>
                <h2 className="font-semibold text-slate-900">Arsip terbaru</h2>
                {data.letters.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Belum ada surat diarsipkan.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 text-sm">
                    {data.letters.slice(0, 5).map((letter) => (
                      <li key={letter.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span className="min-w-0">
                          <Badge tone={letter.direction === 'masuk' ? 'info' : 'success'}>
                            {letter.direction === 'masuk' ? 'Masuk' : 'Keluar'}
                          </Badge>{' '}
                          <span className="font-medium text-slate-800">{letter.subject}</span>
                          <span className="block text-xs text-slate-500">{letter.number}</span>
                        </span>
                        <span className="text-xs text-slate-400">{formatDisplayDate(letter.letter_date)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          )}

          {tab === 'induk' && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">Buku Induk Siswa</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Catat mutasi masuk/keluar/lulus; status aktif siswa ikut diperbarui otomatis.
                  </p>
                </div>
                <Button onClick={() => navigate('/admin/sias/buku-induk')}>Buku Induk lengkap</Button>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <TextInput
                  value={indukSearch}
                  onChange={(event) => setIndukSearch(event.target.value)}
                  placeholder="Cari nama, NIS, atau NISN…"
                  aria-label="Cari siswa"
                />
                <SelectInput value={indukClass} onChange={(event) => setIndukClass(event.target.value)} aria-label="Filter kelas">
                  <option value="all">Semua kelas</option>
                  {data.classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </SelectInput>
                <SelectInput
                  value={indukStatus}
                  onChange={(event) => setIndukStatus(event.target.value as typeof indukStatus)}
                  aria-label="Filter status"
                >
                  <option value="all">Semua status</option>
                  <option value="active">Aktif</option>
                  <option value="inactive">Nonaktif / alumni</option>
                </SelectInput>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Nama</th>
                      <th className="py-2">NISN / NIS</th>
                      <th className="py-2">Kelas</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((student) => (
                      <tr key={student.id}>
                        <td className="py-2 font-medium">{student.full_name}</td>
                        <td className="py-2 text-slate-500">
                          {student.nisn ?? '-'} / {student.nis ?? '-'}
                        </td>
                        <td className="py-2">{className(student.class_id)}</td>
                        <td className="py-2">
                          <Badge tone={student.is_active ? 'success' : 'neutral'}>
                            {student.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="py-2 text-right">
                          <Button
                            variant="secondary"
                            onClick={() =>
                              setMutationForm({
                                studentId: student.id,
                                kind: 'pindah_keluar',
                                effective_date: todayInJakarta(),
                                note: ''
                              })
                            }
                          >
                            Mutasi
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredStudents.length === 0 && (
                <p className="mt-3 text-sm text-slate-500">Tidak ada siswa yang cocok dengan filter.</p>
              )}
            </Card>
          )}

          {tab === 'pegawai' && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">Kepegawaian / PTK</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Guru dan tenaga kependidikan, termasuk yang belum punya akun portal.
                  </p>
                </div>
                <Button onClick={() => setStaffForm({ ...emptyStaff })}>Tambah staf</Button>
              </div>
              {data.staff.length === 0 ? (
                <EmptyState title="Belum ada data staf" description="Gunakan tombol Tambah staf untuk mencatat." />
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2">Nama</th>
                        <th className="py-2">NIP</th>
                        <th className="py-2">Jabatan</th>
                        <th className="py-2">Status</th>
                        <th className="py-2">TMT</th>
                        <th className="py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.staff.map((staff) => (
                        <tr key={staff.id}>
                          <td className="py-2 font-medium">{staff.full_name}</td>
                          <td className="py-2 text-slate-500">{staff.nip || '-'}</td>
                          <td className="py-2">{staff.jabatan}</td>
                          <td className="py-2">
                            <Badge tone={staff.employment_status === 'aktif' ? 'success' : 'neutral'}>
                              {EMPLOYMENT_LABELS[staff.employment_status]}
                            </Badge>
                          </td>
                          <td className="py-2 text-slate-500">{staff.joined_on ? formatDisplayDate(staff.joined_on) : '-'}</td>
                          <td className="py-2 text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  setStaffForm({
                                    id: staff.id,
                                    full_name: staff.full_name,
                                    nip: staff.nip,
                                    jabatan: staff.jabatan,
                                    employment_status: staff.employment_status,
                                    joined_on: staff.joined_on ?? '',
                                    note: staff.note
                                  })
                                }
                              >
                                Ubah
                              </Button>
                              <Button variant="ghost" className="text-rose-700" onClick={() => void deleteStaff(staff.id)}>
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
          )}

          {tab === 'surat' && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">Surat-menyurat</h2>
                  <p className="mt-1 text-sm text-slate-500">Arsip surat masuk dan keluar dengan nomor otomatis.</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="secondary" onClick={() => openLetterForm('masuk')}>
                    + Surat masuk
                  </Button>
                  <Button variant="secondary" onClick={() => openLetterForm('keluar')}>
                    + Surat keluar
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter arah surat">
                {(
                  [
                    ['all', 'Semua'],
                    ['masuk', 'Masuk'],
                    ['keluar', 'Keluar']
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={letterFilter === id}
                    onClick={() => setLetterFilter(id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${
                      letterFilter === id
                        ? 'bg-brand-600 text-white ring-brand-600'
                        : 'bg-white text-slate-600 ring-slate-200 hover:text-brand-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {filteredLetters.length === 0 ? (
                <EmptyState title="Belum ada surat" description="Catat surat masuk atau keluar untuk mulai mengarsipkan." />
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {filteredLetters.map((letter) => (
                    <li key={letter.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={letter.direction === 'masuk' ? 'info' : 'success'}>
                            {letter.direction === 'masuk' ? 'Masuk' : 'Keluar'}
                          </Badge>
                          <span className="font-medium text-slate-800">{letter.subject}</span>
                          <span className="text-xs text-slate-500">{letter.number || 'tanpa nomor'}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {letter.direction === 'masuk' ? `Dari ${letter.sender || '-'}` : `Kepada ${letter.recipient || '-'}`} ·{' '}
                          {formatDisplayDate(letter.letter_date)}
                        </p>
                        {letter.summary && <p className="mt-1 text-xs text-slate-500">{letter.summary}</p>}
                      </div>
                      <Button variant="ghost" className="text-rose-700" onClick={() => void deleteLetter(letter.id)}>
                        Hapus
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {tab === 'inventaris' && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">Inventaris Sarana &amp; Prasarana</h2>
                  <p className="mt-1 text-sm text-slate-500">Aset sekolah beserta jumlah, kondisi, dan lokasinya.</p>
                </div>
                <Button
                  onClick={() =>
                    setAssetForm({
                      id: null,
                      name: '',
                      category: 'elektronik',
                      code: '',
                      quantity: '1',
                      condition: 'baik',
                      location: '',
                      acquired_on: '',
                      note: ''
                    })
                  }
                >
                  Tambah aset
                </Button>
              </div>
              {data.assets.length === 0 ? (
                <EmptyState title="Belum ada aset" description="Gunakan tombol Tambah aset untuk mencatat sarpras." />
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2">Nama</th>
                        <th className="py-2">Kategori</th>
                        <th className="py-2 text-center">Jumlah</th>
                        <th className="py-2">Kondisi</th>
                        <th className="py-2">Lokasi</th>
                        <th className="py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.assets.map((asset) => (
                        <tr key={asset.id}>
                          <td className="py-2 font-medium">
                            {asset.name}
                            {asset.code && <span className="block text-xs text-slate-400">{asset.code}</span>}
                          </td>
                          <td className="py-2 text-slate-500">{asset.category}</td>
                          <td className="py-2 text-center tabular-nums">{asset.quantity}</td>
                          <td className="py-2">
                            <Badge
                              tone={
                                asset.condition === 'baik'
                                  ? 'success'
                                  : asset.condition === 'rusak_ringan'
                                    ? 'warning'
                                    : 'danger'
                              }
                            >
                              {ASSET_CONDITION_LABELS[asset.condition]}
                            </Badge>
                          </td>
                          <td className="py-2 text-slate-500">{asset.location || '-'}</td>
                          <td className="py-2 text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  setAssetForm({
                                    id: asset.id,
                                    name: asset.name,
                                    category: asset.category,
                                    code: asset.code,
                                    quantity: String(asset.quantity),
                                    condition: asset.condition,
                                    location: asset.location,
                                    acquired_on: asset.acquired_on ?? '',
                                    note: asset.note
                                  })
                                }
                              >
                                Ubah
                              </Button>
                              <Button variant="ghost" className="text-rose-700" onClick={() => void deleteAsset(asset.id)}>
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
          )}

          {tab === 'agenda' && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">Agenda &amp; Kalender Akademik</h2>
                  <p className="mt-1 text-sm text-slate-500">Rapat, ujian, libur, dan kegiatan sekolah.</p>
                </div>
                <Button
                  onClick={() =>
                    setAgendaForm({
                      id: null,
                      title: '',
                      kind: 'umum',
                      starts_on: todayInJakarta(),
                      ends_on: '',
                      location: '',
                      note: ''
                    })
                  }
                >
                  Tambah agenda
                </Button>
              </div>
              {data.agenda.length === 0 ? (
                <EmptyState title="Belum ada agenda" description="Tambahkan agenda agar terlihat oleh seluruh pengelola." />
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {data.agenda.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="info">{AGENDA_KIND_LABELS[item.kind]}</Badge>
                          <span className="font-medium text-slate-800">{item.title}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatDisplayDate(item.starts_on)}
                          {item.ends_on ? ` – ${formatDisplayDate(item.ends_on)}` : ''}
                          {item.location ? ` · ${item.location}` : ''}
                        </p>
                        {item.note && <p className="mt-1 text-xs text-slate-500">{item.note}</p>}
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setAgendaForm({
                              id: item.id,
                              title: item.title,
                              kind: item.kind,
                              starts_on: item.starts_on,
                              ends_on: item.ends_on ?? '',
                              location: item.location,
                              note: item.note
                            })
                          }
                        >
                          Ubah
                        </Button>
                        <Button variant="ghost" className="text-rose-700" onClick={() => void deleteAgenda(item.id)}>
                          Hapus
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {tab === 'pengumuman' && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">Pengumuman Internal</h2>
                  <p className="mt-1 text-sm text-slate-500">Informasi singkat untuk guru atau siswa di portal.</p>
                </div>
                <Button
                  onClick={() =>
                    setAnnouncementForm({
                      id: null,
                      title: '',
                      body: '',
                      target: 'semua',
                      published_on: todayInJakarta(),
                      is_active: true
                    })
                  }
                >
                  Tambah pengumuman
                </Button>
              </div>
              {data.announcements.length === 0 ? (
                <EmptyState title="Belum ada pengumuman" description="Tambahkan pengumuman pertama." />
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {data.announcements.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={item.is_active ? 'success' : 'neutral'}>
                            {item.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                          <Badge tone="info">{TARGET_LABELS[item.target]}</Badge>
                          <span className="font-medium text-slate-800">{item.title}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{formatDisplayDate(item.published_on)}</p>
                        {item.body && <p className="mt-1 text-xs text-slate-500">{item.body}</p>}
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setAnnouncementForm({
                              id: item.id,
                              title: item.title,
                              body: item.body,
                              target: item.target,
                              published_on: item.published_on,
                              is_active: item.is_active
                            })
                          }
                        >
                          Ubah
                        </Button>
                        <Button variant="ghost" className="text-rose-700" onClick={() => void deleteAnnouncement(item.id)}>
                          Hapus
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </>
      )}

      {/* ---------- Inventaris modal ---------- */}
      <Modal open={assetForm !== null} title={assetForm?.id ? 'Ubah aset' : 'Tambah aset'} onClose={() => setAssetForm(null)}>
        {assetForm && (
          <div className="space-y-3">
            <Field label="Nama aset">
              <TextInput value={assetForm.name} onChange={(event) => setAssetForm({ ...assetForm, name: event.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Kategori">
                <TextInput
                  value={assetForm.category}
                  onChange={(event) => setAssetForm({ ...assetForm, category: event.target.value })}
                  placeholder="elektronik / mebel / buku"
                />
              </Field>
              <Field label="Kode / nomor aset">
                <TextInput value={assetForm.code} onChange={(event) => setAssetForm({ ...assetForm, code: event.target.value })} />
              </Field>
              <Field label="Jumlah">
                <TextInput
                  type="number"
                  min={0}
                  value={assetForm.quantity}
                  onChange={(event) => setAssetForm({ ...assetForm, quantity: event.target.value })}
                />
              </Field>
              <Field label="Kondisi">
                <SelectInput
                  value={assetForm.condition}
                  onChange={(event) => setAssetForm({ ...assetForm, condition: event.target.value as AssetCondition })}
                >
                  {(Object.keys(ASSET_CONDITION_LABELS) as AssetCondition[]).map((condition) => (
                    <option key={condition} value={condition}>
                      {ASSET_CONDITION_LABELS[condition]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Lokasi">
                <TextInput value={assetForm.location} onChange={(event) => setAssetForm({ ...assetForm, location: event.target.value })} />
              </Field>
              <Field label="Tanggal perolehan">
                <TextInput
                  type="date"
                  value={assetForm.acquired_on}
                  onChange={(event) => setAssetForm({ ...assetForm, acquired_on: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Catatan">
              <TextInput value={assetForm.note} onChange={(event) => setAssetForm({ ...assetForm, note: event.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAssetForm(null)}>
                Batal
              </Button>
              <Button loading={busy} onClick={() => void saveAsset()}>
                Simpan aset
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Agenda modal ---------- */}
      <Modal open={agendaForm !== null} title={agendaForm?.id ? 'Ubah agenda' : 'Tambah agenda'} onClose={() => setAgendaForm(null)}>
        {agendaForm && (
          <div className="space-y-3">
            <Field label="Judul agenda">
              <TextInput value={agendaForm.title} onChange={(event) => setAgendaForm({ ...agendaForm, title: event.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Jenis">
                <SelectInput
                  value={agendaForm.kind}
                  onChange={(event) => setAgendaForm({ ...agendaForm, kind: event.target.value as AgendaKind })}
                >
                  {(Object.keys(AGENDA_KIND_LABELS) as AgendaKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {AGENDA_KIND_LABELS[kind]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Lokasi">
                <TextInput value={agendaForm.location} onChange={(event) => setAgendaForm({ ...agendaForm, location: event.target.value })} />
              </Field>
              <Field label="Mulai">
                <TextInput
                  type="date"
                  value={agendaForm.starts_on}
                  onChange={(event) => setAgendaForm({ ...agendaForm, starts_on: event.target.value })}
                />
              </Field>
              <Field label="Selesai (opsional)">
                <TextInput
                  type="date"
                  value={agendaForm.ends_on}
                  onChange={(event) => setAgendaForm({ ...agendaForm, ends_on: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Catatan">
              <TextInput value={agendaForm.note} onChange={(event) => setAgendaForm({ ...agendaForm, note: event.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAgendaForm(null)}>
                Batal
              </Button>
              <Button loading={busy} onClick={() => void saveAgenda()}>
                Simpan agenda
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Pengumuman modal ---------- */}
      <Modal
        open={announcementForm !== null}
        title={announcementForm?.id ? 'Ubah pengumuman' : 'Tambah pengumuman'}
        onClose={() => setAnnouncementForm(null)}
      >
        {announcementForm && (
          <div className="space-y-3">
            <Field label="Judul">
              <TextInput
                value={announcementForm.title}
                onChange={(event) => setAnnouncementForm({ ...announcementForm, title: event.target.value })}
              />
            </Field>
            <Field label="Isi pengumuman">
              <textarea
                value={announcementForm.body}
                onChange={(event) => setAnnouncementForm({ ...announcementForm, body: event.target.value })}
                rows={4}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Sasaran">
                <SelectInput
                  value={announcementForm.target}
                  onChange={(event) =>
                    setAnnouncementForm({ ...announcementForm, target: event.target.value as AnnouncementTarget })
                  }
                >
                  {(Object.keys(TARGET_LABELS) as AnnouncementTarget[]).map((target) => (
                    <option key={target} value={target}>
                      {TARGET_LABELS[target]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Tanggal terbit">
                <TextInput
                  type="date"
                  value={announcementForm.published_on}
                  onChange={(event) => setAnnouncementForm({ ...announcementForm, published_on: event.target.value })}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={announcementForm.is_active}
                onChange={(event) => setAnnouncementForm({ ...announcementForm, is_active: event.target.checked })}
                className="h-4 w-4 accent-brand-700"
              />
              Tampilkan (aktif)
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAnnouncementForm(null)}>
                Batal
              </Button>
              <Button loading={busy} onClick={() => void saveAnnouncement()}>
                Simpan pengumuman
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Mutasi modal ---------- */}
      <Modal open={mutationForm !== null} title="Catat mutasi siswa" onClose={() => setMutationForm(null)}>
        {mutationForm && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              {data?.students.find((s) => s.id === mutationForm.studentId)?.full_name ?? '-'} ·{' '}
              {className(data?.students.find((s) => s.id === mutationForm.studentId)?.class_id ?? null)}
            </p>
            <Field label="Jenis mutasi">
              <SelectInput
                value={mutationForm.kind}
                onChange={(event) =>
                  setMutationForm({ ...mutationForm, kind: event.target.value as MutationKind })
                }
              >
                {MUTATION_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {MUTATION_LABELS[kind]}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Tanggal berlaku">
              <TextInput
                type="date"
                value={mutationForm.effective_date}
                onChange={(event) => setMutationForm({ ...mutationForm, effective_date: event.target.value })}
              />
            </Field>
            <Field label="Catatan (opsional)">
              <TextInput
                value={mutationForm.note}
                onChange={(event) => setMutationForm({ ...mutationForm, note: event.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMutationForm(null)}>
                Batal
              </Button>
              <Button loading={busy} onClick={() => void saveMutation()}>
                Simpan mutasi
              </Button>
            </div>
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <History className="h-3.5 w-3.5" aria-hidden /> Riwayat mutasi
              </p>
              {(data?.mutations ?? []).filter((m) => m.student_id === mutationForm.studentId).length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada mutasi tercatat.</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {(data?.mutations ?? [])
                    .filter((m) => m.student_id === mutationForm.studentId)
                    .map((m) => (
                      <li key={m.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
                        <span className="font-semibold text-slate-700">{MUTATION_LABELS[m.kind]}</span>
                        <span className="text-slate-500">{formatDisplayDate(m.effective_date)}</span>
                        {m.note && <span className="w-full text-slate-500">{m.note}</span>}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Staff modal ---------- */}
      <Modal
        open={staffForm !== null}
        title={staffForm?.id ? 'Ubah data staf' : 'Tambah staf'}
        onClose={() => setStaffForm(null)}
      >
        {staffForm && (
          <div className="space-y-3">
            <Field label="Nama lengkap">
              <TextInput
                value={staffForm.full_name}
                onChange={(event) => setStaffForm({ ...staffForm, full_name: event.target.value })}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="NIP (opsional)">
                <TextInput value={staffForm.nip} onChange={(event) => setStaffForm({ ...staffForm, nip: event.target.value })} />
              </Field>
              <Field label="Jabatan">
                <TextInput
                  value={staffForm.jabatan}
                  onChange={(event) => setStaffForm({ ...staffForm, jabatan: event.target.value })}
                  placeholder="Guru / Kepala Sekolah / Tenaga Kependidikan"
                />
              </Field>
              <Field label="Status kepegawaian">
                <SelectInput
                  value={staffForm.employment_status}
                  onChange={(event) =>
                    setStaffForm({ ...staffForm, employment_status: event.target.value as EmploymentStatus })
                  }
                >
                  {(Object.keys(EMPLOYMENT_LABELS) as EmploymentStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {EMPLOYMENT_LABELS[status]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Tanggal mulai (TMT)">
                <TextInput
                  type="date"
                  value={staffForm.joined_on}
                  onChange={(event) => setStaffForm({ ...staffForm, joined_on: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Catatan">
              <TextInput value={staffForm.note} onChange={(event) => setStaffForm({ ...staffForm, note: event.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setStaffForm(null)}>
                Batal
              </Button>
              <Button loading={busy} onClick={() => void saveStaff()}>
                Simpan
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Letter modal ---------- */}
      <Modal
        open={letterForm !== null}
        title={letterForm?.direction === 'masuk' ? 'Catat surat masuk' : 'Catat surat keluar'}
        onClose={() => setLetterForm(null)}
      >
        {letterForm && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nomor surat">
                <TextInput
                  value={letterForm.number}
                  onChange={(event) => setLetterForm({ ...letterForm, number: event.target.value })}
                />
              </Field>
              <Field label="Tanggal surat">
                <TextInput
                  type="date"
                  value={letterForm.letter_date}
                  onChange={(event) => setLetterForm({ ...letterForm, letter_date: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Perihal">
              <TextInput
                value={letterForm.subject}
                onChange={(event) => setLetterForm({ ...letterForm, subject: event.target.value })}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Pengirim">
                <TextInput
                  value={letterForm.sender}
                  onChange={(event) => setLetterForm({ ...letterForm, sender: event.target.value })}
                />
              </Field>
              <Field label="Penerima">
                <TextInput
                  value={letterForm.recipient}
                  onChange={(event) => setLetterForm({ ...letterForm, recipient: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Ringkasan isi (opsional)">
              <TextInput
                value={letterForm.summary}
                onChange={(event) => setLetterForm({ ...letterForm, summary: event.target.value })}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setLetterForm(null)}>
                Batal
              </Button>
              <Button loading={busy} onClick={() => void saveLetter()}>
                Simpan surat
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
