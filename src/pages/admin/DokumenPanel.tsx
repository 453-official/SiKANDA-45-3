import { useEffect, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, Printer, Upload } from 'lucide-react';
import {
  Button,
  Card,
  ErrorBanner,
  Field,
  TextInput
} from '../../components/ui';
import { useAdminModuleWrite } from '../../hooks/useAdminModuleWrite';
import { useSchoolSettings } from '../../hooks/useSchoolSettings';
import {
  createSubject,
  getAcademicYears,
  saveTeachingAssignment,
  updateClassRombel
} from '../../lib/api';
import {
  ASSIGNMENT_TEMPLATE_EXAMPLES,
  ASSIGNMENT_TEMPLATE_HEADERS,
  CLASS_TEMPLATE_EXAMPLES,
  CLASS_TEMPLATE_HEADERS,
  SUBJECT_TEMPLATE_EXAMPLES,
  SUBJECT_TEMPLATE_HEADERS,
  parseAssignmentImportRows,
  parseClassImportRows,
  parseSubjectImportRows,
  type AssignmentImportPlan,
  type ClassImportPlan,
  type SubjectImportPlan
} from '../../lib/curriculumExcel';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { formatDisplayDate, todayInJakarta } from '../../lib/time';
import type { ClassRow, Profile, Subject, TeachingAssignment } from '../../lib/types';

interface Props {
  yearId: string;
  classes: ClassRow[];
  subjects: Subject[];
  teachers: Profile[];
  assignments: TeachingAssignment[];
  reloadAll: () => void;
}

type ImportKind = 'mapel' | 'penugasan' | 'rombel';
type Preview =
  | { kind: 'mapel'; plan: SubjectImportPlan }
  | { kind: 'penugasan'; plan: AssignmentImportPlan }
  | { kind: 'rombel'; plan: ClassImportPlan };

const TEMPLATES: Record<ImportKind, { title: string; desc: string; headers: string[]; examples: string[][]; file: string }> = {
  mapel: {
    title: 'Mata pelajaran',
    desc: 'Baris baru menjadi mata pelajaran. Nama yang sudah ada dilewati, bukan digandakan.',
    headers: SUBJECT_TEMPLATE_HEADERS,
    examples: SUBJECT_TEMPLATE_EXAMPLES,
    file: 'template-mapel'
  },
  penugasan: {
    title: 'Penugasan guru (guru-mapel-kelas)',
    desc: 'Kelas + mapel + guru. Bila penugasan sudah ada dengan guru berbeda, guru di berkas yang dipakai. Kolom Tahun Pelajaran boleh dikosongkan (tahun terpilih).',
    headers: ASSIGNMENT_TEMPLATE_HEADERS,
    examples: ASSIGNMENT_TEMPLATE_EXAMPLES,
    file: 'template-penugasan'
  },
  rombel: {
    title: 'Rombel (kelas)',
    desc: 'Nama kelas, kapasitas, dan wali kelas. Kelas yang sudah ada diperbarui kapasitas/walinya; yang baru dibuat pada tahun terpilih.',
    headers: CLASS_TEMPLATE_HEADERS,
    examples: CLASS_TEMPLATE_EXAMPLES,
    file: 'template-rombel'
  }
};

export function DokumenPanel({ yearId, classes, subjects, teachers, assignments, reloadAll }: Props) {
  const canWrite = useAdminModuleWrite('kurikulum');
  const { settings, schoolName } = useSchoolSettings();
  const [attendDate, setAttendDate] = useState(todayInJakarta());
  const [printAttendance, setPrintAttendance] = useState(false);
  const [busyKind, setBusyKind] = useState<ImportKind | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  useEffect(() => {
    if (!printAttendance) return;
    const close = () => setPrintAttendance(false);
    window.addEventListener('afterprint', close);
    const timer = window.setTimeout(() => window.print(), 300);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', close);
    };
  }, [printAttendance]);

  const downloadTemplate = async (kind: ImportKind) => {
    setBusyKind(kind);
    setActionError(null);
    try {
      const XLSX = await import('xlsx');
      const tpl = TEMPLATES[kind];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet([tpl.headers, ...tpl.examples]),
        'Template'
      );
      const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as unknown as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${tpl.file}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setActionError(`Template gagal dibuat: ${errorMessage(caught)}`);
    } finally {
      setBusyKind(null);
    }
  };

  const readRows = async (file: File): Promise<unknown[][]> => {
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new Error('Berkas Excel tidak memiliki lembar kerja.');
    return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  };

  const onImportFile = async (kind: ImportKind, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusyKind(kind);
    setActionError(null);
    setNotice(null);
    setPreview(null);
    try {
      const rows = await readRows(file);
      if (kind === 'mapel') {
        setPreview({ kind, plan: parseSubjectImportRows(rows, subjects) });
      } else if (kind === 'penugasan') {
        const years = await getAcademicYears();
        setPreview({
          kind,
          plan: parseAssignmentImportRows(rows, {
            classes,
            subjects,
            teachers,
            assignments,
            yearsByName: years.map((y) => ({ id: y.id, name: y.name })),
            defaultYearId: yearId
          })
        });
      } else {
        setPreview({
          kind,
          plan: parseClassImportRows(rows, { classes, teachers, academicYearId: yearId })
        });
      }
    } catch (caught) {
      setActionError(`Gagal membaca berkas: ${errorMessage(caught)}`);
    } finally {
      setBusyKind(null);
    }
  };

  const applyPreview = async () => {
    if (!preview) return;
    setBusyKind(preview.kind);
    setActionError(null);
    try {
      if (preview.kind === 'mapel') {
        for (const row of preview.plan.toCreate) {
          await createSubject(row);
        }
        setNotice(`${preview.plan.toCreate.length} mata pelajaran baru ditambahkan.`);
      } else if (preview.kind === 'penugasan') {
        for (const row of preview.plan.rows) {
          await saveTeachingAssignment({
            id: row.existingId ?? undefined,
            subject_id: row.subject_id,
            class_id: row.class_id,
            academic_year_id: row.academic_year_id,
            teacher_id: row.teacher_id
          });
        }
        setNotice(`${preview.plan.rows.length} penugasan disimpan.`);
      } else {
        const client = requireSupabase();
        for (const row of preview.plan.rows) {
          if (row.existingId) {
            await updateClassRombel(row.existingId, {
              capacity: row.capacity,
              homeroom_teacher_id: row.homeroom_teacher_id
            });
          } else {
            const { error: insertError } = await client.from('classes').insert({
              name: row.name,
              academic_year_id: yearId,
              homeroom_teacher_id: row.homeroom_teacher_id,
              capacity: row.capacity
            });
            if (insertError) throw new Error(errorMessage(insertError));
          }
        }
        setNotice(`${preview.plan.rows.length} rombel disimpan.`);
      }
      setPreview(null);
      reloadAll();
    } catch (caught) {
      setActionError(`Impor gagal sebagian: ${errorMessage(caught)} Periksa kembali data, lalu impor ulang bila perlu.`);
    } finally {
      setBusyKind(null);
    }
  };

  const previewErrors =
    preview === null
      ? []
      : preview.kind === 'mapel'
        ? preview.plan.errors
        : preview.plan.errors;
  const previewCount =
    preview === null
      ? 0
      : preview.kind === 'mapel'
        ? preview.plan.toCreate.length
        : preview.plan.rows.length;

  return (
    <div className="space-y-4">
      <ErrorBanner message={actionError} />
      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>
      )}

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Daftar hadir guru</h2>
            <p className="mt-1 text-sm text-slate-500">
              Lembar tanda tangan guru untuk satu hari. Pilih tanggal, lalu cetak.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Tanggal">
              <TextInput type="date" value={attendDate} onChange={(e) => setAttendDate(e.target.value)} />
            </Field>
            <Button variant="secondary" disabled={teachers.length === 0} onClick={() => setPrintAttendance(true)}>
              <Printer className="h-4 w-4" aria-hidden /> Cetak daftar hadir guru
            </Button>
          </div>
        </div>
        {teachers.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">Belum ada data guru/tendik pada akun.</p>
        )}
      </Card>

      <Card>
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <FileSpreadsheet className="h-5 w-5 text-brand-700" aria-hidden /> Template &amp; impor Excel kurikulum
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Unduh template, isi, lalu impor kembali. Setiap berkas diperiksa dulu dan hasilnya ditampilkan sebagai
          pratinjau sebelum diterapkan — baris bermasalah dilaporkan, tidak disimpan diam-diam. Impor jadwal pelajaran
          tetap di tab Jadwal Pelajaran.
        </p>
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {(Object.keys(TEMPLATES) as ImportKind[]).map((kind) => (
            <div key={kind} className="rounded-2xl border border-slate-200 p-3">
              <p className="font-semibold text-slate-800">{TEMPLATES[kind].title}</p>
              <p className="mt-1 text-sm text-slate-500">{TEMPLATES[kind].desc}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" loading={busyKind === kind} onClick={() => void downloadTemplate(kind)}>
                  <Download className="h-4 w-4" aria-hidden /> Unduh template
                </Button>
                {canWrite && (
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-brand-200 bg-white/80 px-3 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-50">
                    <Upload className="h-4 w-4" aria-hidden /> Impor…
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      disabled={busyKind !== null}
                      onChange={(e) => void onImportFile(kind, e)}
                    />
                  </label>
                )}
              </div>
            </div>
          ))}
        </div>

        {preview && (
          <div className="mt-4 rounded-2xl border border-brand-200 bg-brand-50/60 p-3">
            <p className="text-sm font-semibold text-slate-800">
              Pratinjau impor {TEMPLATES[preview.kind].title}: {previewCount} baris siap diterapkan
              {previewErrors.length > 0 ? `, ${previewErrors.length} baris bermasalah` : ''}.
            </p>
            {preview.kind === 'mapel' && preview.plan.skipped.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-sm text-slate-600">
                {preview.plan.skipped.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
            {previewErrors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-sm text-rose-700">
                {previewErrors.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button loading={busyKind !== null} disabled={previewCount === 0} onClick={() => void applyPreview()}>
                Terapkan {previewCount} baris
              </Button>
              <Button variant="secondary" onClick={() => setPreview(null)}>Batalkan pratinjau</Button>
            </div>
          </div>
        )}
        {!canWrite && <p className="mt-3 text-sm text-slate-500">Mode baca saja: impor hanya untuk Waka Kurikulum/Admin.</p>}
      </Card>

      {printAttendance &&
        createPortal(
          <div className="print-sheet-root">
            <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>
            <div
              className="print-page"
              style={{
                boxSizing: 'border-box',
                width: '186mm',
                padding: '4mm',
                background: '#fff',
                color: '#111',
                fontFamily: "'Times New Roman', Times, serif",
                fontSize: '11pt',
                lineHeight: 1.4
              }}
            >
              <div style={{ borderBottom: '2px double #111', paddingBottom: '2mm', textAlign: 'center' }}>
                <p style={{ fontWeight: 600, letterSpacing: '0.12em', fontSize: '9pt', textTransform: 'uppercase' }}>Sekolah Menengah Pertama</p>
                <p style={{ fontWeight: 800, fontSize: '15pt', textTransform: 'uppercase' }}>{schoolName}</p>
                <p style={{ fontSize: '9pt' }}>{settings?.address ?? ''}</p>
              </div>
              <p style={{ textAlign: 'center', fontWeight: 700, fontSize: '13pt', marginTop: '4mm' }}>
                DAFTAR HADIR GURU — {formatDisplayDate(attendDate).toUpperCase()}
              </p>
              <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: '3mm', fontSize: '10.5pt' }}>
                <thead>
                  <tr>
                    <th style={th}>No</th>
                    <th style={th}>Nama Guru</th>
                    <th style={th}>Tanda Tangan</th>
                    <th style={th}>Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {[...teachers]
                    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'))
                    .map((t, i) => (
                      <tr key={t.id}>
                        <td style={td}>{i + 1}</td>
                        <td style={td}>{t.full_name}</td>
                        <td style={{ ...td, height: '9mm' }}>&nbsp;</td>
                        <td style={td}>&nbsp;</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <p style={{ marginTop: '6mm', fontSize: '9pt' }}>Diterbitkan dari SiKANDA 45-3</p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const th: React.CSSProperties = { border: '0.3mm solid #888', padding: '1.2mm', textAlign: 'left', background: '#e8e8e8' };
const td: React.CSSProperties = { border: '0.3mm solid #bbb', padding: '1.2mm 1.5mm' };
