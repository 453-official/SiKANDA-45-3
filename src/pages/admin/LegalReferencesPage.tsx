import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ExternalLink, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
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
import {
  createLegalReference,
  deleteLegalReference,
  getLegalReferences,
  updateLegalReference
} from '../../lib/api';
import {
  LEGAL_REFERENCE_KINDS,
  LEGAL_REFERENCE_STATUSES,
  legalReferenceLabel,
  legalReferenceNeedsCheck,
  legalReferenceStatusLabel
} from '../../lib/activityAdmin';
import { errorMessage } from '../../lib/supabase';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import type { LegalReference, LegalReferenceStatus } from '../../lib/types';

interface LegalFormState {
  id: string | null;
  kind: string;
  number: string;
  year: string;
  title: string;
  about: string;
  institution: string;
  status: LegalReferenceStatus;
  sourceUrl: string;
  verifiedOn: string;
  tags: string;
  note: string;
  publishStatus: 'draft' | 'published';
}

const emptyForm = (): LegalFormState => ({
  id: null,
  kind: LEGAL_REFERENCE_KINDS[0],
  number: '',
  year: '',
  title: '',
  about: '',
  institution: '',
  status: 'perlu-verifikasi',
  sourceUrl: '',
  verifiedOn: '',
  tags: '',
  note: '',
  publishStatus: 'draft'
});

const tagsOf = (value: string): string[] =>
  value
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);

/** Perpustakaan regulasi pendidikan global: kelola, cari, dan verifikasi referensi hukum. */
export function LegalReferencesPage() {
  const canWrite = useAdminModuleWrite('sias');
  const [refs, setRefs] = useState<LegalReference[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState<LegalFormState | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getLegalReferences()
      .then((rows) => {
        if (!cancelled) setRefs(rows);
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
  }, [tick]);

  const queryText = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      refs.filter((ref) => {
        if (kindFilter && ref.kind !== kindFilter) return false;
        if (statusFilter && ref.status !== statusFilter) return false;
        if (!queryText) return true;
        return `${ref.title} ${ref.about} ${ref.number} ${ref.year} ${ref.institution} ${ref.tags.join(' ')}`
          .toLowerCase()
          .includes(queryText);
      }),
    [refs, kindFilter, statusFilter, queryText]
  );
  const needsCheck = refs.filter((ref) => legalReferenceNeedsCheck(ref));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    if (!form.title.trim()) {
      setError('Judul peraturan / referensi wajib diisi.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (form.id) {
        await updateLegalReference(form.id, {
          kind: form.kind,
          number: form.number.trim(),
          year: form.year.trim(),
          title: form.title.trim(),
          about: form.about.trim(),
          institution: form.institution.trim(),
          status: form.status,
          source_url: form.sourceUrl.trim(),
          verified_on: form.verifiedOn || null,
          tags: tagsOf(form.tags),
          note: form.note.trim(),
          publish_status: form.publishStatus
        });
      } else {
        await createLegalReference({
          kind: form.kind,
          number: form.number.trim(),
          year: form.year.trim(),
          title: form.title.trim(),
          about: form.about.trim(),
          institution: form.institution.trim(),
          status: form.status,
          sourceUrl: form.sourceUrl.trim(),
          verifiedOn: form.verifiedOn || null,
          tags: tagsOf(form.tags),
          note: form.note.trim(),
          publishStatus: form.publishStatus
        });
      }
      setForm(null);
      setTick((value) => value + 1);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (ref: LegalReference) => {
    if (!window.confirm(`Hapus referensi "${ref.title}"?`)) return;
    setError(null);
    try {
      await deleteLegalReference(ref.id);
      setRefs((prev) => prev.filter((item) => item.id !== ref.id));
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <>
      <PageHeader
        title="Perpustakaan Regulasi"
        subtitle="Referensi hukum pendidikan terpusat untuk proposal, SK, dan laporan."
        action={
          canWrite ? (
            <Button onClick={() => setForm(emptyForm())}>
              <Plus className="h-4 w-4" aria-hidden /> Tambah referensi
            </Button>
          ) : undefined
        }
      />

        <SummaryPanel>
          <StorageBar
            label="Status referensi"
            segments={
              [
              { label: 'Berlaku', value: refs.filter((r) => r.status === 'berlaku').length, color: '#1e4fd6' },
              { label: 'Perlu diperiksa', value: needsCheck.length, color: '#d97706' },
              ]
            }
          />
          <SummaryRows
            rows={
              [
              { label: 'Total referensi', value: refs.length },
              ]
            }
          />
        </SummaryPanel>

      <div className="mb-3 rounded-2xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200 ring-inset">
        <strong>Jangan mengarang nomor peraturan.</strong> Isi nomor, judul, instansi, dan tautan resmi dari JDIH
        pemerintah/yayasan, lalu perbarui status dan tanggal verifikasi. Peraturan yang sudah dicabut tidak boleh
        dipakai sebagai dasar aktif.
      </div>

      <Card>
        <div className="grid gap-2 sm:grid-cols-3">
          <TextInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari judul, nomor, tag…"
            aria-label="Cari referensi hukum"
          />
          <SelectInput value={kindFilter} onChange={(event) => setKindFilter(event.target.value)} aria-label="Filter jenis">
            <option value="">Semua jenis</option>
            {LEGAL_REFERENCE_KINDS.map((kind) => (
              <option key={kind} value={kind}>{kind}</option>
            ))}
          </SelectInput>
          <SelectInput value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter status">
            <option value="">Semua status</option>
            {LEGAL_REFERENCE_STATUSES.map((status) => (
              <option key={status.id} value={status.id}>{status.label}</option>
            ))}
          </SelectInput>
        </div>

        <ErrorBanner message={error} />

        <div className="mt-3">
          {loading ? (
            <LoadingState label="Memuat referensi…" />
          ) : refs.length === 0 ? (
            <EmptyState
              title="Perpustakaan masih kosong"
              description="Tambahkan referensi hukum pertama dengan tombol di atas."
            />
          ) : filtered.length === 0 ? (
            <EmptyState title="Tidak ada yang cocok" description="Coba kata kunci atau filter lain." />
          ) : (
            <ul className="space-y-2">
              {filtered.map((ref) => {
                const tone = LEGAL_REFERENCE_STATUSES.find((item) => item.id === ref.status)?.tone ?? 'info';
                return (
                  <li key={ref.id} className="rounded-2xl border border-slate-200 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800">{legalReferenceLabel(ref)}</p>
                        {ref.about && <p className="text-xs text-slate-500">{ref.about}</p>}
                        {ref.institution && <p className="text-xs text-slate-500">{ref.institution}</p>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={ref.publish_status === 'published' ? 'success' : 'warning'}>
                          {ref.publish_status === 'published' ? 'Terbit' : 'Draf'}
                        </Badge>
                        <Badge tone={tone}>{legalReferenceStatusLabel(ref.status)}</Badge>
                        <button
                          type="button"
                          aria-label={`Ubah ${ref.title}`}
                          disabled={!canWrite}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                          onClick={() =>
                            setForm({
                              id: ref.id,
                              kind: ref.kind,
                              number: ref.number,
                              year: ref.year,
                              title: ref.title,
                              about: ref.about,
                              institution: ref.institution,
                              status: ref.status,
                              sourceUrl: ref.source_url,
                              verifiedOn: ref.verified_on ?? '',
                              tags: ref.tags.join(', '),
                              note: ref.note,
                              publishStatus: ref.publish_status ?? 'published'
                            })
                          }
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${ref.title}`}
                          disabled={!canWrite}
                          className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 disabled:opacity-40"
                          onClick={() => void remove(ref)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {ref.tags.map((tag) => (
                        <Badge key={tag}>{tag}</Badge>
                      ))}
                      {legalReferenceNeedsCheck(ref) && (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden /> Perlu diperiksa
                        </span>
                      )}
                      <span>
                        {ref.verified_on ? `Diverifikasi ${formatDisplayDate(ref.verified_on)}` : 'Belum diverifikasi'}
                      </span>
                      {ref.source_url && (
                        <a
                          href={ref.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-brand-700 underline-offset-2 hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Sumber
                        </a>
                      )}
                      {ref.note && <span>· {ref.note}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <Modal
        title={form?.id ? 'Ubah referensi' : 'Tambah referensi'}
        open={form !== null}
        onClose={() => setForm(null)}
      >
        {form && (
          <form onSubmit={save} className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Jenis">
                <SelectInput value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>
                  {LEGAL_REFERENCE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>{kind}</option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Nomor">
                <TextInput value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} placeholder="12" />
              </Field>
              <Field label="Tahun">
                <TextInput value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })} placeholder="2024" />
              </Field>
            </div>
            <Field label="Judul / nama peraturan">
              <TextInput value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
            </Field>
            <Field label="Tentang / materi pokok">
              <TextInput value={form.about} onChange={(event) => setForm({ ...form, about: event.target.value })} />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Instansi penerbit">
                <TextInput value={form.institution} onChange={(event) => setForm({ ...form, institution: event.target.value })} />
              </Field>
              <Field label="Status">
                <SelectInput
                  value={form.status}
                  onChange={(event) => setForm({ ...form, status: event.target.value as LegalReferenceStatus })}
                >
                  {LEGAL_REFERENCE_STATUSES.map((status) => (
                    <option key={status.id} value={status.id}>{status.label}</option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Sumber resmi (URL)">
                <TextInput
                  type="url"
                  value={form.sourceUrl}
                  onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })}
                  placeholder="https://jdih…"
                />
              </Field>
              <Field label="Tanggal verifikasi">
                <TextInput
                  type="date"
                  max={todayInJakarta()}
                  value={form.verifiedOn}
                  onChange={(event) => setForm({ ...form, verifiedOn: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Status terbit" hint="Draf hanya tampil sebagai arsip sampai diterbitkan.">
              <SelectInput
                value={form.publishStatus}
                onChange={(event) => setForm({ ...form, publishStatus: event.target.value as 'draft' | 'published' })}
              >
                <option value="draft">Draf</option>
                <option value="published">Terbit</option>
              </SelectInput>
            </Field>
            <Field label="Tag rekomendasi" hint="Pisahkan koma. Contoh: ldks, osis, kesiswaan, anggaran.">
              <TextInput value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} />
            </Field>
            <Field label="Keterangan (opsional)">
              <TextareaInput rows={2} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" type="button" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" disabled={!canWrite || busy}>{busy ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
