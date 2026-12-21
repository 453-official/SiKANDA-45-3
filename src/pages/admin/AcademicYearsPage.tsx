import { useState, type FormEvent } from 'react';
import { CheckCircle2, Pencil, Plus } from 'lucide-react';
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
  TextInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { getAcademicYears } from '../../lib/api';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { academicYearDbPayload } from '../../lib/sharedDb';
import type { AcademicYear } from '../../lib/types';
import { formatDisplayDate } from '../../lib/time';
import { academicYearNameError } from '../../lib/validation';

interface FormState {
  id: string | null;
  name: string;
  semester: string;
  start_date: string;
  end_date: string;
}

const emptyForm: FormState = { id: null, name: '', semester: '1', start_date: '', end_date: '' };

export function AcademicYearsPage() {
  const { data, loading, error, reload } = useAsyncData(() => getAcademicYears(), []);
  const canWrite = useAdminModuleWrite('data');
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openForm = (item?: AcademicYear) => {
    setFormError(null);
    setForm(
      item
        ? {
            id: item.id,
            name: item.name,
            semester: String(item.semester),
            start_date: item.start_date,
            end_date: item.end_date
          }
        : { ...emptyForm }
    );
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    const invalid = academicYearNameError(form.name);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    if (!form.start_date || !form.end_date || form.start_date >= form.end_date) {
      setFormError('Periksa tanggal mulai dan akhir tahun pelajaran.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const client = requireSupabase();
      const payload = await academicYearDbPayload({
        name: form.name.trim(),
        semester: Number(form.semester),
        start_date: form.start_date,
        end_date: form.end_date
      });
      const result = form.id
        ? await client.from('academic_years').update(payload).eq('id', form.id)
        : await client.from('academic_years').insert(payload);
      if (result.error) throw new Error(errorMessage(result.error));
      setForm(null);
      reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const activate = async (id: string) => {
    setFormError(null);
    const client = requireSupabase();
    // Partial unique index hanya mengizinkan satu tahun aktif: kosongkan dulu.
    const clear = await client.from('academic_years').update({ is_active: false }).eq('is_active', true);
    if (clear.error) {
      setFormError(errorMessage(clear.error));
      return;
    }
    const set = await client.from('academic_years').update({ is_active: true }).eq('id', id);
    if (set.error) {
      setFormError(errorMessage(set.error));
      return;
    }
    reload();
  };

  return (
    <>
      <PageHeader
        title="Tahun Pelajaran"
        subtitle="Hanya satu tahun pelajaran yang dapat aktif pada satu waktu."
        action={canWrite ? <Button onClick={() => openForm()}><Plus className="h-4 w-4" /> Tambah tahun</Button> : undefined}
      />
      {error && <ErrorState message={error} onRetry={reload} />}
      <ErrorBanner message={formError} />
      {loading && <LoadingState />}
      {!loading && !error && (
        <Card>
          {!data || data.length === 0 ? (
            <EmptyState title="Belum ada tahun pelajaran" description="Tambahkan tahun pelajaran untuk mengaktifkan data kelas." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Tahun</th>
                    <th className="py-2">Semester</th>
                    <th className="py-2">Periode</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 font-medium">{item.name}</td>
                      <td className="py-2">{item.semester}</td>
                      <td className="py-2">{formatDisplayDate(item.start_date)} s.d. {formatDisplayDate(item.end_date)}</td>
                      <td className="py-2">
                        {item.is_active ? <Badge tone="success">Aktif</Badge> : <Badge>Nonaktif</Badge>}
                      </td>
                      <td className="py-2 text-right">
                        <div className="flex justify-end gap-1">
                          {canWrite && !item.is_active && (
                            <Button variant="ghost" onClick={() => activate(item.id)}>
                              <CheckCircle2 className="h-4 w-4" /> Aktifkan
                            </Button>
                          )}
                          {canWrite && (
                            <Button variant="ghost" onClick={() => openForm(item)}>
                              <Pencil className="h-4 w-4" /> Ubah
                            </Button>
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

      <Modal open={form !== null} title={form?.id ? 'Ubah tahun pelajaran' : 'Tambah tahun pelajaran'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4" noValidate>
            <ErrorBanner message={formError} />
            <Field label="Nama tahun pelajaran" hint="Contoh: 2026/2027">
              <TextInput value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </Field>
            <Field label="Semester">
              <SelectInput value={form.semester} onChange={(event) => setForm({ ...form, semester: event.target.value })}>
                <option value="1">Ganjil (1)</option>
                <option value="2">Genap (2)</option>
              </SelectInput>
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Tanggal mulai">
                <TextInput type="date" value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} required />
              </Field>
              <Field label="Tanggal akhir">
                <TextInput type="date" value={form.end_date} onChange={(event) => setForm({ ...form, end_date: event.target.value })} required />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" loading={busy} disabled={!canWrite}>Simpan</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
