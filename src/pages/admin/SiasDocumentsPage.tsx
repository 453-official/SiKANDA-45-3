import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  BookOpen,
  Copy,
  Download,
  Eye,
  FileText,
  Hash,
  History,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Settings2,
  Trash2
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  FormSection,
  LoadingState,
  Modal,
  NumberField,
  PageHeader,
  SelectInput,
  StorageBar, SummaryRows, SummaryPanel,
  TextInput,
  TextareaInput
} from '../../components/ui';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useAuth } from '../../hooks/useAuth';
import { useMeasuredWidth } from '../../lib/useMeasuredWidth';
import { canWriteModule, isSuperAdmin } from '../../lib/access';
import {
  createDocCategory,
  createDocTemplate,
  applySiasWorkflow,
  createSiasDocument,
  deleteDocCategory,
  deleteDocTemplate,
  deleteSiasDocument,
  deleteDocAttachment,
  duplicateDocTemplate,
  getDocAttachments,
  getDocAuditLogs,
  getDocCategories,
  getDocSequences,
  getDocTemplates,
  getDocTemplateVersions,
  getSchoolSettings,
  getSiasDocuments,
  getSiasStaffForDocs,
  getStudents,
  getTeachers,
  insertDocAudit,
  nextLetterNumberSeq,
  resetDocSequence,
  restoreDocTemplateVersion,
  updateDocCategory,
  updateDocTemplateWithVersion,
  updateSiasDocument,
  uploadDocAttachment,
  getDocAttachmentUrl,
  type DocTemplateInput
} from '../../lib/api';
import {
  buildDocumentSnapshot,
  buildDocxBlob,
  composeSchoolIdentity,
  DOC_FONT_OPTIONS,
  DOC_PAPER_SIZES,
  DOC_VARIABLES,
  formatLetterNumber,
  classifyOfficialLine,
  formatTanggalPanjang,
  paginateDocPages,
  placeFromAddress,
  regencyFromPlace,
  schoolLevelLabel,
  normalizeFieldsSchema,
  renderBodyLines,
  slugifyFieldKey,
  snapshotToDocxLines,
  splitPostalCode,
  type DocCategory,
  type DocFieldDef,
  type DocPagePlan,
  type DocSnapshot,
  type DocTemplate,
  type SiasDocument
} from '../../lib/siasDocuments';
import { archiveToDriveInBackground } from '../../lib/googleDrive';
import { siasFolderFor, datedDriveFileName } from '../../lib/driveTaxonomy';
import { schoolLogoUrlWithFallback } from '../../lib/school';
import { errorMessage, requireSupabase } from '../../lib/supabase';
import { GUIDED_STEPS, fieldHelp, guidedProgress } from '../../lib/siasGuided';
import {
  DOC_WORKFLOW_STATUSES,
  availableWorkflowActions,
  canApplyWorkflowAction,
  nextWorkflowStatus,
  workflowStatusOf,
  type DocWorkflowAction
} from '../../lib/siasWorkflow';
import { todayInJakarta } from '../../lib/time';
import type { SiasStaff } from '../../lib/sias';
import type { DocSignerProfile } from '../../lib/types';

type Tab = 'dashboard' | 'buat' | 'pustaka' | 'arsip' | 'penomoran' | 'editor' | 'pengaturan';

const TABS: Array<{ id: Tab; label: string; icon: typeof FileText }> = [
  { id: 'dashboard', label: 'Dashboard Dokumen', icon: BookOpen },
  { id: 'buat', label: 'Buat Dokumen', icon: FileText },
  { id: 'pustaka', label: 'Pustaka Template', icon: Archive },
  { id: 'arsip', label: 'Arsip Dokumen', icon: Archive },
  { id: 'penomoran', label: 'Penomoran Surat', icon: Hash },
  { id: 'editor', label: 'Editor Template', icon: Pencil },
  { id: 'pengaturan', label: 'Pengaturan Dokumen', icon: Settings2 }
];

const STATUS_LABELS: Record<SiasDocument['status'], string> = {
  draft: 'Draft',
  issued: 'Diterbitkan',
  cancelled: 'Dibatalkan'
};

function statusTone(status: SiasDocument['status']): 'success' | 'warning' | 'danger' | 'info' {
  return status === 'issued' ? 'success' : status === 'cancelled' ? 'danger' : 'warning';
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^\w.-]+/g, '_').slice(0, 80) || 'dokumen';
}

/** Kop sekolah (hanya halaman pertama). */
function DocKopBlock({ snapshot, onLogoLoad }: { snapshot: DocSnapshot; onLogoLoad?: () => void }) {
  const s = snapshot.style;
  const level = schoolLevelLabel(snapshot.kop.schoolName);
  const { mainAddress, postalCode } = splitPostalCode(snapshot.kop.address);
  return (
    <>
      <div className="flex items-center gap-[5mm]">
        {snapshot.kop.logoUrl && (
          <img src={snapshot.kop.logoUrl} alt="" onLoad={onLogoLoad} style={{ width: '22mm', height: 'auto', objectFit: 'contain' }} />
        )}
        <div className="min-w-0 flex-1 text-center">
          {level && (
            <p className="uppercase" style={{ fontSize: '0.9em', fontWeight: 600, letterSpacing: '0.14em', lineHeight: 1.3 }}>
              {level}
            </p>
          )}
          <p className="font-bold uppercase" style={{ fontSize: '1.32em', lineHeight: 1.2 }}>
            {snapshot.kop.schoolName}
          </p>
          {snapshot.kop.identityLine && <p style={{ fontSize: '0.78em', lineHeight: 1.35 }}>{snapshot.kop.identityLine}</p>}
          {snapshot.kop.accreditation && !(snapshot.kop.identityLine ?? '').includes(snapshot.kop.accreditation) && (
            <p style={{ fontSize: '0.78em', fontWeight: 700, letterSpacing: '0.18em', lineHeight: 1.35 }}>
              {snapshot.kop.accreditation}
            </p>
          )}
          {mainAddress && (
            <p style={{ fontSize: '0.66em', lineHeight: 1.35, whiteSpace: 'nowrap' }}>Alamat : {mainAddress}</p>
          )}
          {(postalCode || snapshot.kop.phone) && (
            <p style={{ fontSize: '0.66em', lineHeight: 1.35, whiteSpace: 'nowrap' }}>
              {postalCode ? `Kode Pos ${postalCode}` : ''}
              {postalCode && snapshot.kop.phone ? '. ' : ''}
              {snapshot.kop.phone ? `Telp : ${snapshot.kop.phone}` : ''}
            </p>
          )}
          {(snapshot.kop.email || snapshot.kop.website) && (
            <p style={{ fontSize: '0.64em', lineHeight: 1.35 }}>
              {snapshot.kop.email ? `Email : ${snapshot.kop.email}` : ''}
              {snapshot.kop.email && snapshot.kop.website ? '   ' : ''}
              {snapshot.kop.website ? `Website : ${snapshot.kop.website}` : ''}
            </p>
          )}
        </div>
        {snapshot.kop.logoUrl && <div style={{ width: '22mm' }} aria-hidden />}
      </div>
      {s.headerLine && (
        <div
          aria-hidden
          style={{
            borderBottom: `${Math.max(1, s.headerLineWidth)}px double #111111`,
            marginTop: '2mm',
            marginBottom: '4mm'
          }}
        />
      )}
    </>
  );
}

/** Blok nomor/lampiran/hal (halaman pertama). */
function DocMetaBlock({ snapshot }: { snapshot: DocSnapshot }) {
  return (
    <div className="mb-[4mm] space-y-[0.2em]">
      <p>Nomor : {snapshot.letterNumber ?? '—'}</p>
      {snapshot.attachment && <p>Lampiran : {snapshot.attachment}</p>}
      {snapshot.title && <p>Hal : {snapshot.title}</p>}
    </div>
  );
}

/** Alamat penerima. */
function DocRecipientBlock({ snapshot }: { snapshot: DocSnapshot }) {
  return (
    <div className="mb-[4mm] leading-relaxed">
      <p>Kepada Yth.</p>
      <p className="font-semibold">{snapshot.recipient}</p>
      <p>di tempat</p>
    </div>
  );
}

/** Satu baris badan dokumen. */
function DocBodyLine({ snapshot, line, index }: { snapshot: DocSnapshot; line: DocSnapshot['bodyLines'][number]; index: number }) {
  const s = snapshot.style;
  const alignOf = () => {
    if (line.kind === 'bullet') return 'left' as const;
    const labelMatch = /^[^:]{2,45}:/.test(line.text) && line.text.length < 90;
    return (labelMatch ? 'left' : s.alignment) as 'left' | 'justify' | 'center' | 'right';
  };
  if (line.kind === 'pagebreak') {
    return <div data-body-line={index} data-page-break="true" aria-hidden style={{ height: 0 }} />;
  }
  if (line.kind === 'title') {
    return (
      <p data-body-line={index} className="font-bold" style={{ textAlign: 'center', fontSize: '1.18em', lineHeight: 1.35 }}>
        {line.text}
      </p>
    );
  }
  if (line.kind === 'heading') {
    return (
      <p data-body-line={index} className="font-semibold" style={{ textAlign: 'center', lineHeight: 1.35 }}>
        {line.text}
      </p>
    );
  }
  if (line.kind === 'bullet') {
    return (
      <div data-body-line={index} className="flex gap-[0.6em]">
        <span aria-hidden>•</span>
        <p className="flex-1" style={{ textAlign: 'left' }}>
          {line.text}
        </p>
      </div>
    );
  }
  const kind = classifyOfficialLine(line.text);
  if (kind === 'decision') {
    return (
      <p data-body-line={index} className="font-bold" style={{ textAlign: 'center', letterSpacing: '0.08em' }}>
        {line.text}
      </p>
    );
  }
  if (kind === 'label') {
    const colon = line.text.indexOf(':');
    return (
      <p data-body-line={index} style={{ textAlign: 'left' }}>
        <strong>{line.text.slice(0, colon)}</strong>
        {line.text.slice(colon)}
      </p>
    );
  }
  if (kind === 'diktum') {
    const colon = line.text.indexOf(':');
    return (
      <div data-body-line={index} className="flex gap-[0.6em]" style={{ textAlign: 'justify' }}>
        <strong className="shrink-0">{line.text.slice(0, colon + 1)}</strong>
        <span className="flex-1">{line.text.slice(colon + 1).trim()}</span>
      </div>
    );
  }
  return (
    <p data-body-line={index} style={{ textAlign: alignOf() }}>
      {line.text}
    </p>
  );
}

/** Blok tanda tangan (tidak pernah terpotong antarhalaman). */
function DocSignatureBlock({ snapshot, firstOnPage = false }: { snapshot: DocSnapshot; firstOnPage?: boolean }) {
  const s = snapshot.style;
  const letterPlace = placeFromAddress(snapshot.place);
  const regencyPlace = regencyFromPlace(snapshot.place);
  const isDecisionDoc = snapshot.bodyLines.some((line) => {
    const kind = classifyOfficialLine(line.text);
    return kind === 'decision' || kind === 'diktum';
  });
  return (
    <div className={firstOnPage ? 'flex' : 'mt-[10mm] flex'} style={{ justifyContent: s.signatoryPosition === 'left' ? 'flex-start' : 'flex-end' }}>
      <div style={{ width: '55%' }}>
        {isDecisionDoc ? (
          <div style={{ textAlign: 'left' }}>
            <p>Ditetapkan di : {regencyPlace || letterPlace || '–'}</p>
            <p>Pada tanggal : {formatTanggalPanjang(snapshot.docDate, s.dateFormat)}</p>
          </div>
        ) : (
          <p style={{ textAlign: 'left' }}>
            {[letterPlace, formatTanggalPanjang(snapshot.docDate, s.dateFormat)].filter(Boolean).join(', ')}
          </p>
        )}
        <p style={{ textAlign: 'left' }}>{snapshot.signatory.role},</p>
        {s.showStampArea && (
          <div
            aria-hidden
            className="flex items-center justify-center text-center"
            style={{ height: '22mm', border: '1px dashed #94a3b8', color: '#94a3b8', fontSize: '0.75em', margin: '2mm 0' }}
          >
            Area stempel
          </div>
        )}
        <div style={{ height: s.showStampArea ? '4mm' : '16mm' }} />
        <p className="font-bold underline" style={{ textAlign: 'left' }}>
          {snapshot.signatory.name}
        </p>
        {snapshot.signatory.nip && (
          <p style={{ textAlign: 'left' }}>NIP. {snapshot.signatory.nip}</p>
        )}
      </div>
    </div>
  );
}

/** Isi satu halaman kertas sesuai rencana pemenggalan. */
function DocPageContent({
  snapshot,
  plan,
  pageIndex,
  pageCount,
  onLogoLoad
}: {
  snapshot: DocSnapshot;
  plan: DocPagePlan;
  pageIndex: number;
  pageCount: number;
  onLogoLoad?: () => void;
}) {
  const s = snapshot.style;
  const isLast = pageIndex === pageCount - 1;
  const signatureFirst = pageIndex > 0 && !plan.recipient && plan.bodyEnd === plan.bodyStart;
  const indices: number[] = [];
  for (let i = plan.bodyStart; i < plan.bodyEnd; i++) indices.push(i);
  return (
    <div className="relative flex h-full flex-col" style={{ color: '#111111' }}>
      {pageIndex === 0 && s.headerEnabled && <DocKopBlock snapshot={snapshot} onLogoLoad={onLogoLoad} />}
      {pageIndex === 0 && <DocMetaBlock snapshot={snapshot} />}
      {plan.recipient && <DocRecipientBlock snapshot={snapshot} />}
      <div className="space-y-[0.6em]">
        {indices.map((i) => (
          <DocBodyLine key={i} snapshot={snapshot} line={snapshot.bodyLines[i]} index={i} />
        ))}
      </div>
      {plan.signature && <DocSignatureBlock snapshot={snapshot} firstOnPage={signatureFirst} />}
      {isLast && (
        <div className="mt-auto pt-[6mm]">
          {s.footerText && (
            <p className="text-center" style={{ fontSize: '0.75em', color: '#475569' }}>
              {s.footerText}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Memenggal dokumen menjadi halaman-halaman setinggi kertas yang dipakai:
 * tinggi tiap blok diukur pada lebar isi kertas yang sebenarnya, lalu baris
 * badan mengalir halaman demi halaman. Pratinjau, cetak, dan PDF memakai
 * pecahan yang sama persis.
 */
function DocPages({
  snapshot,
  renderPage
}: {
  snapshot: DocSnapshot;
  renderPage: (content: ReactNode, pageIndex: number, pageCount: number) => ReactNode;
}) {
  const s = snapshot.style;
  const paperPxW = snapshot.paper.widthMm * 3.779527559;
  const paperPxH = snapshot.paper.heightMm * 3.779527559;
  const contentW = Math.max(50, paperPxW - (s.marginLeftMm + s.marginRightMm) * 3.779527559);
  const contentH = Math.max(50, paperPxH - (s.marginTopMm + s.marginBottomMm) * 3.779527559);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const measuredKeyRef = useRef('');
  const [nonce, setNonce] = useState(0);
  const bumpLogo = () => setNonce((n) => n + 1);
  const [plans, setPlans] = useState<DocPagePlan[]>(() => [
    { recipient: Boolean(snapshot.recipient), bodyStart: 0, bodyEnd: snapshot.bodyLines.length, signature: true }
  ]);
  const snapshotKey = JSON.stringify(snapshot);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const key = `${snapshotKey}|${nonce}`;
    if (measuredKeyRef.current === key) return;
    measuredKeyRef.current = key;
    const unit = (name: string) => host.querySelector<HTMLElement>(`[data-doc-unit="${name}"]`);
    const sigEl = unit('signature');
    if (!sigEl) return;
    const bodyEls = Array.from(host.querySelectorAll<HTMLElement>('[data-body-line]'));
    const firstBodyTop = bodyEls[0]?.offsetTop;
    const recipientEl = unit('recipient');
    const preludeEnd = recipientEl?.offsetTop ?? firstBodyTop ?? sigEl.offsetTop;
    const bodyHeights = bodyEls.map(
      (el, i) => (i + 1 < bodyEls.length ? bodyEls[i + 1].offsetTop : sigEl.offsetTop) - el.offsetTop
    );
    setPlans(
      paginateDocPages({
        contentHeight: contentH,
        preludeHeight: preludeEnd,
        recipientHeight: recipientEl ? (firstBodyTop ?? sigEl.offsetTop) - recipientEl.offsetTop : undefined,
        bodyHeights,
        pageBreaks: snapshot.bodyLines.map((l) => l.kind === 'pagebreak'),
        signatureHeight: sigEl.offsetHeight
      })
    );
  }, [snapshotKey, nonce, contentH, snapshot.bodyLines]);

  return (
    <>
      <div
        ref={hostRef}
        aria-hidden
        className="doc-measure-host"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: contentW,
          visibility: 'hidden',
          pointerEvents: 'none',
          fontFamily: s.fontFamily,
          fontSize: `${s.fontSize * (96 / 72)}px`,
          lineHeight: s.lineSpacing
        }}
      >
        <div className="flex flex-col" style={{ color: '#111111' }}>
          {s.headerEnabled && (
            <div data-doc-unit="kop">
              <DocKopBlock snapshot={snapshot} onLogoLoad={bumpLogo} />
            </div>
          )}
          <div data-doc-unit="meta">
            <DocMetaBlock snapshot={snapshot} />
          </div>
          {snapshot.recipient && (
            <div data-doc-unit="recipient">
              <DocRecipientBlock snapshot={snapshot} />
            </div>
          )}
          <div className="space-y-[0.6em]">
            {snapshot.bodyLines.map((line, i) => (
              <DocBodyLine key={i} snapshot={snapshot} line={line} index={i} />
            ))}
          </div>
          <div data-doc-unit="signature">
            <DocSignatureBlock snapshot={snapshot} />
          </div>
        </div>
      </div>
      {plans.map((plan, i) => (
        <Fragment key={i}>
          {renderPage(
            <DocPageContent snapshot={snapshot} plan={plan} pageIndex={i} pageCount={plans.length} onLogoLoad={bumpLogo} />,
            i,
            plans.length
          )}
        </Fragment>
      ))}
    </>
  );
}

/** Bingkai pratinjau kertas dengan zoom mengikuti lebar container; halaman berlebih ditampilkan di bawahnya. */
function DocPreviewFrame({ snapshot, zoomPct = 100 }: { snapshot: DocSnapshot; zoomPct?: number }) {
  const [ref, width] = useMeasuredWidth();
  const paperPxW = snapshot.paper.widthMm * 3.779527559;
  const paperPxH = snapshot.paper.heightMm * 3.779527559;
  const frameW = Math.max(220, width * (zoomPct / 100));
  const scale = frameW / paperPxW;
  const s = snapshot.style;
  return (
    <div ref={ref} className="w-full overflow-x-auto pb-2">
      <div className="mx-auto flex flex-col items-center gap-4" style={{ width: frameW }}>
        <DocPages
          snapshot={snapshot}
          renderPage={(content) => (
            <div className="relative shrink-0" style={{ width: frameW, height: paperPxH * scale }}>
              <div
                className="absolute left-0 top-0 origin-top-left bg-white shadow-xl ring-1 ring-slate-200"
                style={{
                  width: paperPxW,
                  height: paperPxH,
                  padding: `${s.marginTopMm * 3.779527559}px ${s.marginRightMm * 3.779527559}px ${s.marginBottomMm * 3.779527559}px ${s.marginLeftMm * 3.779527559}px`,
                  boxSizing: 'border-box',
                  fontFamily: s.fontFamily,
                  fontSize: `${s.fontSize * (96 / 72)}px`,
                  lineHeight: s.lineSpacing,
                  transform: `scale(${scale})`
                }}
              >
                {content}
              </div>
            </div>
          )}
        />
      </div>
    </div>
  );
}

interface TemplateFormState {
  name: string;
  categoryId: string;
  code: string;
  description: string;
  paperFormat: DocTemplate['paper_format'];
  customWidthMm: number;
  customHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  fontFamily: string;
  fontSize: number;
  lineSpacing: number;
  alignment: DocTemplate['alignment'];
  headerEnabled: boolean;
  headerLine: boolean;
  headerLineWidth: number;
  footerText: string;
  showPageNumbers: boolean;
  showStampArea: boolean;
  signatoryPosition: 'right' | 'left';
  dateFormat: DocTemplate['date_format'];
  bodyTemplate: string;
  isActive: boolean;
}

function blankTemplateForm(defaultPaper: string, categoryId: string): TemplateFormState {
  const paper = DOC_PAPER_SIZES[defaultPaper as keyof typeof DOC_PAPER_SIZES] ?? DOC_PAPER_SIZES.A4;
  return {
    name: '',
    categoryId,
    code: '',
    description: '',
    paperFormat: (['A4', 'F4', 'A3'].includes(defaultPaper) ? defaultPaper : 'A4') as DocTemplate['paper_format'],
    customWidthMm: paper.widthMm,
    customHeightMm: paper.heightMm,
    marginTopMm: 20,
    marginRightMm: 20,
    marginBottomMm: 20,
    marginLeftMm: 20,
    fontFamily: DOC_FONT_OPTIONS[0].stack,
    fontSize: 12,
    lineSpacing: 1.5,
    alignment: 'justify',
    headerEnabled: true,
    headerLine: true,
    headerLineWidth: 2,
    footerText: '',
    showPageNumbers: true,
    showStampArea: false,
    signatoryPosition: 'right',
    dateFormat: 'long',
    bodyTemplate: '',
    isActive: true
  };
}

export function SiasDocumentsPage() {
  const { profile } = useAuth();
  const canManage = isSuperAdmin(profile ?? {});
  const actorName = profile?.full_name ?? profile?.email ?? 'Pengguna';
  const actorId = profile?.id ?? null;
  const workflowSubject = {
    role: profile?.role,
    staff_category: profile?.staff_category,
    is_super_admin: profile?.is_super_admin
  };
  // Hak tulis modul SIAS; aksi persetujuan tetap lewat RPC sias_apply_workflow.
  const canWrite = canWriteModule(workflowSubject, 'sias');

  const { data, loading, error, reload } = useAsyncData(async () => {
    const [categories, templates, documents, sequences, auditLogs, settings, students, teachers, staff] =
      await Promise.all([
        getDocCategories().catch(() => null),
        getDocTemplates().catch(() => null),
        getSiasDocuments().catch(() => null),
        getDocSequences().catch(() => []),
        getDocAuditLogs().catch(() => []),
        getSchoolSettings().catch(() => null),
        getStudents().catch(() => []),
        getTeachers().catch(() => []),
        getSiasStaffForDocs().catch(() => [] as SiasStaff[])
      ]);
    return {
      categories: categories ?? [],
      templates: templates ?? [],
      documents: documents ?? [],
      sequences,
      auditLogs,
      settings,
      students,
      teachers,
      staff,
      dbReady: categories !== null && templates !== null
    };
  }, []);

  const [tab, setTab] = useState<Tab>('dashboard');
  const [actionError, setActionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // ---- 상태 buat dokumen ----
  const [categoryId, setCategoryId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docDate, setDocDate] = useState(todayInJakarta());
  const [docPlace, setDocPlace] = useState('');
  const [docAttachment, setDocAttachment] = useState('');
  const [signatoryName, setSignatoryName] = useState('');
  const [signatoryRole, setSignatoryRole] = useState('Kepala Sekolah');
  const [signatoryNip, setSignatoryNip] = useState('');
  const [dataValues, setDataValues] = useState<Record<string, string>>({});
  const [previewZoom, setPreviewZoom] = useState(100);
  const [printSnapshot, setPrintSnapshot] = useState<DocSnapshot | null>(null);

  // ---- pustaka ----
  const [libQuery, setLibQuery] = useState('');
  const [libCategory, setLibCategory] = useState('');

  // ---- arsip ----
  const [arcQuery, setArcQuery] = useState('');
  const [arcCategory, setArcCategory] = useState('');
  const [arcYear, setArcYear] = useState('');
  const [arcStatus, setArcStatus] = useState('');
  const [detailDoc, setDetailDoc] = useState<SiasDocument | null>(null);
  const [previewModal, setPreviewModal] = useState<{ title: string; snapshot: DocSnapshot; doc: SiasDocument | null } | null>(null);
  const [previewModalZoom, setPreviewModalZoom] = useState(100);
  const [samplePdf, setSamplePdf] = useState<{ title: string; url: string | null } | null>(null);
  const [detailAttachments, setDetailAttachments] = useState<import('../../lib/siasDocuments').DocAttachment[]>([]);
  const [versionsFor, setVersionsFor] = useState<DocTemplate | null>(null);
  const [versions, setVersions] = useState<import('../../lib/siasDocuments').DocTemplateVersion[]>([]);

  // ---- editor template ----
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplForm, setTplForm] = useState<TemplateFormState>(() => blankTemplateForm('A4', ''));
  const [tplFields, setTplFields] = useState<DocFieldDef[]>([]);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  // ---- pengaturan ----
  const [settingsForm, setSettingsForm] = useState({
    school_name: '',
    foundation_name: '',
    doc_header_identity: '',
    doc_signers: [] as DocSignerProfile[],
    address: '',
    phone: '',
    email: '',
    website: '',
    principal_name: '',
    doc_institution_code: 'SMP.45.3',
    doc_default_paper: 'A4'
  });
  const [catForm, setCatForm] = useState<{
    id: string | null;
    name: string;
    code: string;
    institution_code: string;
    number_format: string;
    description: string;
    sort_order: number;
    is_active: boolean;
  }>({ id: null, name: '', code: '', institution_code: '', number_format: '{seq:03}/{code}/{inst}/{roman}/{year}', description: '', sort_order: 0, is_active: true });

  const categories = useMemo(() => data?.categories ?? [], [data?.categories]);
  const templates = useMemo(() => data?.templates ?? [], [data?.templates]);
  const documents = useMemo(() => data?.documents ?? [], [data?.documents]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const settingsLite = useMemo(
    () => ({
      schoolName: data?.settings?.school_name ?? '',
      foundationName: data?.settings?.foundation_name ?? '',
      identityLine:
        (data?.settings?.doc_header_identity ?? '').trim() ||
        composeSchoolIdentity({
          nss: data?.settings?.nss,
          nds: data?.settings?.nds,
          nisNumber: data?.settings?.nis_number,
          npsn: data?.settings?.npsn
        }),
      accreditation: data?.settings?.accreditation ?? '',
      address: data?.settings?.address ?? '',
      phone: data?.settings?.phone ?? '',
      email: data?.settings?.email ?? '',
      website: data?.settings?.website ?? '',
      principalName: data?.settings?.principal_name ?? '',
      logoUrl: schoolLogoUrlWithFallback(data?.settings?.logo_path ?? null, data?.settings?.updated_at)
    }),
    [data?.settings]
  );

  useEffect(() => {
    if (!data?.settings) return;
    setSettingsForm({
      school_name: data.settings.school_name,
      foundation_name: data.settings.foundation_name ?? '',
      doc_header_identity: data.settings.doc_header_identity ?? '',
      doc_signers: Array.isArray(data.settings.doc_signers) ? data.settings.doc_signers : [],
      address: data.settings.address ?? '',
      phone: data.settings.phone ?? '',
      email: data.settings.email ?? '',
      website: data.settings.website ?? '',
      principal_name: data.settings.principal_name ?? '',
      doc_institution_code: data.settings.doc_institution_code ?? 'SMP.45.3',
      doc_default_paper: data.settings.doc_default_paper ?? 'A4'
    });
    setSignatoryName((prev) => prev || data.settings?.principal_name || '');
    setDocPlace((prev) => prev || placeFromAddress(data.settings?.address ?? ''));
  }, [data?.settings]);

  const logAudit = async (action: string, doc: SiasDocument | null, details?: Record<string, unknown>) => {
    try {
      await insertDocAudit({
        document_id: doc?.id ?? null,
        template_id: doc?.template_id ?? null,
        letter_number: doc?.letter_number ?? '',
        action,
        actor_id: actorId,
        actor_name: actorName,
        details: details ?? {}
      });
    } catch {
      // audit bersifat pencatatan; kegagalannya tidak menghentikan alur utama
    }
  };

  const run = async (fn: () => Promise<void>, success?: string) => {
    setBusy(true);
    setActionError(null);
    setMessage(null);
    try {
      await fn();
      if (success) setMessage(success);
      reload();
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const applyWorkflow = async (doc: SiasDocument, action: DocWorkflowAction) => {
    const current = workflowStatusOf(doc);
    const next = nextWorkflowStatus(current, action);
    if (!next) return;
    let note = '';
    if (action === 'revision') {
      const input = window.prompt('Catatan revisi untuk pembuat dokumen:');
      if (input === null) return;
      note = input.trim();
      if (!note) {
        setActionError('Catatan revisi wajib diisi.');
        return;
      }
    }
    if (action === 'reopen' && !window.confirm('Buka kembali dokumen yang sudah disetujui untuk diperiksa ulang?')) return;
    await runDocAction(async () => {
      const updated = await applySiasWorkflow(doc.id, action, note);
      await logAudit(
        action === 'submit'
          ? 'submitted_review'
          : action === 'approve'
            ? 'approved'
            : action === 'revision'
              ? 'revision_requested'
              : 'reopened',
        updated,
        { note }
      );
      if (detailDoc?.id === doc.id) setDetailDoc(updated);
    }, 'Status pemeriksaan diperbarui.');
  };

  // ---------- Buat / edit dokumen ----------
  const selectedTemplate = templateById.get(templateId) ?? null;
  const selectedCategory = categoryById.get(categoryId) ?? null;

  const openCreateForTemplate = (tpl: DocTemplate) => {
    setEditingDocId(null);
    setCategoryId(tpl.category_id);
    setTemplateId(tpl.id);
    const initial: Record<string, string> = {};
    for (const field of tpl.fields_schema ?? []) initial[field.key] = '';
    setDataValues(initial);
    setTab('buat');
  };

  const deriveRecipient = () =>
    dataValues['nama_penerima'] || dataValues['nama_instansi'] || dataValues['pihak_menerima'] || dataValues['nama_orang_tua'] || '';

  const currentSnapshot = (letterNumber: string | null): DocSnapshot | null => {
    if (!selectedTemplate) return null;
    return buildDocumentSnapshot({
      template: selectedTemplate,
      categoryName: selectedCategory?.name ?? '',
      data: dataValues,
      settings: settingsLite,
      letterNumber,
      docDate,
      place: docPlace,
      title: docTitle,
      attachment: docAttachment,
      recipient: deriveRecipient(),
      signatory: { name: signatoryName, role: signatoryRole, nip: signatoryNip }
    });
  };

  const validateForm = (): string | null => {
    if (!selectedTemplate) return 'Pilih template dokumen terlebih dahulu.';
    if (!docTitle.trim()) return 'Perihal/judul dokumen wajib diisi.';
    for (const field of selectedTemplate.fields_schema ?? []) {
      if (field.required && !String(dataValues[field.key] ?? '').trim()) return `Kolom "${field.label}" wajib diisi.`;
    }
    return null;
  };

  const saveDraft = async (): Promise<SiasDocument> => {
    if (!selectedTemplate || !selectedCategory) throw new Error('Pilih kategori dan template terlebih dahulu.');
    const invalid = validateForm();
    if (invalid) throw new Error(invalid);
    const existing = editingDocId ? documents.find((d) => d.id === editingDocId) : undefined;
    if (existing && existing.status === 'issued') {
      throw new Error('Dokumen yang sudah diterbitkan tidak dapat diubah. Buat dokumen baru dari template yang sama bila perlu versi lain.');
    }
    const payload: Record<string, unknown> = {
      template_id: selectedTemplate.id,
      template_version: selectedTemplate.current_version,
      template_name: selectedTemplate.name,
      category_id: selectedCategory.id,
      title: docTitle.trim(),
      doc_date: docDate,
      recipient: deriveRecipient(),
      signatory_name: signatoryName.trim(),
      signatory_role: signatoryRole.trim() || 'Kepala Sekolah',
      signatory_nip: signatoryNip.trim(),
      status: existing?.status === 'issued' ? 'issued' : 'draft',
      data: dataValues,
      snapshot: currentSnapshot(existing?.letter_number ?? null)
    };
    if (editingDocId) {
      const updated = await updateSiasDocument(editingDocId, payload);
      await logAudit('updated_draft', updated);
      return updated;
    }
    const created = await createSiasDocument(payload, actorId);
    await logAudit('created_draft', created);
    setEditingDocId(created.id);
    return created;
  };

  const publishSnapshot = async (doc: SiasDocument): Promise<SiasDocument> => {
    const tpl = doc.template_id ? templateById.get(doc.template_id) : undefined;
    const cat = categoryById.get(doc.category_id);
    if (!tpl || !cat || !doc.snapshot) throw new Error('Template dokumen tidak tersedia untuk diterbitkan.');
    const year = Number(doc.doc_date.slice(0, 4)) || new Date().getFullYear();
    const month = Number(doc.doc_date.slice(5, 7)) || 1;
    const seq = await nextLetterNumberSeq(cat.id, year);
    const letter = formatLetterNumber(cat.number_format || '{seq:03}/{code}/{inst}/{roman}/{year}', {
      seq,
      code: tpl.code || cat.code || '',
      institution: cat.institution_code || data?.settings?.doc_institution_code || 'SMP.45.3',
      year,
      month
    });
    const snap: DocSnapshot = {
      ...doc.snapshot,
      letterNumber: letter,
      bodyLines: renderBodyLines(doc.snapshot.bodyTemplate ?? '', {
        ...doc.snapshot.data,
        nomor_surat: letter,
        tanggal_surat: formatTanggalPanjang(doc.snapshot.docDate, doc.snapshot.style.dateFormat)
      })
    };
    const updated = await updateSiasDocument(doc.id, {
      status: 'issued',
      letter_number: letter,
      number_seq: seq,
      issued_at: new Date().toISOString(),
      issued_by: actorId,
      snapshot: snap
    });
    await logAudit('issued', updated, { seq });
    return updated;
  };

  const handleSaveDraft = () =>
    run(async () => {
      await saveDraft();
    }, 'Draft disimpan. Nomor surat belum diberikan sampai diterbitkan.');

  const handlePublishCurrent = () =>
    run(async () => {
      if (!canWrite) throw new Error('Penerbitan hanya dapat dilakukan oleh Administrator/TAU.');
      const saved = await saveDraft();
      const issued = await publishSnapshot(saved);
      setEditingDocId(issued.id);
      setMessage(`Dokumen diterbitkan dengan nomor ${issued.letter_number}.`);
    });

  const loadDocForEdit = (doc: SiasDocument) => {
    setEditingDocId(doc.id);
    setCategoryId(doc.category_id);
    setTemplateId(doc.template_id ?? '');
    setDocTitle(doc.title);
    setDocDate(doc.doc_date);
    setDocPlace(doc.snapshot?.place ?? '');
    setDocAttachment(doc.snapshot?.attachment ?? '');
    setSignatoryName(doc.signatory_name);
    setSignatoryRole(doc.signatory_role);
    setSignatoryNip(doc.signatory_nip);
    const initial: Record<string, string> = {};
    for (const [key, value] of Object.entries(doc.data ?? {})) initial[key] = String(value ?? '');
    setDataValues(initial);
    setTab('buat');
  };

  // ---------- Cetak / PDF / DOCX ----------
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const printSnapshotNow = (snapshot: DocSnapshot, doc: SiasDocument | null) => {
    setPrintSnapshot(snapshot);
    void logAudit('printed', doc);
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => window.setTimeout(() => window.print(), 150))
    );
  };

  const buildSnapshotPdf = async (snapshot: DocSnapshot, pixelRatio: number, quality: number) => {
    const pageEls = Array.from(document.querySelectorAll<HTMLElement>('.sias-doc-page'));
    if (!pageEls.length) throw new Error('Lembar cetak belum siap. Coba lagi.');
    document.body.classList.add('pdf-exporting');
    try {
      await wait(80);
      const { toJpeg } = await import('html-to-image');
      const { jsPDF } = await import('jspdf');
      const { widthMm, heightMm } = snapshot.paper;
      const orientation = widthMm >= heightMm ? 'landscape' : 'portrait';
      const pdf = new jsPDF({ orientation, unit: 'mm', format: [widthMm, heightMm] });
      for (let i = 0; i < pageEls.length; i++) {
        const img = await toJpeg(pageEls[i], { pixelRatio, quality, backgroundColor: '#ffffff' });
        if (i > 0) pdf.addPage([widthMm, heightMm], orientation);
        pdf.addImage(img, 'JPEG', 0, 0, widthMm, heightMm);
      }
      return pdf;
    } finally {
      document.body.classList.remove('pdf-exporting');
    }
  };

  const downloadPdf = async (snapshot: DocSnapshot, doc: SiasDocument | null) => {
    setPrintSnapshot(snapshot);
    await wait(300);
    const pdf = await buildSnapshotPdf(snapshot, 2.5, 0.95);
    const baseName = sanitizeFileName(snapshot.letterNumber || snapshot.title || snapshot.templateName);
    pdf.save(`${baseName}.pdf`);
    archiveToDriveInBackground(
      pdf.output('blob'),
      siasFolderFor(snapshot.categoryName, snapshot.docDate.slice(0, 4), true),
      datedDriveFileName(snapshot.docDate, `${baseName}.pdf`)
    );
    await logAudit('downloaded_pdf', doc);
  };

  const downloadDocx = async (snapshot: DocSnapshot, doc: SiasDocument | null) => {
    const blob = buildDocxBlob(snapshotToDocxLines(snapshot));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFileName(snapshot.letterNumber || snapshot.title || snapshot.templateName)}.docx`;
    a.click();
    URL.revokeObjectURL(url);
    archiveToDriveInBackground(
      blob,
      siasFolderFor(snapshot.categoryName, snapshot.docDate.slice(0, 4), true),
      datedDriveFileName(snapshot.docDate, `${sanitizeFileName(snapshot.letterNumber || snapshot.title || snapshot.templateName)}.docx`)
    );
    await logAudit('downloaded_docx', doc);
  };

  const runDocAction = (fn: () => Promise<void>, success?: string) => run(fn, success);

  // ---------- Arsip ----------
  const archiveYears = useMemo(
    () => Array.from(new Set(documents.map((d) => d.doc_date.slice(0, 4)))).sort().reverse(),
    [documents]
  );
  const filteredDocs = documents.filter((doc) => {
    if (arcCategory && doc.category_id !== arcCategory) return false;
    if (arcYear && !doc.doc_date.startsWith(arcYear)) return false;
    if (arcStatus && doc.status !== arcStatus) return false;
    if (arcQuery.trim()) {
      const q = arcQuery.trim().toLowerCase();
      const hay = `${doc.letter_number ?? ''} ${doc.title} ${doc.recipient} ${doc.template_name}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  useEffect(() => {
    if (!detailDoc) return;
    let alive = true;
    getDocAttachments(detailDoc.id)
      .then((rows) => {
        if (alive) setDetailAttachments(rows);
      })
      .catch(() => {
        if (alive) setDetailAttachments([]);
      });
    return () => {
      alive = false;
    };
  }, [detailDoc]);

  const cancelDocument = (doc: SiasDocument) =>
    runDocAction(async () => {
      if (!canWrite) throw new Error('Pembatalan hanya dapat dilakukan oleh Administrator/TU.');
      const reason = window.prompt('Alasan pembatalan (nomor surat tetap tercatat):', '');
      if (reason === null) return;
      const updated = await updateSiasDocument(doc.id, {
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_by: actorId,
        cancel_reason: reason.trim()
      });
      await logAudit('cancelled', updated, { reason: reason.trim() });
      if (detailDoc?.id === doc.id) setDetailDoc(updated);
    }, 'Dokumen dibatalkan. Nomornya tetap tercatat di riwayat.');

  // ---------- Editor template ----------
  const openEditor = (tpl: DocTemplate | null) => {
    setEditingTemplateId(tpl?.id ?? null);
    if (tpl) {
      setTplForm({
        name: tpl.name,
        categoryId: tpl.category_id,
        code: tpl.code,
        description: tpl.description,
        paperFormat: tpl.paper_format === 'CUSTOM' ? 'CUSTOM' : tpl.paper_format,
        customWidthMm: Number(tpl.paper_width_mm),
        customHeightMm: Number(tpl.paper_height_mm),
        marginTopMm: Number(tpl.margin_top_mm),
        marginRightMm: Number(tpl.margin_right_mm),
        marginBottomMm: Number(tpl.margin_bottom_mm),
        marginLeftMm: Number(tpl.margin_left_mm),
        fontFamily: tpl.font_family,
        fontSize: Number(tpl.font_size),
        lineSpacing: Number(tpl.line_spacing),
        alignment: tpl.alignment,
        headerEnabled: tpl.header_enabled,
        headerLine: tpl.header_line,
        headerLineWidth: Number(tpl.header_line_width),
        footerText: tpl.footer_text,
        showPageNumbers: tpl.show_page_numbers,
        showStampArea: tpl.show_stamp_area,
        signatoryPosition: tpl.signatory_position,
        dateFormat: tpl.date_format,
        bodyTemplate: tpl.body_template,
        isActive: tpl.is_active
      });
      setTplFields(normalizeFieldsSchema(tpl.fields_schema));
    } else {
      setTplForm(blankTemplateForm(data?.settings?.doc_default_paper ?? 'A4', categories[0]?.id ?? ''));
      setTplFields([]);
    }
    setTab('editor');
  };

  const buildTemplateInput = (tpl: DocTemplate | null): DocTemplateInput => {
    const paper =
      tplForm.paperFormat === 'CUSTOM'
        ? { widthMm: tplForm.customWidthMm, heightMm: tplForm.customHeightMm }
        : DOC_PAPER_SIZES[tplForm.paperFormat];
    return {
      category_id: tplForm.categoryId,
      name: tplForm.name.trim(),
      code: tplForm.code.trim(),
      description: tplForm.description.trim(),
      paper_format: tplForm.paperFormat,
      paper_width_mm: paper.widthMm,
      paper_height_mm: paper.heightMm,
      margin_top_mm: tplForm.marginTopMm,
      margin_right_mm: tplForm.marginRightMm,
      margin_bottom_mm: tplForm.marginBottomMm,
      margin_left_mm: tplForm.marginLeftMm,
      font_family: tplForm.fontFamily,
      font_size: tplForm.fontSize,
      line_spacing: tplForm.lineSpacing,
      alignment: tplForm.alignment,
      header_enabled: tplForm.headerEnabled,
      header_line: tplForm.headerLine,
      header_line_width: tplForm.headerLineWidth,
      footer_text: tplForm.footerText,
      show_page_numbers: tplForm.showPageNumbers,
      show_stamp_area: tplForm.showStampArea,
      signatory_position: tplForm.signatoryPosition,
      date_format: tplForm.dateFormat,
      body_template: tplForm.bodyTemplate,
      fields_schema: normalizeFieldsSchema(tplFields),
      is_system: tpl?.is_system ?? false,
      is_active: tplForm.isActive
    };
  };

  const insertVariable = (key: string) => {
    const ta = bodyRef.current;
    const insert = `{{${key}}}`;
    if (!ta) {
      setTplForm((prev) => ({ ...prev, bodyTemplate: prev.bodyTemplate + insert }));
      return;
    }
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? start;
    const next = ta.value.slice(0, start) + insert + ta.value.slice(end);
    setTplForm((prev) => ({ ...prev, bodyTemplate: next }));
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start + insert.length, start + insert.length);
    });
  };

  const saveTemplate = () =>
    run(async () => {
      if (!canManage) throw new Error('Pengelolaan template hanya untuk Super Administrator.');
      if (!tplForm.name.trim()) throw new Error('Nama template wajib diisi.');
      if (!tplForm.categoryId) throw new Error('Pilih kategori template terlebih dahulu.');
      if (editingTemplateId) {
        const existing = templateById.get(editingTemplateId) ?? null;
        const saved = await updateDocTemplateWithVersion(editingTemplateId, buildTemplateInput(existing), actorId);
        await insertDocAudit({
          template_id: saved.id,
          action: 'template_saved',
          actor_id: actorId,
          actor_name: actorName,
          details: { version: saved.current_version }
        });
      } else {
        const created = await createDocTemplate(buildTemplateInput(null), actorId);
        await insertDocAudit({
          template_id: created.id,
          action: 'template_created',
          actor_id: actorId,
          actor_name: actorName,
          details: { version: created.current_version }
        });
      }
      setTab('pustaka');
    }, 'Template disimpan sebagai versi baru.');

  const openVersions = async (tpl: DocTemplate) => {
    setVersionsFor(tpl);
    try {
      setVersions(await getDocTemplateVersions(tpl.id));
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  };

  // ---------- Pengaturan ----------
  const saveDocSettings = () =>
    run(async () => {
      if (!canManage) throw new Error('Pengaturan dokumen hanya untuk Super Administrator.');
      const client = requireSupabase();
      const current = data?.settings;
      const { error: saveError } = await client.from('school_settings').upsert({
        id: 'main',
        school_name: settingsForm.school_name.trim() || current?.school_name || 'Sekolah',
        foundation_name: settingsForm.foundation_name.trim(),
        principal_name: settingsForm.principal_name.trim(),
        doc_institution_code: settingsForm.doc_institution_code.trim() || 'SMP.45.3',
        doc_default_paper: settingsForm.doc_default_paper,
        address: settingsForm.address.trim() || null,
        doc_header_identity: settingsForm.doc_header_identity.trim(),
        doc_signers: settingsForm.doc_signers,
        npsn: current?.npsn ?? null,
        phone: settingsForm.phone.trim() || null,
        email: settingsForm.email.trim() || null,
        website: settingsForm.website.trim() || null,
        logo_path: current?.logo_path ?? null,
        school_lat: current?.school_lat ?? null,
        school_lng: current?.school_lng ?? null,
        geofence_radius_m: current?.geofence_radius_m ?? 100,
        geofence_enabled: current?.geofence_enabled ?? false,
        updated_by: actorId,
        updated_at: new Date().toISOString()
      });
      if (saveError) throw new Error(errorMessage(saveError));
    }, 'Pengaturan dokumen disimpan.');

  const patchSigner = (index: number, patch: Partial<DocSignerProfile>) =>
    setSettingsForm((prev) => ({
      ...prev,
      doc_signers: prev.doc_signers.map((item, i) => (i === index ? { ...item, ...patch } : item))
    }));

  const saveCategory = () =>
    run(async () => {
      if (!canManage) throw new Error('Pengelolaan kategori hanya untuk Super Administrator.');
      if (!catForm.name.trim()) throw new Error('Nama kategori wajib diisi.');
      const payload = {
        name: catForm.name.trim(),
        code: catForm.code.trim().toUpperCase(),
        institution_code: catForm.institution_code.trim(),
        number_format: catForm.number_format.trim() || '{seq:03}/{code}/{inst}/{roman}/{year}',
        description: catForm.description.trim(),
        sort_order: catForm.sort_order,
        is_active: catForm.is_active
      };
      if (catForm.id) await updateDocCategory(catForm.id, payload);
      else await createDocCategory(payload);
      setCatForm({ id: null, name: '', code: '', institution_code: '', number_format: '{seq:03}/{code}/{inst}/{roman}/{year}', description: '', sort_order: 0, is_active: true });
    }, 'Kategori disimpan.');

  const resetSequence = (category: DocCategory) =>
    run(async () => {
      if (!canManage) throw new Error('Reset penomoran hanya untuk Super Administrator.');
      const yearText = window.prompt('Reset nomor tahun berapa?', String(new Date().getFullYear()));
      if (yearText === null) return;
      const year = Number(yearText);
      if (!Number.isFinite(year)) throw new Error('Tahun tidak valid.');
      if (!window.confirm(`Urutan nomor ${category.name} tahun ${year} akan dimulai lagi dari 1. Nomor yang sudah terbit tidak diubah. Lanjutkan?`)) return;
      await resetDocSequence(category.id, year);
      await insertDocAudit({
        action: 'number_reset',
        actor_id: actorId,
        actor_name: actorName,
        details: { category: category.name, year }
      });
    }, 'Urutan nomor direset.');

  const studentOptions = useMemo(
    () => (data?.students ?? []).filter((s) => s.is_active).map((s) => s.full_name).sort((a, b) => a.localeCompare(b, 'id')),
    [data?.students]
  );
  const teacherOptions = useMemo(() => {
    const names = new Set<string>();
    for (const s of data?.staff ?? []) if (s.full_name) names.add(s.full_name);
    for (const t of data?.teachers ?? []) if (t.full_name) names.add(t.full_name);
    if (data?.settings?.principal_name) names.add(data.settings.principal_name);
    return [...names].sort((a, b) => a.localeCompare(b, 'id'));
  }, [data?.staff, data?.teachers, data?.settings]);

  const renderDocField = (field: DocFieldDef) => {
    const value = dataValues[field.key] ?? '';
    const set = (v: string) => setDataValues((prev) => ({ ...prev, [field.key]: v }));
    const label = field.required ? `${field.label} *` : field.label;
    if (field.type === 'textarea') {
      return (
        <Field key={field.key} label={label} hint={fieldHelp(field)}>
          <TextareaInput rows={4} value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
        </Field>
      );
    }
    if (field.type === 'date') {
      return (
        <Field key={field.key} label={label} hint={fieldHelp(field)}>
          <TextInput type="date" value={value} onChange={(e) => set(e.target.value)} />
        </Field>
      );
    }
    if (field.type === 'number') {
      return (
        <Field key={field.key} label={label} hint={fieldHelp(field)}>
          <TextInput type="number" value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
        </Field>
      );
    }
    if (field.type === 'select' || field.type === 'student' || field.type === 'teacher') {
      const options = field.type === 'student' ? studentOptions : field.type === 'teacher' ? teacherOptions : field.options ?? [];
      return (
        <Field key={field.key} label={label} hint={fieldHelp(field)}>
          <SelectInput value={value} onChange={(e) => set(e.target.value)}>
            <option value="">— Pilih —</option>
            {options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </SelectInput>
        </Field>
      );
    }
    return (
      <Field key={field.key} label={label} hint={fieldHelp(field)}>
        <TextInput value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
      </Field>
    );
  };

  /** Snapshot contoh untuk pratinjau template: data contoh yang wajar per jenis kolom. */
  const sampleSnapshotForTemplate = (tpl: DocTemplate): DocSnapshot => {
    const sample: Record<string, string> = {};
    for (const field of tpl.fields_schema ?? []) {
      if (field.type === 'date') sample[field.key] = todayInJakarta();
      else if (field.type === 'student') sample[field.key] = studentOptions[0] ?? 'Nama Siswa Contoh';
      else if (field.type === 'teacher') sample[field.key] = teacherOptions[0] ?? settingsLite.principalName ?? 'Nama Guru Contoh';
      else if (field.type === 'select') sample[field.key] = field.options?.[0] ?? '';
      else if (field.type === 'number') sample[field.key] = '1';
      else if (field.type === 'textarea') sample[field.key] = '- Contoh isi untuk kolom ' + field.label;
      else sample[field.key] = field.label + ' contoh';
    }
    const recipient =
      sample['nama_penerima'] || sample['nama_instansi'] || sample['pihak_menerima'] || sample['nama_orang_tua'] || '';
    return buildDocumentSnapshot({
      template: tpl,
      categoryName: categoryById.get(tpl.category_id)?.name ?? '',
      data: sample,
      settings: settingsLite,
      letterNumber: null,
      docDate: todayInJakarta(),
      place: (settingsLite.address.split('-')[0] ?? '').trim(),
      title: sample['perihal'] || tpl.name,
      attachment: '',
      recipient,
      signatory: {
        name: settingsLite.principalName || 'Nama Kepala Sekolah',
        role: 'Kepala Sekolah',
        nip: ''
      }
    });
  };

  const closeSamplePdf = () => {
    setSamplePdf((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  /** Contoh PDF template dengan data simulasi, ditampilkan langsung di aplikasi. */
  const openSamplePdf = async (tpl: DocTemplate) => {
    const snapshot = sampleSnapshotForTemplate(tpl);
    setSamplePdf({ title: tpl.name, url: null });
    setPrintSnapshot(snapshot);
    await wait(300);
    try {
      const pdf = await buildSnapshotPdf(snapshot, 2, 0.92);
      const url = URL.createObjectURL(pdf.output('blob'));
      setSamplePdf((prev) => (prev ? { ...prev, url } : prev));
    } catch (caught) {
      setSamplePdf(null);
      setActionError(errorMessage(caught));
    } finally {
      document.body.classList.remove('pdf-exporting');
      setPrintSnapshot(null);
    }
  };

  const guided = guidedProgress(selectedTemplate?.fields_schema ?? [], dataValues);

  const liveSnapshot = selectedTemplate ? currentSnapshot(editingDocId ? (documents.find((d) => d.id === editingDocId)?.letter_number ?? null) : null) : null;
  const issuedCount = documents.filter((d) => d.status === 'issued').length;
  const draftCount = documents.filter((d) => d.status === 'draft').length;
  const keluarCount = documents.filter((d) => categoryById.get(d.category_id)?.name === 'Surat Keluar').length;

  return (
    <>
      <PageHeader
        title="Dokumen Administrasi (SIAS)"
        subtitle="Template, generator, penomoran, dan arsip dokumen resmi sekolah."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setTab('pustaka')}>
              <BookOpen className="h-4 w-4" aria-hidden /> Pustaka Template
            </Button>
            <Button onClick={() => setTab('buat')}>
              <FileText className="h-4 w-4" aria-hidden /> Buat Dokumen
            </Button>
          </div>
        }
      />
      <ErrorBanner message={error ?? actionError} />
      {message && <p className="mb-4 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 ring-1 ring-emerald-200">{message}</p>}
      {data && !data.dbReady && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
          <p className="font-semibold">Tabel dokumen belum tersedia di database.</p>
          <p className="mt-1">
            Jalankan migrasi <strong>20261213000023_sias_documents.sql</strong> dan <strong>20261213000024_sias_doc_templates_seed.sql</strong> di
            Supabase SQL Editor, lalu tekan Coba lagi. File-nya ada di folder <span className="font-mono">supabase/migrations</span> proyek ini.
          </p>
          <Button variant="secondary" className="mt-2" onClick={reload}>
            Coba lagi
          </Button>
        </div>
      )}
      {loading && <LoadingState />}
      {!loading && data && (
        <>
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Modul dokumen">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                    tab === item.id ? 'bg-brand-600 text-white shadow-sm' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden /> {item.label}
                </button>
              );
            })}
          </div>

          {tab === 'dashboard' && (
            <div className="space-y-4">
              <SummaryPanel>
                <StorageBar
                  label="Status dokumen"
                  segments={
                    [
                    { label: 'Diterbitkan', value: issuedCount, color: '#1e4fd6' },
                    { label: 'Draft', value: draftCount, color: '#94a3b8' },
                    { label: 'Menunggu', value: documents.filter((d) => workflowStatusOf(d) === 'submitted').length, color: '#d97706' },
                    { label: 'Batal', value: documents.filter((d) => d.status === 'cancelled').length, color: '#e11d48' },
                    ]
                  }
                />
                <SummaryRows
                  rows={
                    [
                    { label: 'Total dokumen', value: documents.length },
                    { label: 'Surat keluar', value: keluarCount },
                    ]
                  }
                />
              </SummaryPanel>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Dokumen terbaru</h2>
                  {documents.slice(0, 8).length === 0 ? (
                    <EmptyState title="Belum ada dokumen" description="Buat dokumen pertama dari tab Buat Dokumen." />
                  ) : (
                    <div className="space-y-2">
                      {documents.slice(0, 8).map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            setDetailDoc(doc);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-left hover:bg-brand-50"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-slate-800">{doc.title || doc.template_name}</span>
                            <span className="block text-xs text-slate-500">
                              {doc.letter_number ?? 'Belum ada nomor'} · {doc.doc_date}
                            </span>
                          </span>
                          <Badge tone={statusTone(doc.status)}>{STATUS_LABELS[doc.status]}</Badge>
                        </button>
                      ))}
                    </div>
                  )}
                </Card>
                <Card>
                  <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Aktivitas dokumen terbaru</h2>
                  {(data.auditLogs ?? []).slice(0, 8).length === 0 ? (
                    <EmptyState title="Belum ada aktivitas" description="Aktivitas penerbitan, pembatalan, cetak, dan unduhan akan tercatat di sini." />
                  ) : (
                    <div className="space-y-2">
                      {(data.auditLogs ?? []).slice(0, 8).map((log) => (
                        <div key={log.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                          <span className="min-w-0 truncate">
                            <span className="font-semibold text-slate-800">{log.action}</span>{' '}
                            <span className="text-slate-500">
                              {log.letter_number || ''} · {log.actor_name}
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-slate-400">{log.created_at.slice(0, 10)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}

          {tab === 'buat' && (
            <div className="grid items-start gap-4 xl:grid-cols-2">
              <Card>
                <h2 className="mb-3 font-heading text-base font-bold text-slate-900">{editingDocId ? 'Ubah dokumen' : 'Buat dokumen baru'}</h2>
                <div className="space-y-3">
                  <FormSection title="Dokumen" description="Pilih kategori/template lalu isi identitas surat.">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Kategori">
                      <SelectInput
                        value={categoryId}
                        onChange={(e) => {
                          setCategoryId(e.target.value);
                          setTemplateId('');
                          setEditingDocId(null);
                        }}
                      >
                        <option value="">— Pilih kategori —</option>
                        {categories.filter((c) => c.is_active).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                    <Field label="Template">
                      <SelectInput
                        value={templateId}
                        onChange={(e) => {
                          const tpl = templateById.get(e.target.value);
                          setTemplateId(e.target.value);
                          if (tpl) setCategoryId(tpl.category_id);
                          setEditingDocId(null);
                          const initial: Record<string, string> = {};
                          for (const field of tpl?.fields_schema ?? []) initial[field.key] = '';
                          setDataValues(initial);
                        }}
                      >
                        <option value="">— Pilih template —</option>
                        {templates
                          .filter((t) => t.is_active && (!categoryId || t.category_id === categoryId))
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} (v{t.current_version})
                            </option>
                          ))}
                      </SelectInput>
                    </Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Perihal / judul dokumen *">
                      <TextInput value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Perihal surat" />
                    </Field>
                    <Field label="Tanggal surat">
                      <TextInput type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
                    </Field>
                    <Field label="Tempat surat (untuk blok tanda tangan)">
                      <TextInput value={docPlace} onChange={(e) => setDocPlace(e.target.value)} placeholder="Lamongan" />
                    </Field>
                    <Field label="Lampiran (opsional)">
                      <TextInput value={docAttachment} onChange={(e) => setDocAttachment(e.target.value)} placeholder="Sesuai keperluan" />
                    </Field>
                  </div>
                  </FormSection>
                  <FormSection title="Isi dokumen" description="Kolom mengikuti template yang dipilih; wajib terisi ditandai *.">
                  {selectedTemplate && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
                        <span>Kelengkapan kolom wajib</span>
                        <span>
                          {guided.filled}/{guided.total} · {guided.percent}%
                        </span>
                      </div>
                      <div
                        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
                        role="progressbar"
                        aria-label="Kelengkapan kolom wajib"
                        aria-valuenow={guided.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700 transition-all"
                          style={{ width: `${guided.percent}%` }}
                        />
                      </div>
                      {guided.missing.length > 0 ? (
                        <p className="mt-1.5 text-[11px] font-medium text-amber-700">
                          Belum diisi: {guided.missing.join(', ')}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-[11px] font-medium text-emerald-700">
                          Semua kolom wajib sudah terisi.
                        </p>
                      )}
                      <details className="mt-2 text-[11px] text-slate-500">
                        <summary className="cursor-pointer font-semibold">Langkah pengisian</summary>
                        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                          {GUIDED_STEPS.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      </details>
                    </div>
                  )}
                  {selectedTemplate && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(selectedTemplate.fields_schema ?? []).map((field) => renderDocField(field))}
                    </div>
                  )}
                  </FormSection>
                  <FormSection title="Penandatangan" description="Pilih profil tersimpan atau isi manual; blok ini tampil di atas tanda tangan.">
                    <div>
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Penandatangan</p>
                    <div className="mb-3 max-w-md">
                      <Field
                        label="Profil penandatangan"
                        hint="Diatur di Pengaturan Dokumen; pilih untuk mengisi nama, jabatan, dan NIP."
                      >
                        <SelectInput
                          value=""
                          onChange={(event) => {
                            const signer = (data?.settings?.doc_signers ?? []).find(
                              (item) => item.id === event.target.value
                            );
                            if (!signer) return;
                            setSignatoryName(signer.name);
                            setSignatoryRole(signer.role);
                            setSignatoryNip(signer.nip);
                          }}
                        >
                          <option value="">– Pilih profil –</option>
                          {(data?.settings?.doc_signers ?? []).map((signer) => (
                            <option key={signer.id} value={signer.id}>
                              {signer.label} · {signer.name}
                            </option>
                          ))}
                        </SelectInput>
                      </Field>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Nama penandatangan">
                        <TextInput value={signatoryName} onChange={(e) => setSignatoryName(e.target.value)} />
                      </Field>
                      <Field label="Jabatan">
                        <TextInput value={signatoryRole} onChange={(e) => setSignatoryRole(e.target.value)} />
                      </Field>
                      <Field label="NIP (opsional)">
                        <TextInput value={signatoryNip} onChange={(e) => setSignatoryNip(e.target.value)} />
                      </Field>
                    </div>
                    </div>
                  </FormSection>
                  {!selectedTemplate && (
                    <p className="text-sm text-slate-500">Pilih kategori dan template terlebih dahulu — formulir isian akan muncul sesuai kebutuhan template tersebut.</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => void runDocAction(handleSaveDraft)} loading={busy} disabled={!selectedTemplate || !canWrite}>
                      <Save className="h-4 w-4" aria-hidden /> Simpan Draft
                    </Button>
                    <Button onClick={() => void runDocAction(handlePublishCurrent)} loading={busy} disabled={!selectedTemplate || !canWrite}>
                      <FileText className="h-4 w-4" aria-hidden /> Terbitkan (beri nomor)
                    </Button>
                    {liveSnapshot && (
                      <>
                        <Button
                          variant="secondary"
                          onClick={() => printSnapshotNow(liveSnapshot, editingDocId ? documents.find((d) => d.id === editingDocId) ?? null : null)}
                        >
                          <Printer className="h-4 w-4" aria-hidden /> Cetak pratinjau
                        </Button>
                        <Button variant="secondary" onClick={() => void runDocAction(() => downloadPdf(liveSnapshot, editingDocId ? documents.find((d) => d.id === editingDocId) ?? null : null))}>
                          <Download className="h-4 w-4" aria-hidden /> PDF
                        </Button>
                        <Button variant="secondary" onClick={() => void runDocAction(() => downloadDocx(liveSnapshot, editingDocId ? documents.find((d) => d.id === editingDocId) ?? null : null))}>
                          <Download className="h-4 w-4" aria-hidden /> DOCX
                        </Button>
                      </>
                    )}
                  </div>
                  {!canWrite && <p className="text-xs text-slate-500">Penyimpanan dan penerbitan dokumen hanya untuk kategori dengan hak tulis SIAS. Akun Anda dapat melihat pratinjau dan arsip.</p>}
                </div>
              </Card>
              <Card>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-base font-bold text-slate-900">Pratinjau dokumen</h2>
                  <div className="flex items-center gap-1" aria-label="Perbesaran pratinjau">
                    <Button variant="secondary" onClick={() => setPreviewZoom((z) => Math.max(50, z - 10))}>−</Button>
                    <span className="w-12 text-center text-xs font-semibold text-slate-600">{previewZoom}%</span>
                    <Button variant="secondary" onClick={() => setPreviewZoom((z) => Math.min(200, z + 10))}>+</Button>
                  </div>
                </div>
                {liveSnapshot ? (
                  <DocPreviewFrame snapshot={liveSnapshot} zoomPct={previewZoom} />
                ) : (
                  <EmptyState title="Belum ada pratinjau" description="Pilih template untuk melihat bentuk dokumennya secara nyata." />
                )}
                <p className="mt-2 text-xs text-slate-500">
                  Pratinjau memakai ukuran kertas template ({selectedTemplate ? `${selectedTemplate.paper_width_mm} × ${selectedTemplate.paper_height_mm} mm` : '—'}). Nomor surat diberikan saat diterbitkan.
                </p>
              </Card>
            </div>
          )}

          {tab === 'pustaka' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[220px] flex-1">
                  <TextInput value={libQuery} onChange={(e) => setLibQuery(e.target.value)} placeholder="Cari template…" aria-label="Cari template" />
                </div>
                <SelectInput value={libCategory} onChange={(e) => setLibCategory(e.target.value)} className="max-w-64">
                  <option value="">Semua kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectInput>
                {canManage && (
                  <Button
                    onClick={() => {
                      openEditor(null);
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden /> Template baru
                  </Button>
                )}
              </div>
              {templates.filter(
                (t) =>
                  (!libCategory || t.category_id === libCategory) &&
                  (!libQuery.trim() || `${t.name} ${t.description} ${t.code}`.toLowerCase().includes(libQuery.trim().toLowerCase()))
              ).length === 0 ? (
                <EmptyState title="Tidak ada template" description="Coba kata pencarian lain, atau buat template baru oleh Super Administrator." />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {templates
                    .filter(
                      (t) =>
                        (!libCategory || t.category_id === libCategory) &&
                        (!libQuery.trim() || `${t.name} ${t.description} ${t.code}`.toLowerCase().includes(libQuery.trim().toLowerCase()))
                    )
                    .map((tpl) => (
                      <Card key={tpl.id}>
                        <div
                          aria-hidden
                          className="mb-3 h-2 rounded-full"
                          style={{ background: `linear-gradient(90deg, ${tpl.code ? '#1e4fd6' : '#0ea5b7'}, #f59e0b)` }}
                        />
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <p className="min-w-0 flex-1 truncate font-heading text-sm font-bold text-slate-900">{tpl.name}</p>
                          {tpl.is_system && <Badge tone="info">Bawaan</Badge>}
                          {!tpl.is_active && <Badge tone="danger">Nonaktif</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          {categoryById.get(tpl.category_id)?.name ?? '—'} · {tpl.paper_width_mm} × {tpl.paper_height_mm} mm · v{tpl.current_version}
                        </p>
                        <p className="mt-1 line-clamp-2 min-h-8 text-xs text-slate-600">{tpl.description || '—'}</p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setPreviewModal({ title: tpl.name, snapshot: sampleSnapshotForTemplate(tpl), doc: null });
                              setPreviewModalZoom(100);
                            }}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden /> Pratinjau
                          </Button>
                          <Button variant="secondary" onClick={() => void openSamplePdf(tpl)}>
                            <Download className="h-3.5 w-3.5" aria-hidden /> Contoh PDF
                          </Button>
                          <Button onClick={() => openCreateForTemplate(tpl)} disabled={!tpl.is_active}>
                            <FileText className="h-3.5 w-3.5" aria-hidden /> Gunakan
                          </Button>
                          {canManage && (
                            <>
                              <Button variant="secondary" onClick={() => openEditor(tpl)}>
                                <Pencil className="h-3.5 w-3.5" aria-hidden /> Editor
                              </Button>
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  void runDocAction(async () => {
                                    await duplicateDocTemplate(tpl.id, actorId);
                                  }, 'Template diduplikasi.')
                                }
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden /> Duplikat
                              </Button>
                              <Button variant="ghost" onClick={() => void openVersions(tpl)}>
                                <History className="h-3.5 w-3.5" aria-hidden /> Riwayat versi
                              </Button>
                              <Button
                                variant="ghost"
                                onClick={() =>
                                  void runDocAction(async () => {
                                    const client = requireSupabase();
                                    const { error: updError } = await client
                                      .from('sias_doc_templates')
                                      .update({ is_active: !tpl.is_active, updated_at: new Date().toISOString() })
                                      .eq('id', tpl.id);
                                    if (updError) throw new Error(errorMessage(updError));
                                  })
                                }
                              >
                                {tpl.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                              </Button>
                              {!tpl.is_system && (
                                <Button
                                  variant="ghost"
                                  className="text-rose-700 hover:bg-rose-50"
                                  onClick={() =>
                                    void runDocAction(async () => {
                                      if (!window.confirm(`Hapus template ${tpl.name}?`)) return;
                                      await deleteDocTemplate(tpl.id);
                                    }, 'Template dihapus.')
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Hapus
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </Card>
                    ))
                  }
                </div>
              )}
            </div>
          )}

          {tab === 'arsip' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[220px] flex-1">
                  <TextInput value={arcQuery} onChange={(e) => setArcQuery(e.target.value)} placeholder="Cari nomor, perihal, atau penerima…" aria-label="Cari arsip" />
                </div>
                <SelectInput value={arcCategory} onChange={(e) => setArcCategory(e.target.value)} className="max-w-56">
                  <option value="">Semua kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectInput>
                <SelectInput value={arcYear} onChange={(e) => setArcYear(e.target.value)} className="max-w-36">
                  <option value="">Semua tahun</option>
                  {archiveYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </SelectInput>
                <SelectInput value={arcStatus} onChange={(e) => setArcStatus(e.target.value)} className="max-w-44">
                  <option value="">Semua status</option>
                  <option value="draft">Draft</option>
                  <option value="issued">Diterbitkan</option>
                  <option value="cancelled">Dibatalkan</option>
                </SelectInput>
              </div>
              {filteredDocs.length === 0 ? (
                <EmptyState title="Tidak ada dokumen" description="Belum ada dokumen yang cocok dengan filter. Buat dokumen baru dari tab Buat Dokumen." />
              ) : (
                <div className="space-y-2">
                  {filteredDocs.map((doc) => (
                    <div key={doc.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900">{doc.title || doc.template_name}</p>
                        <p className="truncate text-xs text-slate-500">
                          {doc.letter_number ?? 'Belum ada nomor'} · {categoryById.get(doc.category_id)?.name ?? '—'} · {doc.doc_date}
                          {doc.recipient ? ` · ${doc.recipient}` : ''}
                        </p>
                      </div>
                      <Badge tone={statusTone(doc.status)}>{STATUS_LABELS[doc.status]}</Badge>
                      {workflowStatusOf(doc) !== 'draft' && (
                        <Badge tone={DOC_WORKFLOW_STATUSES[workflowStatusOf(doc)].tone}>
                          {DOC_WORKFLOW_STATUSES[workflowStatusOf(doc)].label}
                        </Badge>
                      )}
                      <Button
                        variant="secondary"
                        disabled={!doc.snapshot}
                        title={doc.snapshot ? 'Pratinjau surat' : 'Pratinjau belum tersedia untuk dokumen ini'}
                        onClick={() => {
                          if (!doc.snapshot) return;
                          setPreviewModal({ title: doc.letter_number || doc.title || doc.template_name, snapshot: doc.snapshot, doc });
                          setPreviewModalZoom(100);
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden /> Pratinjau
                      </Button>
                      <Button variant="secondary" onClick={() => setDetailDoc(doc)}>
                        Detail
                      </Button>
                      {doc.status === 'draft' && (
                        <Button variant="secondary" onClick={() => loadDocForEdit(doc)} disabled={!canWrite}>
                          Ubah
                        </Button>
                      )}
                      {doc.snapshot && (
                        <>
                          <Button variant="ghost" onClick={() => printSnapshotNow(doc.snapshot as DocSnapshot, doc)}>
                            <Printer className="h-3.5 w-3.5" aria-hidden /> Cetak
                          </Button>
                          <Button variant="ghost" onClick={() => void runDocAction(() => downloadPdf(doc.snapshot as DocSnapshot, doc))}>
                            <Download className="h-3.5 w-3.5" aria-hidden /> PDF
                          </Button>
                          <Button variant="ghost" onClick={() => void runDocAction(() => downloadDocx(doc.snapshot as DocSnapshot, doc))}>
                            DOCX
                          </Button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'penomoran' && (
            <div className="space-y-4">
              <Card>
                <h2 className="mb-3 font-heading text-sm font-bold text-slate-900">Urutan nomor per kategori</h2>
                <div className="space-y-2">
                  {categories.map((cat) => {
                    const seqs = (data?.sequences ?? []).filter((s) => s.category_id === cat.id);
                    const issued = documents.filter((d) => d.category_id === cat.id && d.status === 'issued').length;
                    const cancelled = documents.filter((d) => d.category_id === cat.id && d.status === 'cancelled').length;
                    return (
                      <div key={cat.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-800">
                            {cat.name} <span className="font-mono text-xs text-slate-400">{cat.code || '(tanpa kode)'}</span>
                          </p>
                          <p className="font-mono text-xs text-slate-500">
                            {cat.number_format} · lembaga: {cat.institution_code || data?.settings?.doc_institution_code || 'SMP.45.3'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {seqs.length === 0
                              ? 'Belum ada nomor terbit tahun ini.'
                              : seqs.map((s) => `Tahun ${s.year}: terakhir ${s.last_number}`).join(' · ')}
                            {' · '}{issued} terbit · {cancelled} dibatalkan
                          </p>
                        </div>
                        {canManage && (
                          <Button variant="secondary" onClick={() => void resetSequence(cat)}>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset tahunan
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Format nomor diatur per kategori di tab Pengaturan Dokumen. Nomor dibuat hanya saat dokumen diterbitkan, secara atomik di database — tidak ada nomor ganda, dan nomor yang dibatalkan tidak dipakai ulang.
                </p>
              </Card>
              <Card>
                <h2 className="mb-3 font-heading text-sm font-bold text-slate-900">Riwayat nomor surat</h2>
                <div className="space-y-1.5">
                  {documents
                    .filter((d) => d.letter_number)
                    .slice(0, 30)
                    .map((doc) => (
                      <div key={doc.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm">
                        <span className="font-mono font-semibold text-slate-800">{doc.letter_number}</span>
                        <span className="min-w-0 flex-1 truncate text-slate-600">{doc.title || doc.template_name}</span>
                        <Badge tone={statusTone(doc.status)}>{STATUS_LABELS[doc.status]}</Badge>
                        <span className="text-xs text-slate-400">{doc.doc_date}</span>
                      </div>
                    ))}
                  {documents.filter((d) => d.letter_number).length === 0 && (
                    <p className="text-sm text-slate-500">Belum ada nomor surat terbit.</p>
                  )}
                </div>
              </Card>
            </div>
          )}

          {tab === 'editor' && (
            <Card>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-base font-bold text-slate-900">
                  {editingTemplateId ? 'Editor template' : 'Template baru'}
                </h2>
                {!canManage && <Badge tone="warning">Hanya Super Administrator</Badge>}
              </div>
              {!canManage ? (
                <p className="text-sm text-slate-600">Pengelolaan template hanya untuk Super Administrator. Anda tetap dapat memakai template yang ada dari tab Buat Dokumen.</p>
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label="Nama template *">
                      <TextInput value={tplForm.name} onChange={(e) => setTplForm((p) => ({ ...p, name: e.target.value }))} placeholder="Nama template" />
                    </Field>
                    <Field label="Kategori *">
                      <SelectInput value={tplForm.categoryId} onChange={(e) => setTplForm((p) => ({ ...p, categoryId: e.target.value }))}>
                        <option value="">— Pilih kategori —</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                    <Field label="Kode template (opsional, untuk nomor)">
                      <TextInput value={tplForm.code} onChange={(e) => setTplForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))} placeholder="cth. UND, SPD" />
                    </Field>
                    <Field label="Keterangan">
                      <TextInput value={tplForm.description} onChange={(e) => setTplForm((p) => ({ ...p, description: e.target.value }))} />
                    </Field>
                    <Field label="Ukuran kertas">
                      <SelectInput
                        value={tplForm.paperFormat}
                        onChange={(e) => setTplForm((p) => ({ ...p, paperFormat: e.target.value as TemplateFormState['paperFormat'] }))}
                      >
                        <option value="A4">A4 (210 × 297 mm)</option>
                        <option value="F4">F4/Folio (216 × 330 mm)</option>
                        <option value="A3">A3 (297 × 420 mm)</option>
                        <option value="CUSTOM">Kustom</option>
                      </SelectInput>
                    </Field>
                    {tplForm.paperFormat === 'CUSTOM' && (
                      <>
                        <NumberField label="Lebar kertas" unit="mm" min={80} max={420} step={1} value={tplForm.customWidthMm} onChange={(customWidthMm) => setTplForm((p) => ({ ...p, customWidthMm }))} />
                        <NumberField label="Tinggi kertas" unit="mm" min={100} max={420} step={1} value={tplForm.customHeightMm} onChange={(customHeightMm) => setTplForm((p) => ({ ...p, customHeightMm }))} />
                      </>
                    )}
                    <Field label="Font">
                      <SelectInput value={tplForm.fontFamily} onChange={(e) => setTplForm((p) => ({ ...p, fontFamily: e.target.value }))}>
                        {DOC_FONT_OPTIONS.map((f) => (
                          <option key={f.label} value={f.stack}>
                            {f.label}
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                    <NumberField label="Ukuran font" unit="pt" min={9} max={16} step={0.5} value={tplForm.fontSize} onChange={(fontSize) => setTplForm((p) => ({ ...p, fontSize }))} />
                    <NumberField label="Spasi baris" unit="x" min={1} max={2.5} step={0.1} value={tplForm.lineSpacing} onChange={(lineSpacing) => setTplForm((p) => ({ ...p, lineSpacing }))} />
                    <NumberField label="Margin atas" unit="mm" min={0} max={60} step={1} value={tplForm.marginTopMm} onChange={(marginTopMm) => setTplForm((p) => ({ ...p, marginTopMm }))} />
                    <NumberField label="Margin kanan" unit="mm" min={0} max={60} step={1} value={tplForm.marginRightMm} onChange={(marginRightMm) => setTplForm((p) => ({ ...p, marginRightMm }))} />
                    <NumberField label="Margin bawah" unit="mm" min={0} max={60} step={1} value={tplForm.marginBottomMm} onChange={(marginBottomMm) => setTplForm((p) => ({ ...p, marginBottomMm }))} />
                    <NumberField label="Margin kiri" unit="mm" min={0} max={60} step={1} value={tplForm.marginLeftMm} onChange={(marginLeftMm) => setTplForm((p) => ({ ...p, marginLeftMm }))} />
                    <Field label="Perataan isi">
                      <SelectInput value={tplForm.alignment} onChange={(e) => setTplForm((p) => ({ ...p, alignment: e.target.value as TemplateFormState['alignment'] }))}>
                        <option value="justify">Rata kiri-kanan</option>
                        <option value="left">Rata kiri</option>
                        <option value="center">Tengah</option>
                        <option value="right">Rata kanan</option>
                      </SelectInput>
                    </Field>
                    <Field label="Format tanggal">
                      <SelectInput value={tplForm.dateFormat} onChange={(e) => setTplForm((p) => ({ ...p, dateFormat: e.target.value as TemplateFormState['dateFormat'] }))}>
                        <option value="long">Panjang (17 Desember 2026)</option>
                        <option value="dmy">Tanggal/bulan/tahun (17/12/2026)</option>
                        <option value="iso">ISO (2026-12-17)</option>
                      </SelectInput>
                    </Field>
                    <Field label="Posisi tanda tangan">
                      <SelectInput value={tplForm.signatoryPosition} onChange={(e) => setTplForm((p) => ({ ...p, signatoryPosition: e.target.value as 'right' | 'left' }))}>
                        <option value="right">Kanan</option>
                        <option value="left">Kiri</option>
                      </SelectInput>
                    </Field>
                    <NumberField label="Ketebalan garis kop" unit="pt" min={0} max={6} step={0.5} value={tplForm.headerLineWidth} onChange={(headerLineWidth) => setTplForm((p) => ({ ...p, headerLineWidth }))} />
                    <Field label="Teks kaki (footer, opsional)">
                      <TextInput value={tplForm.footerText} onChange={(e) => setTplForm((p) => ({ ...p, footerText: e.target.value }))} />
                    </Field>
                  </div>
                  <div className="flex flex-wrap gap-3 text-sm text-slate-700">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={tplForm.headerEnabled} onChange={(e) => setTplForm((p) => ({ ...p, headerEnabled: e.target.checked }))} className="h-4 w-4 accent-brand-700" /> Kop surat
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={tplForm.headerLine} onChange={(e) => setTplForm((p) => ({ ...p, headerLine: e.target.checked }))} className="h-4 w-4 accent-brand-700" /> Garis kop
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={tplForm.showPageNumbers} onChange={(e) => setTplForm((p) => ({ ...p, showPageNumbers: e.target.checked }))} className="h-4 w-4 accent-brand-700" /> Nomor halaman
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={tplForm.showStampArea} onChange={(e) => setTplForm((p) => ({ ...p, showStampArea: e.target.checked }))} className="h-4 w-4 accent-brand-700" /> Area stempel
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={tplForm.isActive} onChange={(e) => setTplForm((p) => ({ ...p, isActive: e.target.checked }))} className="h-4 w-4 accent-brand-700" /> Aktif
                    </label>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-slate-700">Variabel (klik untuk menyisipkan ke badan surat)</p>
                    <div className="flex flex-wrap gap-1">
                      {DOC_VARIABLES.map((v) => (
                        <button
                          key={v.key}
                          type="button"
                          title={v.label}
                          onClick={() => insertVariable(v.key)}
                          className="rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100"
                        >
                          {`{{${v.key}}}`}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">Variabel berasal dari formulir pembuatan dokumen. Baris yang diawali “- ” tampil sebagai poin daftar.</p>
                  </div>
                  <Field label="Badan template">
                    <textarea
                      ref={bodyRef}
                      rows={12}
                      value={tplForm.bodyTemplate}
                      onChange={(e) => setTplForm((p) => ({ ...p, bodyTemplate: e.target.value }))}
                      placeholder={'Tulis badan surat dengan variabel seperti {{nama_penerima}}…'}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                    />
                  </Field>
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-700">Kolom formulir template ini</p>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          setTplFields((prev) => [
                            ...prev,
                            { key: slugifyFieldKey('Kolom baru', prev.map((f) => f.key)), label: 'Kolom baru', type: 'text' }
                          ])
                        }
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden /> Tambah kolom
                      </Button>
                    </div>
                    <div className="space-y-2">
                      {tplFields.map((field, index) => (
                        <div key={`${field.key}-${index}`} className="grid gap-2 rounded-xl border border-slate-200 p-2 sm:grid-cols-[1fr_1fr_170px_auto_auto_auto]">
                          <TextInput
                            value={field.label}
                            aria-label="Label kolom"
                            onChange={(e) =>
                              setTplFields((prev) => prev.map((f, i) => (i === index ? { ...f, label: e.target.value } : f)))
                            }
                          />
                          <TextInput
                            value={field.key}
                            aria-label="Kunci variabel"
                            onChange={(e) =>
                              setTplFields((prev) =>
                                prev.map((f, i) =>
                                  i === index ? { ...f, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') } : f
                                )
                              )
                            }
                            onBlur={(e) => {
                              if (!e.target.value.trim()) {
                                setTplFields((prev) =>
                                  prev.map((f, i) =>
                                    i === index ? { ...f, key: slugifyFieldKey(f.label, prev.filter((_, j) => j !== index).map((x) => x.key)) } : f
                                  )
                                );
                              }
                            }}
                          />
                          <SelectInput
                            value={field.type}
                            aria-label="Tipe kolom"
                            onChange={(e) =>
                              setTplFields((prev) =>
                                prev.map((f, i) => (i === index ? { ...f, type: e.target.value as DocFieldDef['type'] } : f))
                              )
                            }
                          >
                            <option value="text">Teks</option>
                            <option value="textarea">Paragraf panjang</option>
                            <option value="date">Tanggal</option>
                            <option value="number">Angka</option>
                            <option value="select">Pilihan</option>
                            <option value="student">Pilih siswa</option>
                            <option value="teacher">Pilih guru/tendik</option>
                          </SelectInput>
                          <label className="flex items-center gap-1 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={!!field.required}
                              onChange={(e) =>
                                setTplFields((prev) => prev.map((f, i) => (i === index ? { ...f, required: e.target.checked } : f)))
                              }
                              className="h-4 w-4 accent-brand-700"
                            />
                            Wajib
                          </label>
                          <Button
                            variant="ghost"
                            aria-label="Geser kolom ke atas"
                            disabled={index === 0}
                            onClick={() =>
                              setTplFields((prev) => {
                                const next = [...prev];
                                [next[index - 1], next[index]] = [next[index], next[index - 1]];
                                return next;
                              })
                            }
                          >
                            ↑
                          </Button>
                          <Button
                            variant="ghost"
                            aria-label="Hapus kolom"
                            onClick={() => setTplFields((prev) => prev.filter((_, i) => i !== index))}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          </Button>
                          {field.type === 'select' && (
                            <div className="sm:col-span-6">
                              <TextInput
                                defaultValue={(field.options ?? []).join(', ')}
                                placeholder="Pilihan dipisah koma, mis. PNS, PPPK, Honorer"
                                aria-label="Pilihan kolom"
                                onBlur={(e) =>
                                  setTplFields((prev) =>
                                    prev.map((f, i) =>
                                      i === index
                                        ? { ...f, options: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) }
                                        : f
                                    )
                                  )
                                }
                              />
                            </div>
                          )}
                        </div>
                      ))}
                      {tplFields.length === 0 && <p className="text-xs text-slate-500">Belum ada kolom formulir. Tambahkan kolom agar formulir pembuatan dokumennya terisi otomatis.</p>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => void saveTemplate()} loading={busy}>
                      <Save className="h-4 w-4" aria-hidden /> Simpan template{editingTemplateId ? ' sebagai versi baru' : ''}
                    </Button>
                    <Button variant="secondary" onClick={() => setTab('pustaka')}>
                      Kembali ke pustaka
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}

          {tab === 'pengaturan' && (
            <div className="space-y-4">
              <Card>
                <h2 className="mb-3 font-heading text-base font-bold text-slate-900">Identitas sekolah pada kop surat</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Nama sekolah">
                    <TextInput value={settingsForm.school_name} onChange={(e) => setSettingsForm((p) => ({ ...p, school_name: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Yayasan">
                    <TextInput value={settingsForm.foundation_name} onChange={(e) => setSettingsForm((p) => ({ ...p, foundation_name: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Alamat">
                    <TextInput value={settingsForm.address} onChange={(e) => setSettingsForm((p) => ({ ...p, address: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Baris identitas kop" hint="Kosongkan agar disusun otomatis dari Data Sekolah (NSS/NDS/NIS/NPSN). Akreditasi tampil pada barisnya sendiri.">
                    <TextInput value={settingsForm.doc_header_identity} onChange={(e) => setSettingsForm((p) => ({ ...p, doc_header_identity: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Telepon">
                    <TextInput value={settingsForm.phone} onChange={(e) => setSettingsForm((p) => ({ ...p, phone: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Email">
                    <TextInput type="email" value={settingsForm.email} onChange={(e) => setSettingsForm((p) => ({ ...p, email: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Website">
                    <TextInput value={settingsForm.website} onChange={(e) => setSettingsForm((p) => ({ ...p, website: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Nama kepala sekolah">
                    <TextInput value={settingsForm.principal_name} onChange={(e) => setSettingsForm((p) => ({ ...p, principal_name: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Kode lembaga penomoran" hint="Dipakai pada nomor surat bila kategori tidak mengisinya sendiri.">
                    <TextInput value={settingsForm.doc_institution_code} onChange={(e) => setSettingsForm((p) => ({ ...p, doc_institution_code: e.target.value }))} disabled={!canManage} />
                  </Field>
                  <Field label="Kertas bawaan template baru">
                    <SelectInput value={settingsForm.doc_default_paper} onChange={(e) => setSettingsForm((p) => ({ ...p, doc_default_paper: e.target.value }))} disabled={!canManage}>
                      <option value="A4">A4</option>
                      <option value="F4">F4/Folio</option>
                      <option value="A3">A3</option>
                    </SelectInput>
                  </Field>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button onClick={() => void saveDocSettings()} loading={busy} disabled={!canManage}>
                    <Save className="h-4 w-4" aria-hidden /> Simpan identitas
                  </Button>
                  {!canManage && <p className="self-center text-xs text-slate-500">Perubahan identitas hanya oleh Super Administrator.</p>}
                </div>
              </Card>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-base font-bold text-slate-900">Penandatangan tersimpan</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Profil untuk kepala sekolah, panitia, komite, pengawas sekolah, dan lainnya. Dipilih saat
                      membuat dokumen agar nama, jabatan, dan NIP terisi otomatis.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={!canManage}
                    onClick={() =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        doc_signers: [
                          ...prev.doc_signers,
                          {
                            id: `signer-${Date.now().toString(36)}`,
                            label: 'Penandatangan baru',
                            name: '',
                            role: '',
                            nip: ''
                          }
                        ]
                      }))
                    }
                  >
                    + Tambah penandatangan
                  </Button>
                </div>
                <div className="mt-3 space-y-2">
                  {settingsForm.doc_signers.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada profil penandatangan.</p>
                  ) : (
                    settingsForm.doc_signers.map((signer, index) => (
                      <div
                        key={signer.id}
                        className="grid gap-2 rounded-xl border border-slate-200 p-2 sm:grid-cols-[1fr_1.4fr_1.6fr_1fr_auto]"
                      >
                        <TextInput
                          value={signer.label}
                          disabled={!canManage}
                          aria-label="Label penandatangan"
                          placeholder="Label (Kepala Sekolah)"
                          onChange={(event) => patchSigner(index, { label: event.target.value })}
                        />
                        <TextInput
                          value={signer.name}
                          disabled={!canManage}
                          aria-label="Nama penandatangan"
                          placeholder="Nama"
                          onChange={(event) => patchSigner(index, { name: event.target.value })}
                        />
                        <TextInput
                          value={signer.role}
                          disabled={!canManage}
                          aria-label="Jabatan penandatangan"
                          placeholder="Jabatan"
                          onChange={(event) => patchSigner(index, { role: event.target.value })}
                        />
                        <TextInput
                          value={signer.nip}
                          disabled={!canManage}
                          aria-label="NIP penandatangan"
                          placeholder="NIP"
                          onChange={(event) => patchSigner(index, { nip: event.target.value })}
                        />
                        <Button
                          variant="ghost"
                          className="text-rose-700 hover:bg-rose-50"
                          disabled={!canManage}
                          aria-label={`Hapus ${signer.label}`}
                          onClick={() =>
                            setSettingsForm((prev) => ({
                              ...prev,
                              doc_signers: prev.doc_signers.filter((_, i) => i !== index)
                            }))
                          }
                        >
                          Hapus
                        </Button>
                      </div>
                    ))
                  )}
                </div>
                <div className="mt-3">
                  <Button onClick={() => void saveDocSettings()} loading={busy} disabled={!canManage}>
                    <Save className="h-4 w-4" aria-hidden /> Simpan penandatangan
                  </Button>
                </div>
              </Card>
              <Card>
                <h2 className="mb-3 font-heading text-base font-bold text-slate-900">Kategori dokumen & format penomoran</h2>
                {canManage ? (
                  <>
                    <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <TextInput value={catForm.name} onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))} placeholder="Nama kategori" aria-label="Nama kategori" />
                      <TextInput value={catForm.code} onChange={(e) => setCatForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))} placeholder="Kode (cth. SK)" aria-label="Kode kategori" />
                      <TextInput value={catForm.institution_code} onChange={(e) => setCatForm((p) => ({ ...p, institution_code: e.target.value }))} placeholder="Kode lembaga (opsional)" aria-label="Kode lembaga kategori" />
                      <TextInput value={catForm.number_format} onChange={(e) => setCatForm((p) => ({ ...p, number_format: e.target.value }))} placeholder="Format nomor" aria-label="Format nomor" />
                      <TextInput value={catForm.description} onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))} placeholder="Keterangan (opsional)" aria-label="Keterangan kategori" />
                      <NumberField label="Urutan" min={0} max={99} step={1} value={catForm.sort_order} onChange={(sort_order) => setCatForm((p) => ({ ...p, sort_order }))} />
                      <label className="flex items-center gap-1.5 self-end pb-2 text-sm text-slate-700">
                        <input type="checkbox" checked={catForm.is_active} onChange={(e) => setCatForm((p) => ({ ...p, is_active: e.target.checked }))} className="h-4 w-4 accent-brand-700" /> Aktif
                      </label>
                      <div className="flex gap-2 self-end pb-1">
                        <Button onClick={() => void saveCategory()} loading={busy}>
                          {catForm.id ? 'Simpan kategori' : 'Tambah kategori'}
                        </Button>
                        {catForm.id && (
                          <Button variant="ghost" onClick={() => setCatForm({ id: null, name: '', code: '', institution_code: '', number_format: '{seq:03}/{code}/{inst}/{roman}/{year}', description: '', sort_order: 0, is_active: true })}>
                            Batal edit
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="mb-3 text-[11px] text-slate-500">
                      Token format: <span className="font-mono">{'{seq:03}'}</span> urutan 3 digit, <span className="font-mono">{'{code}'}</span> kode kategori/template,{' '}
                      <span className="font-mono">{'{inst}'}</span> kode lembaga, <span className="font-mono">{'{roman}'}</span> bulan Romawi,{' '}
                      <span className="font-mono">{'{year}'}</span> tahun.
                    </p>
                  </>
                ) : (
                  <p className="mb-3 text-xs text-slate-500">Pengelolaan kategori hanya oleh Super Administrator.</p>
                )}
                <div className="space-y-2">
                  {categories.map((cat) => (
                    <div key={cat.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-800">
                          {cat.name} <span className="font-mono text-xs text-slate-400">{cat.code || '(tanpa kode)'}</span>
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          {cat.number_format} · {templates.filter((t) => t.category_id === cat.id).length} template
                        </p>
                      </div>
                      {!cat.is_active && <Badge tone="danger">Nonaktif</Badge>}
                      {canManage && (
                        <>
                          <Button
                            variant="secondary"
                            onClick={() =>
                              setCatForm({
                                id: cat.id,
                                name: cat.name,
                                code: cat.code,
                                institution_code: cat.institution_code,
                                number_format: cat.number_format,
                                description: cat.description,
                                sort_order: cat.sort_order,
                                is_active: cat.is_active
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden /> Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            className="text-rose-700 hover:bg-rose-50"
                            onClick={() =>
                              void run(async () => {
                                if (!window.confirm(`Hapus kategori ${cat.name}? Template di dalamnya harus dipindah/dihapus dulu.`)) return;
                                await deleteDocCategory(cat.id);
                              }, 'Kategori dihapus.')
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Hapus
                          </Button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      <Modal title={previewModal ? `Pratinjau — ${previewModal.title}` : 'Pratinjau'} open={previewModal !== null} onClose={() => setPreviewModal(null)}>
        {previewModal && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                {previewModal.doc
                  ? 'Tampilan persis seperti hasil cetak dokumen ini.'
                  : 'Pratinjau contoh dari template — isinya data contoh, bukan data asli.'}
              </p>
              <div className="flex items-center gap-1" aria-label="Perbesaran pratinjau">
                <Button variant="secondary" onClick={() => setPreviewModalZoom((z) => Math.max(50, z - 10))}>−</Button>
                <span className="w-12 text-center text-xs font-semibold text-slate-600">{previewModalZoom}%</span>
                <Button variant="secondary" onClick={() => setPreviewModalZoom((z) => Math.min(200, z + 10))}>+</Button>
              </div>
            </div>
            <DocPreviewFrame snapshot={previewModal.snapshot} zoomPct={previewModalZoom} />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => printSnapshotNow(previewModal.snapshot, previewModal.doc)}>
                <Printer className="h-3.5 w-3.5" aria-hidden /> Cetak
              </Button>
              <Button variant="secondary" onClick={() => void runDocAction(() => downloadPdf(previewModal.snapshot, previewModal.doc))}>
                <Download className="h-3.5 w-3.5" aria-hidden /> Unduh PDF
              </Button>
              <Button variant="secondary" onClick={() => void runDocAction(() => downloadDocx(previewModal.snapshot, previewModal.doc))}>
                Unduh DOCX
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal title="Detail dokumen" open={detailDoc !== null} onClose={() => setDetailDoc(null)}>
        {detailDoc && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusTone(detailDoc.status)}>{STATUS_LABELS[detailDoc.status]}</Badge>
              <span className="font-mono text-sm font-semibold text-slate-800">{detailDoc.letter_number ?? 'Belum ada nomor'}</span>
              <span className="text-xs text-slate-500">
                {detailDoc.template_name} v{detailDoc.template_version ?? '—'} · {detailDoc.doc_date}
              </span>
              <Badge tone={DOC_WORKFLOW_STATUSES[workflowStatusOf(detailDoc)].tone}>
                {DOC_WORKFLOW_STATUSES[workflowStatusOf(detailDoc)].label}
              </Badge>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Pemeriksaan dokumen</span>
                  <Badge tone={DOC_WORKFLOW_STATUSES[workflowStatusOf(detailDoc)].tone}>
                    {DOC_WORKFLOW_STATUSES[workflowStatusOf(detailDoc)].label}
                  </Badge>
                  {detailDoc.workflow_actor && (
                    <span className="text-[11px] text-slate-500">
                      {detailDoc.workflow_actor}
                      {detailDoc.workflow_updated_at ? ` · ${detailDoc.workflow_updated_at.slice(0, 10)}` : ''}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableWorkflowActions(workflowStatusOf(detailDoc))
                    .filter((spec) =>
                      canApplyWorkflowAction(workflowSubject, workflowStatusOf(detailDoc), spec.action)
                    )
                    .map((spec) => (
                      <Button
                        key={spec.action}
                        variant={spec.action === 'approve' ? 'primary' : 'secondary'}
                        onClick={() => void applyWorkflow(detailDoc, spec.action)}
                      >
                        {spec.label}
                      </Button>
                    ))}
                </div>
              </div>
              {detailDoc.workflow_note && (
                <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
                  Catatan: {detailDoc.workflow_note}
                </p>
              )}
            </div>
            {detailDoc.snapshot ? (
              <DocPreviewFrame snapshot={detailDoc.snapshot as DocSnapshot} />
            ) : (
              <p className="text-sm text-slate-500">Dokumen ini belum memiliki snapshot pratinjau. Buka dari tab Buat Dokumen untuk menyusunnya.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {detailDoc.snapshot && (
                <>
                  <Button variant="secondary" onClick={() => printSnapshotNow(detailDoc.snapshot as DocSnapshot, detailDoc)}>
                    <Printer className="h-3.5 w-3.5" aria-hidden /> Cetak ulang
                  </Button>
                  <Button variant="secondary" onClick={() => void runDocAction(() => downloadPdf(detailDoc.snapshot as DocSnapshot, detailDoc))}>
                    <Download className="h-3.5 w-3.5" aria-hidden /> Unduh PDF
                  </Button>
                  <Button variant="secondary" onClick={() => void runDocAction(() => downloadDocx(detailDoc.snapshot as DocSnapshot, detailDoc))}>
                    Unduh DOCX
                  </Button>
                </>
              )}
              {detailDoc.status === 'draft' && canWrite && (
                <>
                  <Button variant="secondary" onClick={() => { loadDocForEdit(detailDoc); setDetailDoc(null); }}>
                    Ubah draft
                  </Button>
                  <Button
                    onClick={() =>
                      void runDocAction(async () => {
                        const issued = await publishSnapshot(detailDoc);
                        setDetailDoc(issued);
                      }, 'Dokumen diterbitkan.')
                    }
                  >
                    Terbitkan
                  </Button>
                </>
              )}
              {detailDoc.status === 'issued' && canWrite && (
                <Button variant="secondary" className="text-rose-700 hover:bg-rose-50" onClick={() => void cancelDocument(detailDoc)}>
                  Batalkan penerbitan
                </Button>
              )}
              {detailDoc.status === 'draft' && canWrite && (
                <Button
                  variant="ghost"
                  className="text-rose-700 hover:bg-rose-50"
                  onClick={() =>
                    void runDocAction(async () => {
                      if (!window.confirm('Hapus draft ini secara permanen?')) return;
                      await deleteSiasDocument(detailDoc.id);
                      setDetailDoc(null);
                    }, 'Draft dihapus.')
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Hapus draft
                </Button>
              )}
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-600">Lampiran</p>
              {detailAttachments.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada lampiran.</p>
              ) : (
                <div className="space-y-1">
                  {detailAttachments.map((att) => (
                    <div key={att.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-sm">
                      <span className="min-w-0 flex-1 truncate">{att.file_name}</span>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          void (async () => {
                            try {
                              const url = await getDocAttachmentUrl(att.file_path);
                              window.open(url, '_blank');
                            } catch (caught) {
                              setActionError(errorMessage(caught));
                            }
                          })()
                        }
                      >
                        Unduh
                      </Button>
                      {canWrite && (
                        <Button
                          variant="ghost"
                          className="text-rose-600"
                          onClick={() =>
                            void runDocAction(async () => {
                              await deleteDocAttachment(att);
                              setDetailAttachments((prev) => prev.filter((a) => a.id !== att.id));
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {canWrite && (
                <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100">
                  <Plus className="h-3.5 w-3.5" aria-hidden /> Tambah lampiran
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      void runDocAction(async () => {
                        const uploaded = await uploadDocAttachment(detailDoc.id, file, actorId);
                        setDetailAttachments((prev) => [...prev, uploaded]);
                        await logAudit('attachment_added', detailDoc, { file_name: file.name });
                      }, 'Lampiran ditambahkan.');
                    }}
                  />
                </label>
              )}
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-600">Riwayat perubahan</p>
              <div className="space-y-1">
                {(data?.auditLogs ?? []).filter((l) => l.document_id === detailDoc.id).slice(0, 10).map((log) => (
                  <p key={log.id} className="rounded-lg bg-slate-50 px-2 py-1 text-xs text-slate-600">
                    <span className="font-semibold">{log.action}</span> · {log.actor_name} · {log.created_at.slice(0, 16).replace('T', ' ')}
                  </p>
                ))}
                {(data?.auditLogs ?? []).filter((l) => l.document_id === detailDoc.id).length === 0 && (
                  <p className="text-xs text-slate-500">Belum ada catatan aktivitas untuk dokumen ini.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal title={versionsFor ? `Riwayat versi — ${versionsFor.name}` : 'Riwayat versi'} open={versionsFor !== null} onClose={() => setVersionsFor(null)}>
        <div className="space-y-2">
          {versions.length === 0 && <p className="text-sm text-slate-500">Belum ada versi tersimpan. Versi sebelumnya akan otomatis tersimpan setiap template diubah.</p>}
          {versions.map((v) => (
            <div key={v.id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-800">Versi {v.version}</p>
                <p className="text-xs text-slate-500">{v.created_at.slice(0, 16).replace('T', ' ')}</p>
              </div>
              {canManage && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void run(async () => {
                      if (!window.confirm(`Pulihkan template ke versi ${v.version}? Versi saat ini tetap tersimpan di riwayat.`)) return;
                      await restoreDocTemplateVersion(v.id, actorId);
                      setVersionsFor(null);
                    }, 'Versi dipulihkan sebagai versi baru.')
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Pulihkan
                </Button>
              )}
            </div>
          ))}
        </div>
      </Modal>

      {samplePdf && (
        <Modal title={`Contoh PDF · ${samplePdf.title}`} open onClose={closeSamplePdf}>
          <div className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-amber-800 ring-1 ring-amber-200 ring-inset">
            Contoh template · Data simulasi · Belum berlaku sebagai dokumen resmi
          </div>
          {samplePdf.url ? (
            <iframe
              title={`Contoh PDF ${samplePdf.title}`}
              src={samplePdf.url}
              className="h-[65vh] w-full rounded-xl border border-slate-200"
            />
          ) : (
            <LoadingState label="Menyiapkan contoh PDF…" />
          )}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {samplePdf.url && (
              <a
                href={samplePdf.url}
                download={`contoh-${samplePdf.title.replace(/[^\w-]+/g, '-')}.pdf`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Download className="h-4 w-4" aria-hidden /> Unduh PDF contoh
              </a>
            )}
            <Button variant="secondary" onClick={closeSamplePdf}>Tutup</Button>
          </div>
        </Modal>
      )}

      {printSnapshot &&
        createPortal(
          <div className="print-sheet-root">
            <style>{`@page { size: ${printSnapshot.paper.widthMm}mm ${printSnapshot.paper.heightMm}mm; margin: 0; ${printSnapshot.style.showPageNumbers ? '@bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; }' : ''} }`}</style>
            <DocPages
              snapshot={printSnapshot}
              renderPage={(content, pageIndex, pageCount) => (
                <div
                  className="print-page sias-doc-page"
                  style={{
                    boxSizing: 'border-box',
                    width: `${printSnapshot.paper.widthMm}mm`,
                    height: `${printSnapshot.paper.heightMm}mm`,
                    padding: `${printSnapshot.style.marginTopMm}mm ${printSnapshot.style.marginRightMm}mm ${printSnapshot.style.marginBottomMm}mm ${printSnapshot.style.marginLeftMm}mm`,
                    fontFamily: printSnapshot.style.fontFamily,
                    fontSize: `${printSnapshot.style.fontSize * (96 / 72)}px`,
                    lineHeight: printSnapshot.style.lineSpacing,
                    background: '#ffffff',
                    color: '#111111',
                    position: 'relative',
                    overflow: 'hidden',
                    pageBreakAfter: pageIndex < pageCount - 1 ? 'always' : undefined,
                    breakAfter: pageIndex < pageCount - 1 ? 'page' : undefined
                  }}
                >
                  {content}
                </div>
              )}
            />
          </div>,
          document.body
        )}
    </>
  );
}
