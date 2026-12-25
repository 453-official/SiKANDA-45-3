import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Download, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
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
  TextInput
} from './ui';
import {
  createActivityBudgetItem,
  deleteActivityBudgetItem,
  getActivityBudgetItems,
  updateActivityBudgetItem
} from '../lib/api';
import {
  BUDGET_SECTIONS,
  BUDGET_SOURCES,
  budgetAmount,
  budgetExcelRows,
  budgetItemsFromRows,
  formatRupiah,
  parseBudgetText,
  summarizeBudget
} from '../lib/activityBudget';
import { errorMessage } from '../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../lib/time';
import { schoolLevelLabel } from '../lib/siasDocuments';
import type { Activity, ActivityBudgetItem } from '../lib/types';

interface BudgetFormState {
  id: string | null;
  section: string;
  name: string;
  volume: string;
  unit: string;
  unitPrice: string;
  realized: string;
  source: string;
  note: string;
}

const emptyBudgetForm = (): BudgetFormState => ({
  id: null,
  section: BUDGET_SECTIONS[0],
  name: '',
  volume: '1',
  unit: '',
  unitPrice: '',
  realized: '',
  source: BUDGET_SOURCES[0],
  note: ''
});

export interface ActivityBudgetIdentity {
  schoolName: string;
  foundationName: string;
  address: string;
  principalName: string;
  logoUrl: string | null;
}

/** RAB kegiatan: tambah/ubah item, rekap rencana-realisasi, ekspor Excel, dan cetak. */
export function ActivityBudgetPanel({
  activity,
  identity
}: {
  activity: Activity;
  identity: ActivityBudgetIdentity;
}) {
  const [items, setItems] = useState<ActivityBudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<BudgetFormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getActivityBudgetItems(activity.id)
      .then((rows) => {
        if (!cancelled) setItems(rows);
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

  useEffect(() => {
    const clear = () => setPrinting(false);
    window.addEventListener('afterprint', clear);
    return () => window.removeEventListener('afterprint', clear);
  }, []);

  const summary = useMemo(() => summarizeBudget(budgetItemsFromRows(items)), [items]);
  const queryText = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (sectionFilter && item.section !== sectionFilter) return false;
    if (sourceFilter && item.source !== sourceFilter) return false;
    if (!queryText) return true;
    return `${item.name} ${item.section} ${item.source} ${item.note}`.toLowerCase().includes(queryText);
  });

  const openEdit = (item: ActivityBudgetItem) => {
    setForm({
      id: item.id,
      section: item.section,
      name: item.name,
      volume: String(item.volume),
      unit: item.unit,
      unitPrice: String(item.unit_price),
      realized: String(item.realized),
      source: item.source,
      note: item.note
    });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const name = form.name.trim();
    if (!name) {
      setError('Uraian kebutuhan wajib diisi.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      section: form.section,
      name,
      volume: Number(form.volume.replace(',', '.')) || 0,
      unit: form.unit.trim(),
      unitPrice: parseBudgetText(form.unitPrice),
      realized: parseBudgetText(form.realized),
      source: form.source,
      note: form.note.trim()
    };
    try {
      if (form.id) await updateActivityBudgetItem(form.id, payload);
      else await createActivityBudgetItem({ activityId: activity.id, ...payload });
      setForm(null);
      setTick((value) => value + 1);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: ActivityBudgetItem) => {
    if (!window.confirm(`Hapus "${item.name}" dari RAB?`)) return;
    setError(null);
    try {
      await deleteActivityBudgetItem(item.id);
      setTick((value) => value + 1);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const exportExcel = async () => {
    setError(null);
    try {
      const XLSX = await import('xlsx');
      const worksheet = XLSX.utils.aoa_to_sheet(
        budgetExcelRows(
          filtered.map((item) => ({
            section: item.section,
            source: item.source,
            volume: Number(item.volume),
            unitPrice: Number(item.unit_price),
            realized: Number(item.realized),
            name: item.name,
            unit: item.unit,
            note: item.note
          })),
          `${activity.name} (${activity.code})`
        )
      );
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'RAB');
      XLSX.writeFile(workbook, `rab-${(activity.code || 'kegiatan').toLowerCase()}.xlsx`);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const printNow = () => {
    setPrinting(true);
    window.setTimeout(() => window.print(), 120);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">RAB & Anggaran</h2>
          <p className="mt-1 text-sm text-slate-500">
            Kebutuhan, harga satuan, realisasi, dan sumber dana kegiatan ini.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setForm(emptyBudgetForm())}>
            <Plus className="h-4 w-4" /> Tambah kebutuhan
          </Button>
          <Button variant="secondary" onClick={() => void exportExcel()} disabled={filtered.length === 0}>
            <Download className="h-4 w-4" /> Excel
          </Button>
          <Button variant="secondary" onClick={printNow} disabled={items.length === 0}>
            <Printer className="h-4 w-4" /> Cetak RAB
          </Button>
        </div>
      </div>

        <SummaryPanel>
          <StorageBar
            label="Anggaran"
              formatValue={formatRupiah}
            segments={
              [
              { label: 'Realisasi', value: summary.realized, color: '#1e4fd6' },
              { label: 'Sisa', value: Math.max(0, summary.remaining), color: '#cbd5e1' },
              ]
            }
          />
          <SummaryRows
            rows={
              [
              { label: 'Rencana', value: formatRupiah(summary.planned) },
              { label: 'Item kebutuhan', value: summary.itemCount },
              ]
            }
          />
        </SummaryPanel>

      {summary.bySource.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {summary.bySource.map((row) => (
            <Badge key={row.source} tone="info">
              {row.source}: {formatRupiah(row.planned)}
            </Badge>
          ))}
        </div>
      )}

      <ErrorBanner message={error} />

      {items.length > 0 && (
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <TextInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari uraian, seksi, sumber dana…"
            aria-label="Cari item RAB"
          />
          <SelectInput value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)} aria-label="Filter seksi">
            <option value="">Semua seksi</option>
            {BUDGET_SECTIONS.map((section) => (
              <option key={section} value={section}>{section}</option>
            ))}
          </SelectInput>
          <SelectInput value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)} aria-label="Filter sumber dana">
            <option value="">Semua sumber dana</option>
            {BUDGET_SOURCES.map((source) => (
              <option key={source} value={source}>{source}</option>
            ))}
          </SelectInput>
        </div>
      )}

      <div className="mt-3">
        {loading ? (
          <LoadingState label="Memuat RAB…" />
        ) : items.length === 0 ? (
          <EmptyState
            title="Belum ada item anggaran"
            description="Tambahkan kebutuhan pertama dengan tombol Tambah kebutuhan."
          />
        ) : filtered.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">
            Tidak ada item yang cocok dengan pencarian atau filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2">Seksi</th>
                  <th className="py-2">Uraian</th>
                  <th className="py-2 text-right">Vol</th>
                  <th className="py-2 text-right">Harga</th>
                  <th className="py-2 text-right">Jumlah</th>
                  <th className="py-2 text-right">Realisasi</th>
                  <th className="py-2">Sumber</th>
                  <th className="py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2 text-xs text-slate-500">{item.section || '–'}</td>
                    <td className="py-2">
                      <span className="block font-medium">{item.name}</span>
                      {item.note && <span className="block text-xs text-slate-500">{item.note}</span>}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {Number(item.volume)}
                      {item.unit ? ` ${item.unit}` : ''}
                    </td>
                    <td className="py-2 text-right tabular-nums">{formatRupiah(Number(item.unit_price))}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">
                      {formatRupiah(budgetAmount({ volume: Number(item.volume), unitPrice: Number(item.unit_price) }))}
                    </td>
                    <td className="py-2 text-right tabular-nums">{formatRupiah(Number(item.realized))}</td>
                    <td className="py-2">
                      <Badge>{item.source || '–'}</Badge>
                    </td>
                    <td className="py-2 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          aria-label={`Ubah ${item.name}`}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                          onClick={() => openEdit(item)}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${item.name}`}
                          className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                          onClick={() => void remove(item)}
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
        )}
      </div>

      <Modal
        title={form?.id ? 'Ubah item RAB' : 'Tambah item RAB'}
        open={form !== null}
        onClose={() => setForm(null)}
      >
        {form && (
          <form onSubmit={save} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Seksi">
                <SelectInput value={form.section} onChange={(event) => setForm({ ...form, section: event.target.value })}>
                  {BUDGET_SECTIONS.map((section) => (
                    <option key={section} value={section}>{section}</option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Sumber dana">
                <SelectInput value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}>
                  {BUDGET_SOURCES.map((source) => (
                    <option key={source} value={source}>{source}</option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <Field label="Uraian kebutuhan">
              <TextInput
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Contoh: Konsumsi peserta 2 hari"
                autoFocus
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Volume">
                <TextInput
                  value={form.volume}
                  onChange={(event) => setForm({ ...form, volume: event.target.value })}
                  inputMode="decimal"
                />
              </Field>
              <Field label="Satuan">
                <TextInput
                  value={form.unit}
                  onChange={(event) => setForm({ ...form, unit: event.target.value })}
                  placeholder="dus, orang…"
                />
              </Field>
              <Field label="Harga satuan">
                <TextInput
                  value={form.unitPrice}
                  onChange={(event) => setForm({ ...form, unitPrice: event.target.value })}
                  inputMode="numeric"
                  placeholder="15000"
                />
              </Field>
            </div>
            <Field label="Realisasi (opsional)" hint="Jumlah yang benar-benar terpakai; isi setelah kegiatan.">
              <TextInput
                value={form.realized}
                onChange={(event) => setForm({ ...form, realized: event.target.value })}
                inputMode="numeric"
              />
            </Field>
            <Field label="Keterangan (opsional)">
              <TextInput value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
            </Field>
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Jumlah:{' '}
              <strong>
                {formatRupiah(
                  budgetAmount({
                    volume: Number(form.volume.replace(',', '.')) || 0,
                    unitPrice: parseBudgetText(form.unitPrice)
                  })
                )}
              </strong>{' '}
              = volume × harga satuan
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ActivityBudgetSheet
        open={printing}
        activity={activity}
        identity={identity}
        items={filtered}
      />
    </Card>
  );
}

/** Lembar RAB A4 lanskap untuk dicetak, lengkap dengan kop sekolah. */
function ActivityBudgetSheet({
  open,
  activity,
  identity,
  items
}: {
  open: boolean;
  activity: Activity;
  identity: ActivityBudgetIdentity;
  items: ActivityBudgetItem[];
}) {
  if (!open) return null;
  const summary = summarizeBudget(budgetItemsFromRows(items));
  const date = todayInJakarta();
  return createPortal(
    <div className="print-sheet-root">
      <style>{'@page { size: A4 landscape; margin: 0; }'}</style>
      <div
        className="print-page"
        style={{
          width: '297mm',
          minHeight: '210mm',
          padding: '12mm',
          boxSizing: 'border-box',
          color: '#0f172a',
          fontFamily: 'Inter, Arial, sans-serif',
          fontSize: '9pt'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6mm', borderBottom: '2.5px double #111', paddingBottom: '3mm' }}>
          {identity.logoUrl && (
            <img src={identity.logoUrl} alt="" style={{ height: '20mm', objectFit: 'contain' }} />
          )}
          <div style={{ flex: 1, textAlign: 'center' }}>
            {identity.foundationName && <div style={{ fontSize: '9pt' }}>{identity.foundationName}</div>}
            {schoolLevelLabel(identity.schoolName) && (
              <div style={{ fontSize: '8.5pt', fontWeight: 600, letterSpacing: '0.12em' }}>
                {schoolLevelLabel(identity.schoolName)}
              </div>
            )}
            <div style={{ fontSize: '15pt', fontWeight: 800, textTransform: 'uppercase' }}>{identity.schoolName}</div>
            {identity.address && <div style={{ fontSize: '8pt' }}>{identity.address}</div>}
          </div>
          {identity.logoUrl && <div style={{ width: '20mm' }} aria-hidden />}
        </div>

        <div style={{ marginTop: '6mm', textAlign: 'center' }}>
          <div style={{ fontSize: '12pt', fontWeight: 800, letterSpacing: '0.08em' }}>RENCANA ANGGARAN BIAYA (RAB)</div>
          <div style={{ fontSize: '10pt', fontWeight: 600 }}>{activity.name}</div>
          <div style={{ fontSize: '8pt', color: '#475569' }}>
            Kode {activity.code}
            {activity.start_date ? ` · ${formatDisplayDate(activity.start_date)}` : ''}
            {activity.end_date ? ` s.d. ${formatDisplayDate(activity.end_date)}` : ''}
            {activity.location ? ` · ${activity.location}` : ''}
          </div>
        </div>

        <table style={{ width: '100%', marginTop: '4mm', borderCollapse: 'collapse', fontSize: '8.5pt' }}>
          <thead>
            <tr style={{ background: '#eef2ff' }}>
              {['No', 'Seksi', 'Uraian', 'Vol', 'Satuan', 'Harga Satuan', 'Jumlah', 'Realisasi', 'Sumber'].map((head) => (
                <th key={head} style={{ border: '1px solid #94a3b8', padding: '1.2mm', textAlign: head === 'No' || head === 'Vol' ? 'center' : head === 'Harga Satuan' || head === 'Jumlah' || head === 'Realisasi' ? 'right' : 'left' }}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={item.id}>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm', textAlign: 'center' }}>{index + 1}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm' }}>{item.section}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm' }}>{item.name}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm', textAlign: 'center' }}>{Number(item.volume)}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm' }}>{item.unit}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm', textAlign: 'right' }}>{formatRupiah(Number(item.unit_price))}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm', textAlign: 'right' }}>{formatRupiah(budgetAmount({ volume: Number(item.volume), unitPrice: Number(item.unit_price) }))}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm', textAlign: 'right' }}>{formatRupiah(Number(item.realized))}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '1mm' }}>{item.source}</td>
              </tr>
            ))}
            <tr style={{ fontWeight: 700, background: '#f8fafc' }}>
              <td colSpan={6} style={{ border: '1px solid #94a3b8', padding: '1mm', textAlign: 'right' }}>TOTAL</td>
              <td style={{ border: '1px solid #94a3b8', padding: '1mm', textAlign: 'right' }}>{formatRupiah(summary.planned)}</td>
              <td style={{ border: '1px solid #94a3b8', padding: '1mm', textAlign: 'right' }}>{formatRupiah(summary.realized)}</td>
              <td style={{ border: '1px solid #94a3b8', padding: '1mm' }} />
            </tr>
          </tbody>
        </table>

        <div style={{ display: 'flex', gap: '8mm', marginTop: '4mm', fontSize: '8.5pt' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, marginBottom: '1mm' }}>Rekap Sumber Dana</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {summary.bySource.map((row) => (
                  <tr key={row.source}>
                    <td style={{ border: '1px solid #cbd5e1', padding: '1mm' }}>{row.source}</td>
                    <td style={{ border: '1px solid #cbd5e1', padding: '1mm', textAlign: 'right' }}>{formatRupiah(row.planned)}</td>
                    <td style={{ border: '1px solid #cbd5e1', padding: '1mm', textAlign: 'right' }}>{formatRupiah(row.realized)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ flex: 1, textAlign: 'right' }}>
            <div>Lamongan, {formatDisplayDate(date)}</div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10mm', marginTop: '3mm' }}>
              <div style={{ width: '55mm', textAlign: 'center' }}>
                <div>Bendahara,</div>
                <div style={{ height: '16mm' }} />
                <div style={{ borderTop: '1px solid #111', paddingTop: '1mm' }}>(……………………………………)</div>
              </div>
              <div style={{ width: '60mm', textAlign: 'center' }}>
                <div>Kepala Sekolah,</div>
                <div style={{ height: '16mm' }} />
                <div style={{ borderTop: '1px solid #111', paddingTop: '1mm' }}>
                  {identity.principalName || '(……………………………………)'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
