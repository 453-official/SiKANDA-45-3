import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  LoadingState,
  Modal,
  SelectInput,
  StorageBar, SummaryRows, SummaryPanel,
  TextInput,
  TextareaInput
} from './ui';
import {
  createActivityAgenda,
  deleteActivityAgenda,
  getActivityAgenda,
  getSubjects,
  updateActivityAgenda
} from '../lib/api';
import {
  affectedSubjectIds,
  agendaOverlaps,
  agendaTimeLabel,
  groupAgendaByDate,
  timeToMinutes
} from '../lib/activityAgenda';
import { errorMessage } from '../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../lib/time';
import type { Activity, ActivityAgenda, Subject } from '../lib/types';
import {
  ActivityAdminPrintSheet,
  type ActivityAdminIdentity,
  type AdminPrintRequest
} from './ActivityAdminPrintSheet';

interface AgendaFormState {
  id: string | null;
  agendaDate: string;
  startTime: string;
  endTime: string;
  title: string;
  pic: string;
  subjectId: string;
  note: string;
}

/** Jadwal/agenda kegiatan: tanggal, jam, penanggung jawab, dan mata pelajaran terkait. */
export function ActivityAgendaPanel({
  activity,
  identity
}: {
  activity: Activity;
  identity: ActivityAdminIdentity;
}) {
  const [items, setItems] = useState<ActivityAgenda[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<AgendaFormState | null>(null);
  const [printing, setPrinting] = useState<AdminPrintRequest | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([getActivityAgenda(activity.id), getSubjects()])
      .then(([agendaRows, subjectRows]) => {
        if (cancelled) return;
        setItems(agendaRows);
        setSubjects(subjectRows);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activity.id, tick]);

  const sections = useMemo(() => groupAgendaByDate(items), [items]);
  const overlaps = useMemo(() => agendaOverlaps(items), [items]);
  const overlappedIds = useMemo(() => new Set(overlaps.flatMap(([a, b]) => [a.id, b.id])), [overlaps]);
  const subjectIds = useMemo(() => affectedSubjectIds(items), [items]);
  const subjectName = (id: string | null): string =>
    id ? (subjects.find((item) => item.id === id)?.name ?? 'Mapel') : '';

  const openNew = () =>
    setForm({
      id: null,
      agendaDate: activity.start_date ?? todayInJakarta(),
      startTime: '08:00',
      endTime: '10:00',
      title: '',
      pic: '',
      subjectId: '',
      note: ''
    });

  const openEdit = (item: ActivityAgenda) =>
    setForm({
      id: item.id,
      agendaDate: item.agenda_date,
      startTime: item.start_time,
      endTime: item.end_time,
      title: item.title,
      pic: item.pic,
      subjectId: item.subject_id ?? '',
      note: item.note
    });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const title = form.title.trim();
    if (!title) {
      setError('Nama agenda wajib diisi.');
      return;
    }
    const start = timeToMinutes(form.startTime);
    const end = timeToMinutes(form.endTime);
    if (start !== null && end !== null && end < start) {
      setError('Jam selesai tidak boleh lebih awal dari jam mulai.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      agendaDate: form.agendaDate,
      startTime: form.startTime,
      endTime: form.endTime,
      title,
      pic: form.pic.trim(),
      subjectId: form.subjectId || null,
      note: form.note.trim()
    };
    try {
      if (form.id) await updateActivityAgenda(form.id, payload);
      else await createActivityAgenda({ activityId: activity.id, ...payload });
      setForm(null);
      setTick((value) => value + 1);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: ActivityAgenda) => {
    if (!window.confirm(`Hapus agenda "${item.title}"?`)) return;
    setError(null);
    try {
      await deleteActivityAgenda(item.id);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const print = () => {
    let counter = 0;
    setPrinting({
      title: 'JADWAL / AGENDA KEGIATAN',
      headers: ['No', 'Tanggal', 'Waktu', 'Kegiatan', 'Penanggung Jawab', 'Mapel'],
      rows: sections.flatMap((section) =>
        section.items.map((item) => {
          counter += 1;
          return [
            counter,
            formatDisplayDate(section.date),
            agendaTimeLabel(item),
            item.title,
            item.pic,
            subjectName(item.subject_id)
          ];
        })
      )
    });
    window.setTimeout(() => window.print(), 120);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Jadwal & Agenda</h2>
          <p className="mt-1 text-sm text-slate-500">
            Rangkaian acara kegiatan beserta waktu, penanggung jawab, dan mata pelajaran terkait.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={openNew}>
            <Plus className="h-4 w-4" /> Tambah agenda
          </Button>
          <Button variant="secondary" onClick={print} disabled={items.length === 0}>
            <Printer className="h-4 w-4" /> Cetak jadwal
          </Button>
        </div>
      </div>

        <SummaryPanel>
          <StorageBar
            label="Waktu agenda"
            segments={
              [
              { label: 'Aman', value: Math.max(0, items.length - overlappedIds.size), color: '#1e4fd6' },
              { label: 'Tabrakan', value: overlappedIds.size, color: '#dc2626' },
              ]
            }
          />
          <SummaryRows
            rows={
              [
              { label: 'Hari kegiatan', value: sections.length },
              { label: 'Mapel terdampak', value: subjectIds.length },
              ]
            }
          />
        </SummaryPanel>

      <ErrorBanner message={error} />

      {overlaps.length > 0 && (
        <div className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200 ring-inset">
          <strong className="block">Ada agenda yang waktunya bertabrakan:</strong>
          <ul className="mt-1 list-disc pl-4">
            {overlaps.slice(0, 4).map(([a, b]) => (
              <li key={`${a.id}-${b.id}`}>
                {formatDisplayDate(a.agenda_date)} · {a.title} ({agendaTimeLabel(a)}) dengan {b.title} ({agendaTimeLabel(b)})
              </li>
            ))}
          </ul>
        </div>
      )}

      {subjectIds.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500">Mata pelajaran terdampak:</span>
          {subjectIds.map((id) => (
            <Badge key={id} tone="info">{subjectName(id)}</Badge>
          ))}
        </div>
      )}

      <div className="mt-3 space-y-3">
        {loading ? (
          <LoadingState label="Memuat agenda…" />
        ) : items.length === 0 ? (
          <EmptyState
            title="Belum ada agenda"
            description="Tambahkan rangkaian acara agar jadwal kegiatan dan mata pelajaran terdampak tercatat."
          />
        ) : (
          sections.map((section) => (
            <div key={section.date} className="overflow-hidden rounded-2xl border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-50 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800">
                  <CalendarDays className="h-4 w-4" aria-hidden /> {formatDisplayDate(section.date)}
                </span>
                <span className="text-[11px] font-semibold text-slate-500">{section.items.length} agenda</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {section.items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{item.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <Badge tone="info">{agendaTimeLabel(item)}</Badge>
                        {item.pic && <span>PJ: {item.pic}</span>}
                        {item.subject_id && <Badge tone="warning">{subjectName(item.subject_id)}</Badge>}
                      </p>
                      {item.note && <p className="mt-0.5 text-[11px] text-slate-500">{item.note}</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Ubah ${item.title}`}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                        onClick={() => openEdit(item)}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus ${item.title}`}
                        className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                        onClick={() => void remove(item)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>

      <Modal title={form?.id ? 'Ubah agenda' : 'Tambah agenda'} open={form !== null} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-3">
            <Field label="Nama kegiatan / agenda">
              <TextInput
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="Contoh: Pembukaan LDKS"
                autoFocus
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tanggal">
                <TextInput type="date" value={form.agendaDate} onChange={(event) => setForm({ ...form, agendaDate: event.target.value })} />
              </Field>
              <Field label="Mata pelajaran (opsional)">
                <SelectInput value={form.subjectId} onChange={(event) => setForm({ ...form, subjectId: event.target.value })}>
                  <option value="">Tidak terkait mapel</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>{subject.name}</option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Jam mulai">
                <TextInput type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} />
              </Field>
              <Field label="Jam selesai">
                <TextInput type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} />
              </Field>
            </div>
            <Field label="Penanggung jawab (opsional)">
              <TextInput value={form.pic} onChange={(event) => setForm({ ...form, pic: event.target.value })} placeholder="Nama / seksi" />
            </Field>
            <Field label="Catatan (opsional)">
              <TextareaInput rows={2} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ActivityAdminPrintSheet
        open={printing !== null}
        request={printing}
        activityName={activity.name}
        activityCode={activity.code}
        identity={identity}
      />
    </Card>
  );
}
