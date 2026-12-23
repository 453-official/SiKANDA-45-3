import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Download, FileSpreadsheet, History, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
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
  TextInput,
  TextareaInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { getClasses, getStudentAchievements, getStudentAttendanceRecords, getStudents } from '../../lib/api';
import {
  parseDelimited,
  parseStudentRows,
  studentWriteRows,
  STUDENT_IMPORT_MAX_BYTES,
  STUDENT_IMPORT_SAMPLE_CSV,
  type StudentImportPreview,
  type StudentWriteRow
} from '../../lib/studentImport';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { studentDbPayload } from '../../lib/sharedDb';
import type { ClassRow, Student, StudentAchievementRow } from '../../lib/types';
import { contactEmailError, nameError, nisError, nisnError, sessionLabel, statusLabel } from '../../lib/validation';
import { formatDateTimeJakarta, formatDisplayDate } from '../../lib/time';
import { SCHOOL_ASSETS_BUCKET, studentPhotoUrl } from '../../lib/school';
import { portraitFileToBlob } from '../../lib/cardImage';

interface FormState {
  id: string | null;
  nis: string;
  nisn: string;
  portal_email: string;
  full_name: string;
  class_id: string;
  gender: string;
  date_of_birth: string;
  is_active: boolean;
}

const emptyForm: FormState = {
  id: null,
  nis: '',
  nisn: '',
  portal_email: '',
  full_name: '',
  class_id: '',
  gender: '',
  date_of_birth: '',
  is_active: true
};

const IMPORT_CHUNK_SIZE = 100;

function importPreviewFromText(
  text: string,
  classes: ClassRow[],
  students: Student[],
  updateExisting: boolean
): StudentImportPreview {
  if (!text.trim()) {
    return {
      headers: [],
      rows: [],
      total: 0,
      insertCount: 0,
      updateCount: 0,
      skipCount: 0,
      message: null
    };
  }
  if (new Blob([text]).size > STUDENT_IMPORT_MAX_BYTES) {
    return {
      headers: [],
      rows: [],
      total: 0,
      insertCount: 0,
      updateCount: 0,
      skipCount: 0,
      message: `Isi terlalu besar. Maksimal ${Math.round(STUDENT_IMPORT_MAX_BYTES / 1024 / 1024 * 10) / 10} MB.`
    };
  }
  return parseStudentRows(parseDelimited(text), { classes, existing: students, updateExisting });
}

export function StudentsPage() {
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [students, classes] = await Promise.all([getStudents(), getClasses()]);
    const achievements = await getStudentAchievements().catch(() => [] as StudentAchievementRow[]);
    return { students, classes, achievements };
  }, []);
  const canWrite = useAdminModuleWrite('data');
  const [portalSync, setPortalSync] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });

  const syncPortal = async () => {
    setPortalSync({ busy: true, message: null });
    try {
      const { data: result, error: invokeError } = await requireSupabase().functions.invoke('portal-sync', { body: {} });
      if (invokeError) throw new Error(invokeError.message);
      setPortalSync({ busy: false, message: `${result?.students ?? 0} siswa tersinkron ke portal.` });
    } catch (caught) {
      setPortalSync({ busy: false, message: errorMessage(caught) });
    }
  };
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [historyStudentId, setHistoryStudentId] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [photoBusyId, setPhotoBusyId] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoTargetId, setPhotoTargetId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const pickPhoto = (student: Student) => {
    setPhotoTargetId(student.id);
    photoInputRef.current?.click();
  };

  const handlePhotoFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const id = photoTargetId;
    if (!file || !id) return;
    setPhotoError(null);
    setPhotoBusyId(id);
    try {
      const blob = await portraitFileToBlob(file);
      const client = requireSupabase();
      const path = `students/${id}.jpg`;
      const { error: uploadError } = await client.storage
        .from(SCHOOL_ASSETS_BUCKET)
        .upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (uploadError) throw new Error(errorMessage(uploadError));
      const { error: updateError } = await client.from('students').update({ photo_path: path }).eq('id', id);
      if (updateError) throw new Error(errorMessage(updateError));
      reload();
    } catch (caught) {
      setPhotoError(errorMessage(caught));
    } finally {
      setPhotoBusyId(null);
      setPhotoTargetId(null);
    }
  };

  const removePhoto = async (student: Student) => {
    setPhotoError(null);
    setPhotoBusyId(student.id);
    try {
      const client = requireSupabase();
      const { error: updateError } = await client.from('students').update({ photo_path: null }).eq('id', student.id);
      if (updateError) throw new Error(errorMessage(updateError));
      await client.storage.from(SCHOOL_ASSETS_BUCKET).remove([`students/${student.id}.jpg`]);
      reload();
    } catch (caught) {
      setPhotoError(errorMessage(caught));
    } finally {
      setPhotoBusyId(null);
    }
  };
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!data) return [];
    if (!term) return data.students;
    return data.students.filter(
      (student) =>
        student.full_name.toLowerCase().includes(term) ||
        (student.nis ?? '').toLowerCase().includes(term) ||
        (student.nisn ?? '').includes(term)
    );
  }, [data, search]);

  const historyStudent = useMemo(
    () => (data?.students.find((student) => student.id === historyStudentId) ?? null),
    [data, historyStudentId]
  );
  const historyRecords = useAsyncData(async () => {
    if (!historyStudentId) return [];
    return getStudentAttendanceRecords(historyStudentId);
  }, [historyStudentId]);

  const allFilteredSelected = filtered.length > 0 && filtered.every((s) => selectedIds.has(s.id));
  const someSelected = selectedIds.size > 0;

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filtered.forEach((s) => next.delete(s.id));
      } else {
        filtered.forEach((s) => next.add(s.id));
      }
      return next;
    });
  };

  /** Hapus berdasarkan id; mengembalikan jumlah terhapus dan daftar kegagalan. */
  const performDelete = async (ids: string[]): Promise<{ deleted: number; failures: string[] }> => {
    const client = requireSupabase();
    const failures: string[] = [];
    let deleted = 0;
    for (const id of ids) {
      const { error: delErr } = await client.from('students').delete().eq('id', id);
      if (delErr) {
        const msg = errorMessage(delErr);
        const name = data?.students.find((s) => s.id === id)?.full_name ?? id;
        if (/foreign key|violat|still referenced|attendance/i.test(msg)) {
          failures.push(`${name}: tidak bisa dihapus karena sudah punya riwayat presensi/jejak digital.`);
        } else {
          failures.push(`${name}: ${msg}`);
        }
      } else {
        deleted += 1;
      }
    }
    return { deleted, failures };
  };

  const reportDeleteResult = (deleted: number, failures: string[]) => {
    if (failures.length > 0) {
      window.alert(`Terhapus ${deleted} siswa.\n\nGagal (${failures.length}):\n${failures.slice(0, 8).join('\n')}${failures.length > 8 ? `\n…dan ${failures.length - 8} lainnya.` : ''}`);
    }
  };

  const deleteStudents = async (ids: string[]) => {
    if (ids.length === 0 || deleteBusy) return;
    if (!window.confirm(`Hapus data secara permanen? Pilih ${ids.length === 1 ? 'siswa ini' : `${ids.length} siswa terpilih`}. Data siswa akan dihapus. Siswa yang sudah punya riwayat presensi/jejak digital tidak bisa dihapus (akan dilewati dengan pesan).`)) return;
    setDeleteBusy(true);
    setFormError(null);
    const { deleted, failures } = await performDelete(ids);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    setDeleteBusy(false);
    reportDeleteResult(deleted, failures);
    if (deleted > 0) reload();
  };

  /** Reset data: hapus semua data siswa (siswa ber-records tetap tidak bisa dihapus paksa). */
  const resetData = async () => {
    if (deleteBusy || !data) return;
    if (!window.confirm('Reset data? Semua data siswa akan dihapus dan dapat di-import ulang dari CSV. Siswa yang sudah punya riwayat presensi/jejak digital tidak bisa dihapus (akan dilewati dengan pesan).')) return;
    setDeleteBusy(true);
    setFormError(null);
    const { deleted, failures } = await performDelete(data.students.map((student) => student.id));
    setDeleteBusy(false);
    reportDeleteResult(deleted, failures);
    if (deleted > 0) reload();
  };

  const importPreview = useMemo(
    () => importPreviewFromText(importText, data?.classes ?? [], data?.students ?? [], updateExisting),
    [importText, data, updateExisting]
  );

  const openForm = (student?: Student) => {
    setFormError(null);
    setForm(
      student
        ? {
            id: student.id,
            nis: student.nis ?? '',
            nisn: student.nisn ?? '',
            portal_email: student.portal_email ?? '',
            full_name: student.full_name,
            class_id: student.class_id ?? '',
            gender: student.gender ?? '',
            date_of_birth: student.date_of_birth ?? '',
            is_active: student.is_active
          }
        : { ...emptyForm }
    );
  };

  const openImport = () => {
    setImportText('');
    setImportFileName(null);
    setUpdateExisting(true); // default: sinkronkan/update data lama berdasarkan NIS/NISN
    setImportError(null);
    setImportResult(null);
    setImportOpen(true);
  };

  const closeImport = () => {
    if (importBusy) return;
    setImportOpen(false);
  };

  const readImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImportError(null);
    setImportResult(null);
    setImportFileName(file.name);

    if (file.size > STUDENT_IMPORT_MAX_BYTES) {
      setImportText('');
      setImportError(
        `Berkas terlalu besar (${Math.round(file.size / 1024 / 1024 * 10) / 10} MB). Maksimal ${Math.round(STUDENT_IMPORT_MAX_BYTES / 1024 / 1024 * 10) / 10} MB.`
      );
      return;
    }
    if (!/\.(csv|tsv|txt)$/i.test(file.name) && !/^text\//.test(file.type)) {
      setImportText('');
      setImportError('Format berkas belum didukung. Pilih berkas .csv atau .tsv (ekspor dari Excel/Google Sheets).');
      return;
    }

    try {
      setImportText(await file.text());
    } catch (caught) {
      setImportText('');
      setImportError(`Gagal membaca berkas: ${errorMessage(caught)}`);
    }
  };

  const downloadSample = () => {
    const blob = new Blob(['\uFEFF', STUDENT_IMPORT_SAMPLE_CSV], {
      type: 'text/csv;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'contoh-import-siswa.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    const invalid =
      nisError(form.nis) ??
      nisnError(form.nisn) ??
      nameError(form.full_name) ??
      (form.portal_email.trim() ? contactEmailError(form.portal_email.trim()) : null);
    if (invalid) {
      setFormError(invalid);
      return;
    }

    setBusy(true);
    setFormError(null);
    const payload = {
      nis: form.nis.trim() || null,
      nisn: form.nisn.trim() || null,
      portal_email: form.portal_email.trim().toLowerCase() || null,
      full_name: form.full_name.trim(),
      class_id: form.class_id || null,
      gender: form.gender || null,
      date_of_birth: form.date_of_birth || null,
      is_active: form.is_active
    };

    try {
      const client = requireSupabase();
      const dbPayload = await studentDbPayload(payload);
      const result = form.id
        ? await client.from('students').update(dbPayload).eq('id', form.id)
        : await client.from('students').insert(dbPayload);
      if (result.error) throw new Error(errorMessage(result.error));
      setForm(null);
      reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const saveImport = async () => {
    const rows = studentWriteRows(importPreview);
    if (rows.length === 0 || importBusy) return;

    setImportBusy(true);
    setImportError(null);
    setImportResult(null);

    let inserted = 0;
    let updated = 0;
    const failures: string[] = [];
    const client = requireSupabase();

    const insertBatch = async (batch: StudentWriteRow[]) => {
      const payloads = await Promise.all(batch.map((row) => studentDbPayload(row.payload)));
      const result = await client.from('students').insert(payloads);
      if (!result.error) {
        inserted += batch.length;
        return;
      }
      // Satu baris bermasalah tidak boleh menggagalkan seluruh berkas.
      for (const row of batch) {
        const single = await client.from('students').insert(await studentDbPayload(row.payload));
        if (single.error) failures.push(`Baris ${row.rowNumber}: ${errorMessage(single.error)}`);
        else inserted += 1;
      }
    };

    try {
      for (let index = 0; index < rows.length; index += IMPORT_CHUNK_SIZE) {
        const batch = rows.slice(index, index + IMPORT_CHUNK_SIZE);
        const toInsert = batch.filter((row) => !row.matchId);
        const toUpdate = batch.filter((row) => row.matchId);

        if (toInsert.length > 0) await insertBatch(toInsert);
        for (const row of toUpdate) {
          if (!row.matchId) continue;
          const result = await client.from('students').update(await studentDbPayload(row.payload)).eq('id', row.matchId);
          if (result.error) failures.push(`Baris ${row.rowNumber}: ${errorMessage(result.error)}`);
          else updated += 1;
        }
      }

      const parts = [
        `${inserted} siswa ditambahkan`,
        `${updated} diperbarui`
      ];
      if (failures.length > 0) parts.push(`${failures.length} gagal`);
      setImportResult(parts.join(', ') + '.');
      if (failures.length > 0) {
        setImportError(
          `${failures.slice(0, 5).join('\n')}${failures.length > 5 ? `\n… dan ${failures.length - 5} galat lainnya.` : ''}`
        );
      }
      if (inserted + updated > 0) reload();
    } catch (caught) {
      setImportError(errorMessage(caught));
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Data Siswa"
        subtitle="Data master siswa. Perubahan tersimpan langsung di Supabase."
        action={
          <div className="flex flex-wrap gap-2">
            {canWrite && (
              <>
                <Button variant="secondary" onClick={openImport}>
                  <Upload className="h-4 w-4" /> Impor dari perangkat
                </Button>
                <Button onClick={() => openForm()}><Plus className="h-4 w-4" /> Tambah siswa</Button>
                <Button variant="danger" onClick={resetData}>Reset data</Button>
                <Button variant="secondary" loading={portalSync.busy} onClick={() => void syncPortal()}>
                  Sinkronkan ke portal
                </Button>
              </>
            )}
          </div>
        }
      />
      {error && <ErrorState message={error} onRetry={reload} />}
      {portalSync.message && <p className="mb-3 text-sm text-slate-600">{portalSync.message}</p>}
      {loading && <LoadingState />}
      {!loading && !error && data && (
        <Card>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handlePhotoFile}
            aria-label="Pilih foto siswa"
          />
          <div className="mb-4 relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <TextInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama, NIS, atau NISN"
              className="pl-9"
              aria-label="Cari siswa"
            />
          </div>

          {someSelected && canWrite && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm">
              <span className="font-medium text-rose-800">{selectedIds.size} siswa dipilih</span>
              <Button variant="secondary" onClick={() => setSelectedIds(new Set())} disabled={deleteBusy}>Batal pilih</Button>
              <Button variant="danger" onClick={() => deleteStudents(Array.from(selectedIds))} loading={deleteBusy}>
                <Trash2 className="h-4 w-4" /> Hapus data secara permanen
              </Button>
              <span className="text-xs text-rose-700">Siswa dengan riwayat presensi/jejak digital tidak akan dihapus.</span>
            </div>
          )}
          <ErrorBanner message={photoError} />
          {filtered.length === 0 ? (
            <EmptyState
              title={data.students.length === 0 ? 'Belum ada data siswa' : 'Tidak ada hasil pencarian'}
              description="Tambahkan siswa satu per satu atau impor berkas CSV/TSV dari perangkat."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 w-10">
                      <input type="checkbox" aria-label="Pilih semua" checked={allFilteredSelected} onChange={toggleAllFiltered} className="h-4 w-4 accent-brand-700" />
                    </th>
                    <th className="py-2">NIS</th>
                    <th className="py-2">Nama</th>
                    <th className="py-2 w-16">Foto</th>
                    <th className="py-2">Kelas</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((student) => (
                    <tr key={student.id} className={selectedIds.has(student.id) ? 'bg-rose-50/40' : undefined}>
                      <td className="py-2">
                        <input type="checkbox" aria-label={`Pilih ${student.full_name}`} checked={selectedIds.has(student.id)} onChange={() => toggleOne(student.id)} className="h-4 w-4 accent-brand-700" />
                      </td>
                      <td className="py-2 font-mono text-xs">{student.nis ?? '-'}</td>
                      <td className="py-2 font-medium">
                        {student.full_name}
                        <span className="block text-xs text-slate-500">
                            {student.nisn ?? 'NISN kosong'}
                            {student.portal_email ? <span> · Portal: {student.portal_email}</span> : null}
                          </span>
                      </td>
                      <td className="py-2">
                        {studentPhotoUrl(student.photo_path) ? (
                          <img
                            src={studentPhotoUrl(student.photo_path) ?? undefined}
                            alt={`Foto ${student.full_name}`}
                            className="h-12 w-10 rounded-lg object-cover ring-1 ring-slate-200"
                          />
                        ) : (
                          <span
                            className="flex h-12 w-10 items-center justify-center rounded-lg bg-brand-50 font-heading text-xs font-bold text-brand-700 ring-1 ring-brand-100"
                            aria-hidden
                          >
                            {student.full_name
                              .trim()
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((word) => word.charAt(0).toUpperCase())
                              .join('')}
                          </span>
                        )}
                      </td>
                      <td className="py-2">
                        {data.classes.find((item) => item.id === student.class_id)?.name ?? '-'}
                      </td>
                      <td className="py-2">
                        <Badge tone={student.is_active ? 'success' : 'neutral'}>
                          {student.is_active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="py-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canWrite && (
                            <>
                              <Button variant="ghost" onClick={() => pickPhoto(student)} loading={photoBusyId === student.id} aria-label={`Unggah foto ${student.full_name}`} title="Unggah foto">
                                <Camera className="h-4 w-4" />
                              </Button>
                              {student.photo_path && (
                                <Button variant="ghost" onClick={() => void removePhoto(student)} aria-label={`Hapus foto ${student.full_name}`} disabled={photoBusyId === student.id} className="text-rose-700 hover:bg-rose-50">
                                  <X className="h-4 w-4" />
                                </Button>
                              )}
                            </>
                          )}
                          <Button variant="ghost" onClick={() => setHistoryStudentId(student.id)} aria-label={`Riwayat ${student.full_name}`} title="Riwayat">
                            <History className="h-4 w-4" />
                          </Button>
                          {canWrite && (
                            <>
                              <Button variant="ghost" onClick={() => openForm(student)} aria-label={`Ubah ${student.full_name}`} title="Ubah">
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" onClick={() => deleteStudents([student.id])} aria-label={`Hapus data secara permanen untuk ${student.full_name}`} disabled={deleteBusy} className="text-rose-700 hover:bg-rose-50">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          )}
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

      <Modal open={form !== null} title={form?.id ? 'Ubah data siswa' : 'Tambah siswa'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4" noValidate>
            <ErrorBanner message={formError} />
            <Field label="NISN (wajib, 10 digit) — identitas utama">
              <TextInput value={form.nisn} onChange={(event) => setForm({ ...form, nisn: event.target.value })} required />
            </Field>
            <Field label="NIS (opsional)">
              <TextInput value={form.nis} onChange={(event) => setForm({ ...form, nis: event.target.value })} />
            </Field>
            <Field label="Email portal siswa (opsional)" hint="Email akun portal website milik siswa ini, untuk monitoring oleh siswa sendiri.">
              <TextInput type="email" value={form.portal_email} onChange={(event) => setForm({ ...form, portal_email: event.target.value })} placeholder="nama@siswa.sch.id" />
            </Field>
            <Field label="Nama lengkap">
              <TextInput value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} required />
            </Field>
            <Field label="Kelas">
              <SelectInput value={form.class_id} onChange={(event) => setForm({ ...form, class_id: event.target.value })}>
                <option value="">Belum ditentukan</option>
                {data?.classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </SelectInput>
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Jenis kelamin">
                <SelectInput value={form.gender} onChange={(event) => setForm({ ...form, gender: event.target.value })}>
                  <option value="">Belum ditentukan</option>
                  <option value="male">Laki-laki</option>
                  <option value="female">Perempuan</option>
                </SelectInput>
              </Field>
              <Field label="Tanggal lahir">
                <TextInput type="date" value={form.date_of_birth} onChange={(event) => setForm({ ...form, date_of_birth: event.target.value })} />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => setForm({ ...form, is_active: event.target.checked })}
                className="h-4 w-4 accent-brand-700"
              />
              Siswa aktif
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" loading={busy} disabled={!canWrite}>Simpan</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={importOpen} title="Impor data siswa dari perangkat" onClose={closeImport}>
        <div className="space-y-4">
          <ErrorBanner message={importError} />
          {importResult && (
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {importResult}
            </div>
          )}

          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            <p className="flex items-center gap-2 font-medium text-slate-800">
              <FileSpreadsheet className="h-4 w-4" /> Berkas .csv / .tsv
            </p>
            <p className="mt-1">
              Dari Excel atau Google Sheets, pilih <strong>Simpan sebagai CSV</strong>. Kolom wajib: <strong>NISN</strong> dan <strong>Nama</strong> (NISN = identitas utama). Kolom opsional: NIS, Kelas, Jenis Kelamin, Tanggal Lahir, Status.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" onClick={() => fileInputRef.current?.click()} disabled={importBusy}>
                <Upload className="h-4 w-4" /> Pilih berkas
              </Button>
              <Button type="button" variant="secondary" onClick={downloadSample} disabled={importBusy}>
                <Download className="h-4 w-4" /> Contoh CSV
              </Button>
              <Button type="button" variant="ghost" onClick={() => setImportText(STUDENT_IMPORT_SAMPLE_CSV)} disabled={importBusy}>
                Isi contoh
              </Button>
            </div>
            {importFileName && <p className="mt-2 text-xs text-slate-500">Berkas: {importFileName}</p>}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
              onChange={readImportFile}
              className="hidden"
              aria-label="Pilih berkas CSV atau TSV"
            />
          </div>

          <Field label="Atau tempel isi CSV/TSV" hint="Pemisah koma, titik koma, tab, atau pipa; tanda kutip ganda didukung.">
            <TextareaInput
              value={importText}
              onChange={(event) => {
                setImportText(event.target.value);
                setImportFileName(null);
                setImportResult(null);
              }}
              rows={4}
              placeholder="NISN;NIS;Nama;Kelas;Jenis Kelamin;Tanggal Lahir;Status"
              className="font-mono text-xs"
            />
          </Field>

          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={updateExisting}
              onChange={(event) => {
                setUpdateExisting(event.target.checked);
                setImportResult(null);
              }}
              className="mt-0.5 h-4 w-4 accent-brand-700"
            />
            <span><strong>Sinkronkan/update data siswa yang sudah ada</strong> (cocok berdasarkan <strong>NISN</strong> / NIS). Data lama diperbarui mengikuti file baru, tanpa menghapus jejak digital/riwayat presensi. Kolom yang dikosongkan tidak menimpa data lama. Jika tidak dicentang, baris yang sudah ada dilewati.</span>
          </label>

          {importPreview.message ? (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {importPreview.message}
            </div>
          ) : importPreview.total > 0 ? (
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="info">{importPreview.total} baris</Badge>
                <Badge tone="success">{importPreview.insertCount} baru</Badge>
                <Badge tone="warning">{importPreview.updateCount} diperbarui</Badge>
                <Badge tone={importPreview.skipCount ? 'danger' : 'neutral'}>{importPreview.skipCount} dilewati</Badge>
              </div>
              <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-2 py-2">Baris</th>
                      <th className="px-2 py-2">NIS / NISN</th>
                      <th className="px-2 py-2">Nama</th>
                      <th className="px-2 py-2">Kelas</th>
                      <th className="px-2 py-2">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importPreview.rows.slice(0, 50).map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="px-2 py-2 text-slate-500">{row.rowNumber}</td>
                        <td className="px-2 py-2 font-mono">
                          {row.nis}
                          <span className="block text-slate-500">{row.nisn ?? '-'}</span>
                        </td>
                        <td className="px-2 py-2">
                          {row.full_name || '-'}
                          {row.errors.length > 0 && (
                            <span className="block text-rose-600">{row.errors.join('; ')}</span>
                          )}
                          {row.warnings.length > 0 && (
                            <span className="block text-amber-600">{row.warnings.join('; ')}</span>
                          )}
                        </td>
                        <td className="px-2 py-2">{row.className || '-'}</td>
                        <td className="px-2 py-2">
                          <Badge
                            tone={
                              row.action === 'insert'
                                ? 'success'
                                : row.action === 'update'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {row.action === 'insert' ? 'Baru' : row.action === 'update' ? 'Ubah' : 'Lewati'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {importPreview.rows.length > 50 && (
                <p className="mt-1 text-xs text-slate-500">
                  Menampilkan 50 baris pertama dari {importPreview.rows.length} baris.
                </p>
              )}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={closeImport} disabled={importBusy}>Tutup</Button>
            <Button
              type="button"
              onClick={saveImport}
              loading={importBusy}
              disabled={studentWriteRows(importPreview).length === 0}
            >
              Simpan {studentWriteRows(importPreview).length || ''} siswa
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={historyStudent !== null} title={`Riwayat siswa — ${historyStudent?.full_name ?? ''}`} onClose={() => setHistoryStudentId(null)}>
        {historyStudent && (
          <div className="space-y-4">
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p><span className="text-slate-500">NIS:</span> {historyStudent.nis ?? '-'}</p>
              <p><span className="text-slate-500">NISN:</span> {historyStudent.nisn ?? '-'}</p>
              <p><span className="text-slate-500">Nama:</span> {historyStudent.full_name}</p>
              <p><span className="text-slate-500">Kelas:</span> {data?.classes.find((item) => item.id === historyStudent.class_id)?.name ?? '-'}</p>
            </div>
            <div>
              <p className="text-sm font-bold text-slate-800">Prestasi siswa</p>
              {(data?.achievements ?? []).filter((item) => item.student_id === historyStudent.id).length === 0 ? (
                <p className="mt-1 text-sm text-slate-500">
                  Belum ada prestasi tersimpan. Tambahkan melalui halaman Sertifikat.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {(data?.achievements ?? [])
                    .filter((item) => item.student_id === historyStudent.id)
                    .map((achievement) => (
                      <li key={achievement.id} className="rounded-xl bg-brand-50/70 px-3 py-2 ring-1 ring-brand-100">
                        <p className="text-sm font-semibold text-slate-800">{achievement.title}</p>
                        <p className="text-xs text-slate-500">
                          {achievement.issuer || 'Lembaga'} · {achievement.level} · {formatDisplayDate(achievement.achieved_on)}
                          {achievement.description ? ` — ${achievement.description}` : ''}
                        </p>
                      </li>
                    ))}
                </ul>
              )}
            </div>
            {historyRecords.loading ? (
              <LoadingState />
            ) : historyRecords.error ? (
              <ErrorBanner message={historyRecords.error} />
            ) : (historyRecords.data ?? []).length === 0 ? (
              <EmptyState
                title="Belum ada catatan presensi"
                description="Riwayat akan muncul setelah ada pemeriksaan/check-in untuk siswa ini."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Waktu</th>
                      <th className="py-2">Sesi</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Sumber</th>
                      <th className="py-2">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(historyRecords.data ?? []).map((record) => (
                      <tr key={record.id}>
                        <td className="py-2 whitespace-nowrap text-slate-600">{formatDateTimeJakarta(record.recorded_at)}</td>
                        <td className="py-2">{sessionLabel(record.session_type)}</td>
                        <td className="py-2">
                          <Badge tone={record.status === 'late' ? 'warning' : 'success'}>{statusLabel(record.status)}</Badge>
                        </td>
                        <td className="py-2">{record.source}</td>
                        <td className="py-2 text-slate-600">{record.notes ?? '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
