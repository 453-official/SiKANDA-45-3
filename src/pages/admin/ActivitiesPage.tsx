import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronDown, ClipboardList, IdCard, ListChecks, Plus, Printer, Search, Trash2, Users, Wallet } from 'lucide-react';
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
import { ActivityAttendanceSheet } from '../../components/ActivityAttendanceSheet';
import { ActivityBudgetPanel } from '../../components/ActivityBudgetPanel';
import { ActivityAdministrationPanel } from '../../components/ActivityAdministrationPanel';
import { ExamCardSheet } from '../../components/ExamCardSheet';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import {
  addActivityParticipant,
  createActivity,
  deleteActivity,
  deleteActivityParticipant,
  generateActivityParticipants,
  getActivities,
  getActivityParticipants,
  getAcademicYears,
  getClasses,
  getSchoolSettings,
  getStudents,
  getStudentGroups,
  syncActivityParticipantGroups,
  updateActivity,
  updateActivityParticipant
} from '../../lib/api';
import { groupActivityParticipants, groupDisplayLabel, resolveStudentGroup } from '../../lib/groups';
import { schoolLogoUrlWithFallback, studentPhotoUrl } from '../../lib/school';
import { errorMessage } from '../../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import type {
  Activity,
  ActivityKind,
  ActivityParticipant,
  Student
} from '../../lib/types';

type Tab = 'kegiatan' | 'peserta' | 'anggaran' | 'administrasi' | 'cetak';

const ACTIVITY_KIND_SUGGESTIONS = [
  'MPLS',
  'LDKS',
  'Pramuka',
  'Pondok Ramadhan',
  'Lomba',
  'Class Meeting',
  'Lainnya'
];

const TABS: Array<{ id: Tab; label: string; icon: typeof CalendarDays }> = [
  { id: 'kegiatan', label: 'Kegiatan', icon: CalendarDays },
  { id: 'peserta', label: 'Peserta', icon: Users },
  { id: 'anggaran', label: 'Anggaran', icon: Wallet },
  { id: 'administrasi', label: 'Administrasi', icon: ClipboardList },
  { id: 'cetak', label: 'Cetak', icon: Printer }
];

interface ActivityForm {
  id: string | null;
  name: string;
  code: string;
  kind: ActivityKind;
  academic_year_id: string;
  start_date: string;
  end_date: string;
  location: string;
  description: string;
}

export function ActivitiesPage() {
  const canWrite = useAdminModuleWrite('kegiatan');
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [activities, years, students, classes, settings, studentGroupData] = await Promise.all([
      getActivities(),
      getAcademicYears(),
      getStudents(),
      getClasses(),
      getSchoolSettings(),
      getStudentGroups().catch(() => ({ groups: [], members: [] }))
    ]);
    return {
      activities,
      years,
      students,
      classes,
      studentGroups: studentGroupData.groups,
      studentGroupMembers: studentGroupData.members,
      schoolName: settings?.school_name ?? '',
      foundationName: settings?.foundation_name ?? '',
      address: settings?.address ?? '',
      principalName: settings?.principal_name ?? '',
      logoUrl: schoolLogoUrlWithFallback(settings?.logo_path ?? null, settings?.updated_at)
    };
  }, []);

  const [selectedId, setSelectedId] = useState('');
  const activity = data?.activities.find((item) => item.id === selectedId) ?? null;
  const [tab, setTab] = useState<Tab>('kegiatan');

  const [participants, setParticipants] = useState<ActivityParticipant[]>([]);
  const [participantQuery, setParticipantQuery] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!activity) {
      setParticipants([]);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    getActivityParticipants(activity.id)
      .then((rows) => {
        if (!cancelled) setParticipants(rows);
      })
      .catch((caught) => {
        if (!cancelled) setDetailError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activity, tick]);

  useEffect(() => {
    setParticipantQuery('');
  }, [activity?.id]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    data?.students.forEach((student) => map.set(student.id, student));
    return map;
  }, [data?.students]);

  const className = (studentId: string | null): string => {
    if (!studentId) return '';
    const student = studentById.get(studentId);
    return data?.classes.find((kelas) => kelas.id === student?.class_id)?.name ?? '';
  };

  const participantName = (item: ActivityParticipant): string =>
    item.student_id ? studentById.get(item.student_id)?.full_name ?? 'Siswa' : item.external_name ?? 'Peserta';
  const participantOrigin = (item: ActivityParticipant): string =>
    item.student_id ? className(item.student_id) : item.external_origin;

  // ------------------------------------------------------------------
  // Form kegiatan
  // ------------------------------------------------------------------
  const [form, setForm] = useState<ActivityForm | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openForm = (item?: Activity) => {
    setFormError(null);
    setForm(
      item
        ? {
            id: item.id,
            name: item.name,
            code: item.code,
            kind: item.kind,
            academic_year_id: item.academic_year_id,
            start_date: item.start_date ?? '',
            end_date: item.end_date ?? '',
            location: item.location,
            description: item.description
          }
        : {
            id: null,
            name: '',
            code: 'KGT',
            kind: 'lainnya',
            academic_year_id: data?.years.find((year) => year.is_active)?.id ?? '',
            start_date: '',
            end_date: '',
            location: '',
            description: ''
          }
    );
  };

  const saveActivity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    const code = form.code.trim().toUpperCase();
    if (form.name.trim().length < 3) {
      setFormError('Nama kegiatan minimal 3 karakter.');
      return;
    }
    if (!/^[A-Z0-9]{2,10}$/.test(code)) {
      setFormError('Kode kegiatan 2–10 karakter, hanya huruf dan angka (mis. MPLS).');
      return;
    }
    if (!form.academic_year_id) {
      setFormError('Tahun pelajaran wajib dipilih.');
      return;
    }
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      setFormError('Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    setFormBusy(true);
    setFormError(null);
    const payload = {
      name: form.name.trim(),
      code,
      kind: form.kind,
      academic_year_id: form.academic_year_id,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      location: form.location.trim(),
      description: form.description.trim()
    };
    try {
      if (form.id) {
        await updateActivity(form.id, payload);
      } else {
        await createActivity(payload);
      }
      setForm(null);
      reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setFormBusy(false);
    }
  };

  const removeActivity = async (item: Activity) => {
    if (!window.confirm(`Hapus kegiatan "${item.name}"? Peserta dan presensinya juga terhapus.`)) return;
    try {
      await deleteActivity(item.id);
      if (selectedId === item.id) setSelectedId('');
      reload();
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  // ------------------------------------------------------------------
  // Peserta
  // ------------------------------------------------------------------
  const [participantBusy, setParticipantBusy] = useState(false);
  const [externalForm, setExternalForm] = useState<{ name: string; origin: string; group: string } | null>(null);
  const [externalError, setExternalError] = useState<string | null>(null);

  const generateParticipants = async () => {
    if (!activity) return;
    setParticipantBusy(true);
    try {
      const added = await generateActivityParticipants(activity.id);
      window.alert(added > 0 ? `${added} peserta ditambahkan.` : 'Tidak ada peserta baru (semua siswa aktif sudah terdaftar).');
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setParticipantBusy(false);
    }
  };

  const saveExternal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activity || !externalForm) return;
    if (externalForm.name.trim().length < 2) {
      setExternalError('Nama peserta minimal 2 karakter.');
      return;
    }
    setParticipantBusy(true);
    setExternalError(null);
    try {
      await addActivityParticipant({
        activityId: activity.id,
        externalName: externalForm.name.trim(),
        externalOrigin: externalForm.origin.trim(),
        group: externalForm.group.trim()
      });
      setExternalForm(null);
      setTick((value) => value + 1);
    } catch (caught) {
      setExternalError(errorMessage(caught));
    } finally {
      setParticipantBusy(false);
    }
  };

  const studentGroupName = (studentId: string | null): string =>
    studentId
      ? resolveStudentGroup(studentId, data?.studentGroups ?? [], data?.studentGroupMembers ?? [])?.name ?? ''
      : '';
  const participantExpectedGroup = (item: ActivityParticipant): string =>
    item.student_id ? studentGroupName(item.student_id) : '';

  const syncParticipantGroups = async () => {
    if (!activity) return;
    setParticipantBusy(true);
    try {
      const updated = await syncActivityParticipantGroups(activity.id);
      window.alert(
        updated > 0
          ? `${updated} peserta disamakan kelompoknya dengan data kelompok siswa.`
          : 'Kelompok peserta sudah sesuai dengan data kelompok siswa.'
      );
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setParticipantBusy(false);
    }
  };

  const saveGroup = async (item: ActivityParticipant, groupName: string) => {
    if (item.group_name === groupName) return;
    try {
      await updateActivityParticipant(item.id, { group_name: groupName });
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  const participantQueryText = participantQuery.trim().toLowerCase();
  const searchedParticipants = participantQueryText
    ? participants.filter((item) =>
        [
          item.participant_number,
          participantName(item),
          participantOrigin(item),
          item.group_name,
          participantExpectedGroup(item)
        ]
          .join(' ')
          .toLowerCase()
          .includes(participantQueryText)
      )
    : participants;
  const participantSections = groupActivityParticipants(searchedParticipants);
  const namedGroupCount = new Set(participants.map((item) => item.group_name.trim()).filter(Boolean)).size;
  const ungroupedCount = participants.filter((item) => !item.group_name.trim()).length;
  const groupMismatchCount = participants.filter(
    (item) => participantExpectedGroup(item) && participantExpectedGroup(item) !== item.group_name
  ).length;

  const [collapsedActivityGroups, setCollapsedActivityGroups] = useState<string[]>([]);
  const toggleActivityGroup = (key: string) =>
    setCollapsedActivityGroups((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));

  /** Mengganti nama satu kelompok kegiatan sekaligus untuk semua anggotanya. */
  const renameActivityGroup = async (items: ActivityParticipant[], rawName: string) => {
    const name = rawName.trim();
    if (items.length === 0) return;
    setParticipantBusy(true);
    try {
      await Promise.all(
        items.filter((item) => item.group_name !== name).map((item) => updateActivityParticipant(item.id, { group_name: name }))
      );
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    } finally {
      setParticipantBusy(false);
    }
  };

  const removeParticipant = async (item: ActivityParticipant) => {
    if (!window.confirm('Hapus peserta ini dari kegiatan?')) return;
    try {
      await deleteActivityParticipant(item.id);
      setTick((value) => value + 1);
    } catch (caught) {
      window.alert(errorMessage(caught));
    }
  };

  // ------------------------------------------------------------------
  // Cetak
  // ------------------------------------------------------------------
  const [printMode, setPrintMode] = useState<'none' | 'cards' | 'attendance'>('none');
  const [groupFilter, setGroupFilter] = useState('');
  const [printDate, setPrintDate] = useState(todayInJakarta());

  useEffect(() => {
    const clear = () => setPrintMode('none');
    window.addEventListener('afterprint', clear);
    return () => window.removeEventListener('afterprint', clear);
  }, []);

  const printNow = (mode: 'cards' | 'attendance') => {
    setPrintMode(mode);
    window.setTimeout(() => window.print(), 120);
  };

  const groups = useMemo(
    () => Array.from(new Set(participants.map((item) => item.group_name).filter(Boolean))).sort(),
    [participants]
  );

  const filteredParticipants = groupFilter
    ? participants.filter((item) => item.group_name === groupFilter)
    : participants;

  const cardItems = filteredParticipants.map((item) => ({
    participantNumber: item.participant_number,
    fullName: participantName(item),
    className: participantOrigin(item) || '–',
    photoUrl: item.student_id ? studentPhotoUrl(studentById.get(item.student_id)?.photo_path ?? null) : null
  }));

  const attendanceRows = filteredParticipants.map((item) => ({
    participantNumber: item.participant_number,
    fullName: participantName(item),
    origin: participantOrigin(item)
  }));

  const detail = activity && (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-800">{activity.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <Badge tone="info">{activity.kind}</Badge>
            <span>kode {activity.code}</span>
            <span>· {data?.years.find((year) => year.id === activity.academic_year_id)?.name ?? '–'}</span>
            {activity.start_date && (
              <span>· {formatDisplayDate(activity.start_date)} s.d. {activity.end_date ? formatDisplayDate(activity.end_date) : '–'}</span>
            )}
            {activity.location && <span>· {activity.location}</span>}
          </p>
        </div>
        <Button variant="secondary" disabled={!canWrite} onClick={() => openForm(activity)}>Ubah kegiatan</Button>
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
      <ErrorBanner message={detailError} />
      {detailLoading && <LoadingState label="Memuat data kegiatan…" />}
    </Card>
  );

  return (
    <>
      <PageHeader
        title="Kegiatan Sekolah"
        subtitle="MPLS, LDKS, Pramuka, Pondok Ramadhan, lomba, class meeting: peserta, kelompok, presensi QR, kartu, dan daftar hadir."
        action={canWrite ? <Button onClick={() => openForm()}><Plus className="h-4 w-4" /> Buat kegiatan</Button> : undefined}
      />
      <ErrorBanner message={error} />
      {loading && <LoadingState />}
      {!loading && data && (
        <div className="space-y-4">
          {data.activities.length === 0 ? (
            <Card>
              <EmptyState title="Belum ada kegiatan" description="Buat kegiatan pertama untuk mulai menambah peserta." />
            </Card>
          ) : (
            <Card>
              <Field label="Pilih kegiatan">
                <SelectInput value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                  <option value="">– Pilih kegiatan –</option>
                  {data.activities.map((item) => (
                    <option key={item.id} value={item.id}>{item.name} ({item.code})</option>
                  ))}
                </SelectInput>
              </Field>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Nama</th>
                      <th className="py-2">Jenis</th>
                      <th className="py-2">Tanggal</th>
                      <th className="py-2">Tahun</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.activities.map((item) => (
                      <tr key={item.id} className={item.id === selectedId ? 'bg-brand-50/50' : ''}>
                        <td className="py-2 font-medium">{item.name}</td>
                        <td className="py-2">{item.kind}</td>
                        <td className="py-2 text-slate-500">{item.start_date ?? '–'}</td>
                        <td className="py-2 text-slate-500">
                          {data.years.find((year) => year.id === item.academic_year_id)?.name ?? '–'}
                        </td>
                        <td className="py-2 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                              onClick={() => setSelectedId(item.id)}
                            >
                              Buka
                            </button>
                            <button
                              type="button"
                              aria-label={`Hapus ${item.name}`}
                              disabled={!canWrite}
                              className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40"
                              onClick={() => removeActivity(item)}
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

          {activity && tab === 'peserta' && (
            <Card>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Peserta ({participants.length})</h2>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={generateParticipants} disabled={!canWrite || participantBusy}>
                    <Users className="h-4 w-4" /> Tambah semua siswa aktif
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void syncParticipantGroups()}
                    disabled={!canWrite || participantBusy || participants.length === 0}
                    title="Samakan kelompok peserta dengan data kelompok siswa (tanpa mengetik ulang per siswa)"
                  >
                    <Users className="h-4 w-4" /> Samakan kelompok dari data siswa
                  </Button>
                  <Button variant="secondary" disabled={!canWrite} onClick={() => { setExternalError(null); setExternalForm({ name: '', origin: '', group: '' }); }}>
                    <Plus className="h-4 w-4" /> Peserta eksternal
                  </Button>
                </div>
              </div>
              {participants.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <div className="relative min-w-48 flex-1 sm:max-w-sm">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden
                    />
                    <TextInput
                      value={participantQuery}
                      onChange={(event) => setParticipantQuery(event.target.value)}
                      placeholder="Cari nama, nomor peserta, kelas, kelompok…"
                      aria-label="Cari peserta"
                      className="pl-9"
                    />
                  </div>
                  <Badge tone="info">{namedGroupCount} kelompok</Badge>
                  <Badge>{participants.length} peserta</Badge>
                  {ungroupedCount > 0 && <Badge tone="warning">{ungroupedCount} tanpa kelompok</Badge>}
                  {groupMismatchCount > 0 && <Badge tone="warning">{groupMismatchCount} beda dari data siswa</Badge>}
                </div>
              )}
              {participants.length === 0 ? (
                <EmptyState title="Belum ada peserta" description="Tambahkan siswa aktif atau peserta eksternal." />
              ) : (
                <div className="space-y-3">
                  {participantSections.length === 0 && (
                    <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">
                      Tidak ada peserta yang cocok dengan pencarian.
                    </p>
                  )}
                  {participantSections.map((section) => {
                    const collapsed = collapsedActivityGroups.includes(section.key);
                    return (
                      <div key={section.key} className="overflow-hidden rounded-xl border border-slate-200">
                        <div className="flex flex-wrap items-center gap-2 bg-brand-50 px-3 py-2">
                          <button
                            type="button"
                            onClick={() => toggleActivityGroup(section.key)}
                            aria-expanded={!collapsed}
                            className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm font-bold text-slate-800"
                          >
                            <ChevronDown className={`h-4 w-4 shrink-0 transition ${collapsed ? '-rotate-90' : ''}`} aria-hidden />
                            <span className="truncate">
                              {groupDisplayLabel(section.name)} · {section.items.length} peserta
                            </span>
                          </button>
                          <form
                            className="flex gap-1"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const value = new FormData(event.currentTarget).get('activity-group-name');
                              void renameActivityGroup(section.items, typeof value === 'string' ? value : '');
                            }}
                          >
                            <TextInput
                              key={`${section.key}:${section.name}`}
                              name="activity-group-name"
                              defaultValue={section.name}
                              placeholder="Nama kelompok"
                              aria-label={`Ganti nama ${section.name ? `kelompok ${section.name}` : 'tanpa kelompok'}`}
                              className="max-w-36"
                            />
                            <Button type="submit" variant="secondary" disabled={!canWrite || participantBusy}>
                              Ganti nama
                            </Button>
                          </form>
                        </div>
                        {!collapsed && (
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[640px] text-left text-sm">
                              <thead className="text-xs uppercase text-slate-500">
                                <tr>
                                  <th className="px-3 py-2">No. peserta</th>
                                  <th className="py-2">Nama</th>
                                  <th className="py-2">Asal</th>
                                  <th className="py-2">Kelompok</th>
                                  <th className="px-3 py-2 text-right">Aksi</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {section.items.map((item) => (
                                  <tr key={item.id}>
                                    <td className="px-3 py-2 font-mono text-xs font-semibold">{item.participant_number}</td>
                                    <td className="py-2 font-medium">{participantName(item)}</td>
                                    <td className="py-2">{participantOrigin(item) || '–'}</td>
                                    <td className="py-2">
                                      <TextInput
                                        defaultValue={item.group_name}
                                        placeholder="Kelompok"
                                        className="max-w-32"
                                        onBlur={(event) => saveGroup(item, event.target.value.trim())}
                                      />
                                      {participantExpectedGroup(item) && participantExpectedGroup(item) !== item.group_name && (
                                        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-600">
                                          <span>Data siswa: {participantExpectedGroup(item)}</span>
                                          <button
                                            type="button"
                                            className="font-bold underline underline-offset-2"
                                            onClick={() => void saveGroup(item, participantExpectedGroup(item))}
                                          >
                                            Pakai
                                          </button>
                                        </p>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-right">
                                      <button type="button" aria-label="Hapus peserta" disabled={!canWrite} className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40" onClick={() => removeParticipant(item)}>
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {activity && tab === 'anggaran' && (
            <ActivityBudgetPanel
              activity={activity}
              identity={{
                schoolName: data?.schoolName ?? '',
                foundationName: data?.foundationName ?? '',
                address: data?.address ?? '',
                principalName: data?.principalName ?? '',
                logoUrl: data?.logoUrl ?? null
              }}
            />
          )}

          {activity && tab === 'administrasi' && (
            <ActivityAdministrationPanel
              activity={activity}
              identity={{
                schoolName: data?.schoolName ?? '',
                foundationName: data?.foundationName ?? '',
                address: data?.address ?? '',
                principalName: data?.principalName ?? '',
                logoUrl: data?.logoUrl ?? null
              }}
            />
          )}

          {activity && tab === 'cetak' && (
            <Card>
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Cetak</h2>
              <Field label="Filter kelompok (opsional)">
                <SelectInput value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)}>
                  <option value="">Semua kelompok</option>
                  {groups.map((group) => (
                    <option key={group} value={group}>{group}</option>
                  ))}
                </SelectInput>
              </Field>
              <p className="mt-2 text-xs text-slate-500">{filteredParticipants.length} peserta terpilih.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <IdCard className="h-4 w-4" /> Kartu peserta
                  </p>
                  <Button className="w-full" disabled={cardItems.length === 0} onClick={() => printNow('cards')}>
                    <Printer className="h-4 w-4" /> Cetak kartu
                  </Button>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <ListChecks className="h-4 w-4" /> Daftar hadir
                  </p>
                  <Field label="Tanggal daftar hadir">
                    <TextInput type="date" value={printDate} onChange={(event) => setPrintDate(event.target.value)} />
                  </Field>
                  <Button className="mt-2 w-full" disabled={filteredParticipants.length === 0} onClick={() => printNow('attendance')}>
                    <Printer className="h-4 w-4" /> Cetak daftar hadir
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      <Modal title={form?.id ? 'Ubah kegiatan' : 'Buat kegiatan'} open={form !== null} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={saveActivity} className="space-y-3">
            <Field label="Nama kegiatan">
              <TextInput value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Contoh: MPLS 2026" autoFocus />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Kode (nomor peserta)">
                <TextInput value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} placeholder="MPLS" maxLength={10} />
              </Field>
              <Field label="Jenis kegiatan">
                <TextInput
                  list="activity-kind-suggestions"
                  value={form.kind}
                  onChange={(event) => setForm({ ...form, kind: event.target.value })}
                  placeholder="MPLS, LDKS, Pramuka…"
                  maxLength={60}
                />
                <datalist id="activity-kind-suggestions">
                  {ACTIVITY_KIND_SUGGESTIONS.map((kind) => (
                    <option key={kind} value={kind} />
                  ))}
                </datalist>
              </Field>
            </div>
            <Field label="Tahun pelajaran">
              <SelectInput value={form.academic_year_id} onChange={(event) => setForm({ ...form, academic_year_id: event.target.value })}>
                {data?.years.map((year) => (
                  <option key={year.id} value={year.id}>{year.name} · Sem {year.semester}</option>
                ))}
              </SelectInput>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mulai (opsional)">
                <TextInput type="date" value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} />
              </Field>
              <Field label="Selesai (opsional)">
                <TextInput type="date" value={form.end_date} onChange={(event) => setForm({ ...form, end_date: event.target.value })} />
              </Field>
            </div>
            <Field label="Tempat (opsional)">
              <TextInput value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="Contoh: Aula sekolah" />
            </Field>
            <Field label="Keterangan (opsional)">
              <TextInput value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Catatan singkat kegiatan" />
            </Field>
            {formError && <p className="text-sm text-rose-600">{formError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" disabled={!canWrite || formBusy}>{formBusy ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal title="Tambah peserta eksternal" open={externalForm !== null} onClose={() => setExternalForm(null)}>
        {externalForm && (
          <form onSubmit={saveExternal} className="space-y-3">
            <Field label="Nama peserta">
              <TextInput value={externalForm.name} onChange={(event) => setExternalForm({ ...externalForm, name: event.target.value })} autoFocus />
            </Field>
            <Field label="Asal (sekolah/instansi, opsional)">
              <TextInput value={externalForm.origin} onChange={(event) => setExternalForm({ ...externalForm, origin: event.target.value })} />
            </Field>
            <Field label="Kelompok (opsional)">
              <TextInput value={externalForm.group} onChange={(event) => setExternalForm({ ...externalForm, group: event.target.value })} />
            </Field>
            {externalError && <p className="text-sm text-rose-600">{externalError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setExternalForm(null)}>Batal</Button>
              <Button type="submit" disabled={!canWrite || participantBusy}>{participantBusy ? 'Menyimpan…' : 'Tambah'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ExamCardSheet
        open={printMode === 'cards'}
        schoolName={data?.schoolName ?? ''}
        examName={activity?.name ?? ''}
        logoUrl={data?.logoUrl ?? null}
        items={cardItems}
      />

      <ActivityAttendanceSheet
        open={printMode === 'attendance'}
        schoolName={data?.schoolName ?? ''}
        activityName={activity?.name ?? ''}
        date={printDate}
        location={activity?.location ?? ''}
        rows={attendanceRows}
      />
    </>
  );
}
