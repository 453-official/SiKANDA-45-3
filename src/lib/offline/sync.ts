// Pengirim antrean presensi offline ke Supabase.
// Setiap entri divalidasi ulang terhadap data sungguhan sebelum ditulis.
//
// Aturan konflik (dokumentasi): catatan presensi bersifat sekali-tulis dengan
// kunci unik (siswa, jadwal, sesi). Bila perangkat lain sudah mencatat entri
// yang sama, versi server yang menang: entri lokal dihapus sebagai terkirim
// (bukan ditimpa), dan sync_id-nya disimpan di sync_state 'last_duplicates'
// sebagai jejak audit.
import { insertAttendanceRecord } from '../api';
import {
  buildAttendanceInput,
  buildManualAttendanceInput,
  isDuplicateRecordError,
  resolveManualStudent,
  resolveQrPayload,
  scanDate
} from '../attendance';
import { errorMessage } from '../supabase';
import {
  listPendingAttendance,
  markPendingAttendanceFailed,
  removePendingAttendance,
  setSyncState
} from './db';

export const MAX_SYNC_ATTEMPTS = 5;

export interface SyncReport {
  total: number;
  synced: number;
  duplicate: number;
  failed: number;
}

let running = false;

export function isSyncRunning(): boolean {
  return running;
}

export async function syncPendingAttendance(userId: string): Promise<SyncReport> {
  if (running) throw new Error('Sinkronisasi masih berjalan.');
  running = true;

  const report: SyncReport = { total: 0, synced: 0, duplicate: 0, failed: 0 };
  const duplicates: string[] = [];

  try {
    const entries = await listPendingAttendance();
    report.total = entries.length;

    for (const entry of entries) {
      if (entry.id === undefined) continue;

      // Masih dalam masa backoff setelah kegagalan sebelumnya.
      if (entry.next_attempt_at && Date.parse(entry.next_attempt_at) > Date.now()) continue;

      if (entry.attempts >= MAX_SYNC_ATTEMPTS) {
        await markPendingAttendanceFailed(
          entry.id,
          `Percobaan mencapai ${MAX_SYNC_ATTEMPTS} kali. Periksa kartu/jadwal lalu hapus atau ulangi.`
        );
        report.failed += 1;
        continue;
      }

      try {
        const date = scanDate(entry.scanned_at);
        // Entri manual (payload kosong) diselesaikan berdasarkan siswa,
        // bukan kartu — kartu mungkin memang tidak ada.
        if (!entry.qr_payload) {
          const manualResolution = await resolveManualStudent(entry.student_id, entry.session_type, date);
          if (manualResolution.duplicate) {
            await removePendingAttendance(entry.id);
            duplicates.push(entry.sync_id);
            report.duplicate += 1;
            continue;
          }
          await insertAttendanceRecord(
            buildManualAttendanceInput(manualResolution, {
              createdBy: userId,
              scannedAt: entry.scanned_at,
              source: entry.entry_source === 'manual' ? 'manual' : 'sync',
              syncId: entry.sync_id,
              status: entry.manual_status ?? 'present'
            })
          );
          await removePendingAttendance(entry.id);
          report.synced += 1;
          continue;
        }
        const resolution = await resolveQrPayload(entry.qr_payload, entry.session_type, date);

        if (resolution.duplicate) {
          await removePendingAttendance(entry.id);
          duplicates.push(entry.sync_id);
          report.duplicate += 1;
          continue;
        }

        await insertAttendanceRecord(
          buildAttendanceInput(resolution, {
            createdBy: userId,
            scannedAt: entry.scanned_at,
            source: 'sync',
            syncId: entry.sync_id
          })
        );
        await removePendingAttendance(entry.id);
        report.synced += 1;
      } catch (error) {
        if (isDuplicateRecordError(error)) {
          // Server sudah punya catatan yang sama (perangkat lain): server menang.
          await removePendingAttendance(entry.id);
          duplicates.push(entry.sync_id);
          report.duplicate += 1;
        } else {
          await markPendingAttendanceFailed(entry.id, errorMessage(error));
          report.failed += 1;
        }
      }
    }

    const finishedAt = new Date().toISOString();
    await setSyncState('last_sync', finishedAt);
    await setSyncState('last_sync_result', JSON.stringify(report));
    if (duplicates.length) {
      // Jejak audit konflik: 20 terakhir yang diselesaikan dengan versi server.
      await setSyncState('last_duplicates', JSON.stringify(duplicates.slice(-20)));
    }
    return report;
  } finally {
    running = false;
  }
}
