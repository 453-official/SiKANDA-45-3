import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBanner, InfoBanner, LoadingState, PageHeader, StorageBar, SummaryRows, SummaryPanel } from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAuth } from '../../hooks/useAuth';
import { useOnline } from '../../hooks/useOnline';
import { formatDateTimeJakarta } from '../../lib/time';
import {
  DB_NAME,
  listPendingAttendance,
  removePendingAttendance,
  type PendingAttendance
} from '../../lib/offline/db';
import { isSyncRunning, syncPendingAttendance, type SyncReport } from '../../lib/offline/sync';
import { errorMessage } from '../../lib/supabase';
import { sessionLabel } from '../../lib/validation';

export function SyncPage() {
  const online = useOnline();
  const { user } = useAuth();
  const { data, loading, error: loadError, reload } = useAsyncData(
    () => listPendingAttendance(),
    []
  );
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [report, setReport] = useState<SyncReport | null>(null);
  const autoSyncedRef = useRef(false);

  const runSync = useCallback(async () => {
    if (busy || isSyncRunning()) return;
    if (!online) {
      setActionError('Perangkat sedang offline. Antrean akan dikirim saat koneksi kembali.');
      return;
    }
    if (!user) {
      setActionError('Sesi login berakhir. Silakan masuk lagi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const result = await syncPendingAttendance(user.id);
      setReport(result);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }, [busy, online, user, reload]);

  // Kirim otomatis sekali saat halaman dibuka dengan koneksi tersedia.
  useEffect(() => {
    if (autoSyncedRef.current || !online || !user || loading) return;
    autoSyncedRef.current = true;
    if ((data?.length ?? 0) > 0) void runSync();
  }, [online, user, loading, data, runSync]);

  const remove = async (entry: PendingAttendance) => {
    if (entry.id === undefined || busy) return;
    setActionError(null);
    try {
      await removePendingAttendance(entry.id);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  };

  return (
    <>
      <PageHeader
        title="Sinkronisasi"
        subtitle="Kirim presensi yang tercatat saat perangkat offline ke database sekolah."
        action={
          <Button onClick={() => void runSync()} loading={busy} disabled={!online}>
            <Send className="h-4 w-4" /> Kirim antrean
          </Button>
        }
      />
      <InfoBanner>
        Setiap entri divalidasi ulang terhadap kartu dan data siswa sungguhan sebelum dikirim.
        Entri berhasil dihapus dari antrean; entri gagal tetap disimpan bersama alasannya.
      </InfoBanner>
      <ErrorBanner message={loadError ?? actionError} />
      {loading && <LoadingState />}
      {!loading && data && (
        <div className="space-y-5">
          <SummaryPanel>
            <StorageBar
              label="Sinkronisasi"
              segments={
                [
                { label: 'Terkirim', value: report?.synced ?? 0, color: '#1e4fd6' },
                { label: 'Menunggu', value: data.length, color: '#d97706' },
                { label: 'Gagal', value: report?.failed ?? 0, color: '#dc2626' },
                ]
              }
            />
            <SummaryRows
              rows={
                [
                { label: 'Koneksi', value: online ? 'Online' : 'Offline' },
                ]
              }
            />
          </SummaryPanel>

          {report && (
            <Card>
              <p className="text-sm text-slate-600">
                Hasil pengiriman terakhir: {report.total} entri · {report.synced} tersimpan ·{' '}
                {report.duplicate} duplikat · {report.failed} gagal.
              </p>
            </Card>
          )}

          <Card>
            <h2 className="mb-3 font-semibold text-slate-900">Antrean presensi</h2>
            <p className="mb-3 text-xs text-slate-500">Penyimpanan lokal: {DB_NAME}</p>
            {data.length === 0 ? (
              <EmptyState title="Antrean kosong" description="Belum ada presensi yang menunggu sinkronisasi." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.map((entry) => (
                  <li key={entry.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{sessionLabel(entry.session_type)}</span>
                      <Badge tone={entry.status === 'pending' ? 'info' : 'warning'}>
                        {entry.status === 'pending' ? 'Menunggu' : 'Gagal'}
                      </Badge>
                    </div>
                    <p className="mt-1 break-all font-mono text-xs text-slate-500">{entry.sync_id}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Dipindai {formatDateTimeJakarta(entry.scanned_at)} · percobaan {entry.attempts}
                    </p>
                    {entry.last_error && <p className="mt-1 text-xs text-rose-600">{entry.last_error}</p>}
                    <div className="mt-2">
                      <Button variant="secondary" onClick={() => void remove(entry)} disabled={busy}>
                        <RefreshCw className="h-3.5 w-3.5" /> Hapus entri
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
