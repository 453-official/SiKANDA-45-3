import { useMemo, useRef, useState } from 'react';
import { CalendarDays, CloudDownload, FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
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
  TextInput,
  TextareaInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { useAuth } from '../../hooks/useAuth';
import { getAcademicYears } from '../../lib/api';
import {
  diffCalendarItems,
  mapCalendarToAcademicYear,
  parseCalendarFeed,
  type CalendarDiffItem,
  type CalendarFeedItem
} from '../../lib/educationCalendar';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import type { AcademicYear, EducationCalendarRow } from '../../lib/types';

interface CalendarForm {
  id: string | null;
  title: string;
  startDate: string;
  endDate: string;
  description: string;
  publishStatus: 'draft' | 'published';
}

interface DraftItem extends CalendarDiffItem {
  existingId: string | null;
  inRange: boolean;
  selected: boolean;
}

const emptyForm = (): CalendarForm => ({
  id: null,
  title: '',
  startDate: todayInJakarta(),
  endDate: '',
  description: '',
  publishStatus: 'draft'
});

const STATE_LABEL: Record<CalendarDiffItem['state'], string> = { new: 'Baru', changed: 'Berubah', same: 'Sudah ada' };

export function EducationCalendarPage() {
  const { profile } = useAuth();
  const canWrite = useAdminModuleWrite('kalender');
  const { data, loading, error, reload } = useAsyncData(async () => {
    const client = requireSupabase();
    const [calendar, years] = await Promise.all([
      client.from('education_calendar').select('*').order('start_date', { ascending: true }),
      getAcademicYears()
    ]);
    if (calendar.error) throw new Error(calendar.error.message);
    return { rows: (calendar.data ?? []) as EducationCalendarRow[], years };
  }, []);
  const activeYear: AcademicYear | null = data?.years.find((year) => year.is_active) ?? null;

  const [form, setForm] = useState<CalendarForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'draft' | 'published'>('all');
  const [filterYear, setFilterYear] = useState('all');

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [draft, setDraft] = useState<DraftItem[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(() => data?.rows ?? [], [data?.rows]);
  const visible = useMemo(
    () =>
      rows.filter(
        (row) =>
          (filterStatus === 'all' || row.publish_status === filterStatus) &&
          (filterYear === 'all' || (filterYear === 'none' ? !row.academic_year_id : row.academic_year_id === filterYear))
      ),
    [rows, filterStatus, filterYear]
  );
  const publishedCount = rows.filter((row) => row.publish_status === 'published').length;

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setFormError(null);
    try {
      const client = requireSupabase();
      const payload = {
        title: form.title.trim(),
        start_date: form.startDate,
        end_date: form.endDate || null,
        description: form.description.trim(),
        publish_status: form.publishStatus,
        academic_year_id: activeYear?.id ?? null,
        owner_category: profile?.staff_category ?? 'admin'
      };
      if (!payload.title) throw new Error('Judul agenda wajib diisi.');
      if (!payload.start_date) throw new Error('Tanggal mulai wajib diisi.');
      const result = form.id
        ? await client.from('education_calendar').update(payload).eq('id', form.id)
        : await client.from('education_calendar').insert({ ...payload, source: 'manual', source_url: '', external_key: '', created_by: profile?.id ?? null });
      if (result.error) throw new Error(result.error.message);
      setForm(null);
      reload();
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (row: EducationCalendarRow) => {
    setActionError(null);
    const next = row.publish_status === 'published' ? 'draft' : 'published';
    const { error: updateError } = await requireSupabase()
      .from('education_calendar')
      .update({ publish_status: next })
      .eq('id', row.id);
    if (updateError) setActionError(updateError.message);
    else reload();
  };

  const remove = async (row: EducationCalendarRow) => {
    if (!window.confirm(`Hapus agenda "${row.title}"?`)) return;
    setActionError(null);
    const { error: deleteError } = await requireSupabase().from('education_calendar').delete().eq('id', row.id);
    if (deleteError) setActionError(deleteError.message);
    else reload();
  };

  /** Susun draf perbandingan (baru/berubah/sudah ada) dari hasil tarikan atau tempelan. */
  const openDraft = (items: CalendarFeedItem[]) => {
    if (!items.length) {
      setImportError('Tidak ada agenda yang terbaca. Periksa isi sumber atau berkas.');
      return;
    }
    const existing = rows.map((row) => ({
      externalKey: row.external_key,
      title: row.title,
      startDate: row.start_date,
      endDate: row.end_date
    }));
    const byKey = new Map(rows.map((row) => [row.external_key, row.id]));
    const year = activeYear ? { start_date: activeYear.start_date, end_date: activeYear.end_date } : null;
    const diff = diffCalendarItems(
      existing.filter((item) => item.externalKey),
      items
    );
    setDraft(
      diff.map((item) => ({
        ...item,
        existingId: byKey.get(item.externalKey) ?? null,
        inRange: mapCalendarToAcademicYear(item, year).inRange,
        selected: item.state !== 'same' && mapCalendarToAcademicYear(item, year).inRange
      }))
    );
    setImportError(null);
  };

  const updateOnline = async () => {
    setImportOpen(true);
    setDraft(null);
    setImportError(null);
    setImportBusy(true);
    try {
      const client = requireSupabase();
      const { data: response, error: invokeError } = await client.functions.invoke('online-sources', {
        body: { module: 'kalender' }
      });
      if (invokeError) throw new Error(invokeError.message || 'Fungsi pembaruan online tidak dapat dihubungi.');
      const sources = (response?.sources ?? []) as Array<{ label?: string; url?: string; format?: string; text?: string; error?: string }>;
      if (!sources.length) throw new Error(response?.note ?? 'Belum ada sumber online aktif. Administrator dapat menambahkannya.');
      const items = sources.flatMap((source) =>
        source.text ? parseCalendarFeed(source.text, (source.format as 'auto') ?? 'auto', source.label ?? source.url ?? '', source.url ?? '') : []
      );
      const failures = sources.filter((source) => source.error).map((source) => `${source.label || source.url}: ${source.error}`);
      if (!items.length) throw new Error(failures[0] ?? 'Tidak ada agenda terbaca dari sumber.');
      openDraft(items);
      if (failures.length) setImportError(failures.join('\n'));
    } catch (caught) {
      setImportError(errorMessage(caught));
    } finally {
      setImportBusy(false);
    }
  };

  const readFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    openDraft(parseCalendarFeed(text, 'auto', `manual:${file.name}`, ''));
  };

  const applyDraft = async () => {
    const chosen = (draft ?? []).filter((item) => item.selected);
    if (!chosen.length) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const client = requireSupabase();
      for (const item of chosen) {
        if (item.existingId) {
          const { error: updateError } = await client
            .from('education_calendar')
            .update({
              title: item.title,
              start_date: item.startDate,
              end_date: item.endDate,
              description: item.description,
              source_url: item.sourceUrl
            })
            .eq('id', item.existingId);
          if (updateError) throw new Error(updateError.message);
        } else {
          const { error: insertError } = await client.from('education_calendar').insert({
            title: item.title,
            start_date: item.startDate,
            end_date: item.endDate,
            description: item.description,
            source: item.source,
            source_url: item.sourceUrl,
            external_key: item.externalKey,
            publish_status: 'draft',
            academic_year_id: item.inRange ? activeYear?.id ?? null : null,
            owner_category: profile?.staff_category ?? 'admin',
            created_by: profile?.id ?? null
          });
          if (insertError) throw new Error(insertError.message);
        }
      }
      setImportOpen(false);
      setDraft(null);
      setImportText('');
      reload();
    } catch (caught) {
      setImportError(errorMessage(caught));
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Kalender Pendidikan"
        subtitle={`Agenda tahun ajaran aktif${activeYear ? `: ${activeYear.name}` : ' (belum ada tahun ajaran aktif)'}. Draf perlu diperiksa sebelum diterbitkan.`}
        action={
          canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void updateOnline()} loading={importBusy}>
                <CloudDownload className="h-4 w-4" aria-hidden /> Update Online
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setImportOpen(true);
                  setDraft(null);
                  setImportError(null);
                }}
              >
                <FileUp className="h-4 w-4" aria-hidden /> Impor berkas
              </Button>
              <Button onClick={() => { setFormError(null); setForm(emptyForm()); }}>
                <Plus className="h-4 w-4" aria-hidden /> Tambah agenda
              </Button>
            </div>
          ) : undefined
        }
      />

        <SummaryPanel>
          <StorageBar
            label="Agenda kalender"
            segments={
              [
              { label: 'Terbit', value: publishedCount, color: '#1e4fd6' },
              { label: 'Draf', value: Math.max(0, rows.length - publishedCount), color: '#94a3b8' },
              ]
            }
          />
          <SummaryRows
            rows={
              [
              { label: 'Total agenda', value: rows.length },
              ]
            }
          />
        </SummaryPanel>

      <ErrorBanner message={error} />
      <ErrorBanner message={actionError} />
      {loading && <LoadingState />}
      {!loading && data && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SelectInput value={filterStatus} onChange={(event) => setFilterStatus(event.target.value as typeof filterStatus)} className="w-auto">
              <option value="all">Semua status</option>
              <option value="published">Terbit</option>
              <option value="draft">Draf</option>
            </SelectInput>
            <SelectInput value={filterYear} onChange={(event) => setFilterYear(event.target.value)} className="w-auto">
              <option value="all">Semua tahun ajaran</option>
              <option value="none">Tanpa tahun ajaran</option>
              {data.years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name} {year.is_active ? '(aktif)' : ''}
                </option>
              ))}
            </SelectInput>
          </div>
          {visible.length === 0 ? (
            <EmptyState
              title="Belum ada agenda"
              description="Tambah agenda manual, impor berkas ICS/JSON/CSV, atau perbarui dari sumber online."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map((row) => (
                <li key={row.id} className="flex flex-wrap items-start gap-2 py-3">
                  <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700" aria-hidden>
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-800">{row.title}</span>
                      <Badge tone={row.publish_status === 'published' ? 'success' : 'warning'}>
                        {row.publish_status === 'published' ? 'Terbit' : 'Draf'}
                      </Badge>
                      {row.end_date && row.end_date !== row.start_date && (
                        <span className="text-[11px] text-slate-500">s.d. {formatDisplayDate(row.end_date)}</span>
                      )}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {formatDisplayDate(row.start_date)}
                      {row.source ? ` · ${row.source}` : ''}
                      {row.academic_year_id ? '' : ' · di luar tahun ajaran'}
                    </span>
                    {row.description && <span className="mt-0.5 block text-xs text-slate-600">{row.description}</span>}
                  </span>
                  {canWrite && (
                    <span className="flex shrink-0 gap-1">
                      <Button variant="secondary" onClick={() => void togglePublish(row)}>
                        {row.publish_status === 'published' ? 'Jadikan draf' : 'Terbitkan'}
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`Ubah ${row.title}`}
                        onClick={() => {
                          setFormError(null);
                          setForm({
                            id: row.id,
                            title: row.title,
                            startDate: row.start_date,
                            endDate: row.end_date ?? '',
                            description: row.description,
                            publishStatus: row.publish_status
                          });
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" className="text-rose-700" aria-label={`Hapus ${row.title}`} onClick={() => void remove(row)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Modal open={form !== null} title={form?.id ? 'Ubah agenda' : 'Tambah agenda'} onClose={() => setForm(null)}>
        {form && (
          <div className="space-y-3">
            <Field label="Judul agenda *">
              <TextInput value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="MPLS, Ujian SAS, Libur Semester…" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tanggal mulai *">
                <TextInput type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
              </Field>
              <Field label="Tanggal selesai">
                <TextInput type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} />
              </Field>
            </div>
            <Field label="Keterangan">
              <TextareaInput rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </Field>
            <Field label="Status">
              <SelectInput value={form.publishStatus} onChange={(event) => setForm({ ...form, publishStatus: event.target.value as CalendarForm['publishStatus'] })}>
                <option value="draft">Draf (belum tampil sebagai terbit)</option>
                <option value="published">Terbit</option>
              </SelectInput>
            </Field>
            {formError && <p className="text-sm text-rose-600">{formError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setForm(null)}>Batal</Button>
              <Button loading={busy} onClick={() => void save()}>Simpan</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={importOpen} title="Impor / perbarui kalender" onClose={() => setImportOpen(false)}>
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Hasil tarikan tidak langsung diterbitkan: semua impor disimpan sebagai draf setelah Anda memeriksa perbandingannya.
            {activeYear ? ` Tanggal dipetakan ke tahun ajaran aktif ${activeYear.name}.` : ' Belum ada tahun ajaran aktif, tanggal tidak dipetakan.'}
          </p>
          {!draft && (
            <>
              <Field label="Tempel isi sumber (ICS/JSON/CSV/RSS)">
                <TextareaInput
                  rows={8}
                  value={importText}
                  onChange={(event) => setImportText(event.target.value)}
                  placeholder={'BEGIN:VCALENDAR… atau [{"title":"…","start":"2026-07-13"}]'}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                  <FileUp className="h-4 w-4" aria-hidden /> Pilih berkas
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".ics,.json,.csv,.txt,.rss,.xml"
                  className="hidden"
                  aria-label="Pilih berkas kalender"
                  onChange={(event) => void readFile(event.target.files?.[0] ?? null)}
                />
                <Button disabled={!importText.trim()} onClick={() => openDraft(parseCalendarFeed(importText, 'auto', 'manual', ''))}>
                  Periksa perbandingan
                </Button>
              </div>
            </>
          )}
          {importBusy && <LoadingState label="Mengambil sumber…" />}
          {draft && (
            <>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge tone="info">Baru {draft.filter((item) => item.state === 'new').length}</Badge>
                <Badge tone="warning">Berubah {draft.filter((item) => item.state === 'changed').length}</Badge>
                <Badge tone="neutral">Sudah ada {draft.filter((item) => item.state === 'same').length}</Badge>
                <Badge tone="danger">Di luar tahun ajaran {draft.filter((item) => !item.inRange).length}</Badge>
              </div>
              <ul className="max-h-72 space-y-1.5 overflow-y-auto text-sm">
                {draft.map((item, index) => (
                  <li key={`${item.externalKey}-${index}`} className="flex items-start gap-2 rounded-xl bg-slate-50 px-2.5 py-2">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-brand-700"
                      checked={item.selected}
                      aria-label={`Terapkan ${item.title}`}
                      onChange={(event) =>
                        setDraft((prev) => (prev ? prev.map((row, i) => (i === index ? { ...row, selected: event.target.checked } : row)) : prev))
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-800">{item.title}</span>
                        <Badge tone={item.state === 'new' ? 'info' : item.state === 'changed' ? 'warning' : 'neutral'}>
                          {STATE_LABEL[item.state]}
                        </Badge>
                        {!item.inRange && <Badge tone="danger">Di luar tahun ajaran</Badge>}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {formatDisplayDate(item.startDate)}
                        {item.endDate ? ` s.d. ${formatDisplayDate(item.endDate)}` : ''}
                        {item.changes.length ? ` · berubah: ${item.changes.join(', ')}` : ''}
                      </span>
                      {item.description && <span className="block text-xs text-slate-500">{item.description}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {importError && <p className="whitespace-pre-line text-xs text-amber-700">{importError}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => setDraft(null)}>Periksa ulang</Button>
                <Button loading={importBusy} disabled={(draft ?? []).every((item) => !item.selected)} onClick={() => void applyDraft()}>
                  Terapkan {draft.filter((item) => item.selected).length} agenda sebagai draf
                </Button>
              </div>
            </>
          )}
          {!draft && importError && <p className="whitespace-pre-line text-xs text-rose-600">{importError}</p>}
        </div>
      </Modal>
    </>
  );
}
