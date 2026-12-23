import { useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import { Badge, Button, Card, ErrorBanner, Field, InfoBanner, LoadingState, PageHeader, TextInput } from '../../components/ui';
import { QrScanner } from '../../components/QrScanner';
import { ManualStudentPicker } from '../../components/ManualStudentPicker';
import { getClasses, getStudents } from '../../lib/api';
import { loadWithSnapshot } from '../../lib/offlineSnapshot';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useQrAttendance } from '../../hooks/useQrAttendance';
import { getDeviceIdentifier } from '../../lib/device';
import { DB_NAME, countPendingAttendance } from '../../lib/offline/db';
import type { SessionType } from '../../lib/types';
import { sessionLabel } from '../../lib/validation';

export function ScannerPage() {
  const { data: queueCount, loading, error: loadError, reload } = useAsyncData(
    () => countPendingAttendance(),
    []
  );
  const [sessionType, setSessionTypeState] = useState<SessionType>('check_in');
  const { online, handlePayload, handleManualStudent, processing, result, clearResult } = useQrAttendance(sessionType, reload);
  const [staleRoster, setStaleRoster] = useState(false);
  const { data: roster } = useAsyncData(async () => {
    const result = await loadWithSnapshot('scanner-roster', async () => ({
      students: await getStudents(),
      classes: await getClasses()
    }));
    setStaleRoster(result.stale);
    return result.data;
  }, []);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [manualNis, setManualNis] = useState('');
  const [manualNisError, setManualNisError] = useState<string | null>(null);

  const submitNis = () => {
    const key = manualNis.trim();
    if (!key) return;
    const student = (roster?.students ?? []).find((item) => item.nis === key || item.nisn === key);
    if (!student) {
      setManualNisError('Siswa dengan NIS/NISN itu tidak ditemukan.');
      return;
    }
    setManualNisError(null);
    setManualNis('');
    void handleManualStudent(student);
  };

  const onGalleryFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setGalleryError(null);
    const url = URL.createObjectURL(file);
    try {
      const reader = new BrowserQRCodeReader();
      const decoded = await reader.decodeFromImageElement(url);
      await handlePayload(decoded.getText());
      reload();
    } catch {
      setGalleryError('Kode QR tidak ditemukan pada gambar itu. Coba foto yang lebih jelas dan tegak lurus.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <>
      <PageHeader
        title="Scanner QR"
        subtitle="Kamera aktif otomatis. Pindai kartu QR/barcode siswa untuk presensi masuk atau pulang."
      />
      <ErrorBanner message={loadError} />

      <Card>
        <h2 className="font-semibold text-slate-900">Jenis presensi</h2>
        <p className="mt-1 text-sm text-slate-500">Pilih sesi sebelum memindai kartu.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(['check_in', 'check_out'] as SessionType[]).map((type) => (
            <Button
              key={type}
              variant={sessionType === type ? 'primary' : 'secondary'}
              aria-pressed={sessionType === type}
              onClick={() => {
                setSessionTypeState(type);
                clearResult();
              }}
            >
              {sessionLabel(type)}
            </Button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Badge tone={online ? 'success' : 'warning'}>
            {online ? 'Online · langsung tersimpan' : 'Offline · masuk antrean'}
          </Badge>
          {processing && <span className="text-sm text-slate-500">Memproses kartu…</span>}
        </div>

        <div className="mt-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => galleryRef.current?.click()} disabled={processing}>
              Pindai dari galeri
            </Button>
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => void onGalleryFile(event)}
              aria-label="Pilih gambar QR dari galeri"
            />
            {galleryError && <span className="text-xs text-rose-600">{galleryError}</span>}
          </div>
          <QrScanner onPayload={(payload) => void handlePayload(payload)} />
        </div>

        {result && (
          <div
            role="status"
            className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
              result.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <p className="font-semibold">{result.title}</p>
            <p className="mt-1 text-xs">{result.detail}</p>
          </div>
        )}
      </Card>

      <Card className="mt-4">
        <h2 className="font-semibold text-slate-900">Kartu tidak terbaca? Absen manual</h2>
        <p className="mt-1 text-sm text-slate-500">
          Bila QR/barcode siswa rusak, buram, atau kamera gagal membaca, cari siswa lalu ketuk untuk mencatat{' '}
          {sessionLabel(sessionType).toLowerCase()} — validasinya sama dengan hasil pindaian.
        </p>
        {staleRoster && (
          <div className="mt-2">
            <InfoBanner>Mode offline: daftar siswa terakhir dari perangkat ini dipakai.</InfoBanner>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1">
            <Field label="Input manual NIS/NISN" error={manualNisError}>
              <TextInput
                value={manualNis}
                inputMode="numeric"
                placeholder="mis. 2019001"
                disabled={processing}
                onChange={(event) => {
                  setManualNis(event.target.value);
                  setManualNisError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    submitNis();
                  }
                }}
              />
            </Field>
          </div>
          <Button variant="secondary" onClick={submitNis} disabled={processing || !manualNis.trim()}>
            Cari &amp; catat
          </Button>
        </div>
        <div className="mt-3">
          <ManualStudentPicker
            students={roster?.students ?? []}
            classes={roster?.classes ?? []}
            disabled={processing}
            onPick={(student) => void handleManualStudent(student)}
          />
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold text-slate-900">Kesiapan perangkat</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Koneksi</dt>
              <dd><Badge tone={online ? 'success' : 'warning'}>{online ? 'Online' : 'Offline'}</Badge></dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Penyimpanan antrean</dt>
              <dd className="font-mono text-xs">{DB_NAME}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Antrean tertunda</dt>
              <dd>
                {loading ? (
                  <LoadingState label="" />
                ) : (
                  <span className="font-semibold">{queueCount ?? 0}</span>
                )}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-slate-500">ID perangkat</dt>
              <dd className="break-all font-mono text-xs">{getDeviceIdentifier()}</dd>
            </div>
          </dl>
        </Card>

        <Card>
          <h2 className="font-semibold text-slate-900">Catatan pemindaian</h2>
          <InfoBanner>
            Kartu divalidasi terhadap data siswa dan kartu aktif di database. Jadwal kelas dipakai
            untuk menentukan batas keterlambatan; tanpa jadwal, presensi tetap tercatat sebagai hadir.
          </InfoBanner>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>Presensi ganda untuk siswa dan sesi yang sama ditolak.</li>
            <li>Saat offline, kartu disimpan di antrean lalu dikirim dari halaman Sinkronisasi.</li>
            <li>Kartu yang sudah dicabut tidak dapat dipakai.</li>
            <li>Kartu tidak terbaca? Gunakan absen manual di atas — siswa yang sama tetap ditolak bila sudah tercatat.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
