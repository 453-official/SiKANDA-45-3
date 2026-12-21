import { useState, type FormEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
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
import { getAcademicYears, getClasses, getTeachers } from '../../lib/api';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import type { ClassRow } from '../../lib/types';
import { classNameError } from '../../lib/validation';

interface FormState {
  id: string | null;
  name: string;
  academic_year_id: string;
  homeroom_teacher_id: string;
}

const emptyForm: FormState = { id: null, name: '', academic_year_id: '', homeroom_teacher_id: '' };

export function ClassesPage() {
  const { data, loading, error, reload } = useAsyncData(async () => {
    const [classes, years, teachers] = await Promise.all([
      getClasses(),
      getAcademicYears(),
      getTeachers()
    ]);
    return { classes, years, teachers };
  }, []);
  const canWrite = useAdminModuleWrite('data');
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openForm = (item?: ClassRow) => {
    setFormError(null);
    setForm(
      item
        ? {
            id: item.id,
            name: item.name,
            academic_year_id: item.academic_year_id,
            homeroom_teacher_id: item.homeroom_teacher_id ?? ''
          }
        : { ...emptyForm, academic_year_id: data?.years.find((year) => year.is_active)?.id ?? '' }
    );
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    const invalid = classNameError(form.name);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    if (!form.academic_year_id) {
      setFormError('Tahun pelajaran wajib dipilih.');
      return;
    }
    setBusy(true);
    setFormError(null);
    const payload = {
      name: form.name.trim().toUpperCase(),
      academic_year_id: form.academic_year_id,
      homeroom_teacher_id: form.homeroom_teacher_id || null
    };
    try {
      const client = requireSupabase();
      const result = form.id
        ? await client.from('classes').update(payload).eq('id', form.id)
        : await client.from('classes').insert(payload);
      if (result.error) throw new Error(errorMessage(result.error));
      setForm(null);
      reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Data Kelas"
        subtitle="Kelas dihubungkan ke tahun pelajaran dan wali kelas."
        action={canWrite ? <Button onClick={() => openForm()}><Plus className="h-4 w-4" /> Tambah kelas</Button> : undefined}
      />
      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && <LoadingState />}
      {!loading && !error && data && (
        <Card>
          {data.classes.length === 0 ? (
            <EmptyState title="Belum ada data kelas" description="Isi tahun pelajaran terlebih dahulu, lalu tambah kelas." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Kelas</th>
                    <th className="py-2">Tahun pelajaran</th>
                    <th className="py-2">Wali kelas</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.classes.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 font-medium">
                        {item.name} <Badge>Tingkat {item.grade_level}</Badge>
                      </td>
                      <td className="py-2">{data.years.find((year) => year.id === item.academic_year_id)?.name ?? '-'}</td>
                      <td className="py-2">{data.teachers.find((teacher) => teacher.id === item.homeroom_teacher_id)?.full_name ?? '-'}</td>
                      <td className="py-2 text-right">
                        {canWrite && (
                          <Button variant="ghost" onClick={() => openForm(item)}><Pencil className="h-4 w-4" /> Ubah</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal open={form !== null} title={form?.id ? 'Ubah kelas' : 'Tambah kelas'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4" noValidate>
            <ErrorBanner message={formError} />
            <Field label="Nama kelas" hint="Contoh: 7A, 8B, 9">
              <TextInput value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </Field>
            <Field label="Tahun pelajaran">
              <SelectInput value={form.academic_year_id} onChange={(event) => setForm({ ...form, academic_year_id: event.target.value })} required>
                <option value="">Pilih tahun pelajaran</option>
                {data?.years.map((year) => (
                  <option key={year.id} value={year.id}>{year.name} — Semester {year.semester}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Wali kelas">
              <SelectInput value={form.homeroom_teacher_id} onChange={(event) => setForm({ ...form, homeroom_teacher_id: event.target.value })}>
                <option value="">Belum ditentukan</option>
                {data?.teachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>
                ))}
              </SelectInput>
            </Field>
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
