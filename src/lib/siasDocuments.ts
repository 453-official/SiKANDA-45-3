/**
 * Tipe dan helper murni untuk modul Dokumen SIAS:
 * penomoran surat, rendering variabel template, snapshot dokumen,
 * dan pembuatan DOCX (ZIP store + CRC32, tanpa dependensi eksternal).
 */

export type DocPaperFormat = 'A4' | 'F4' | 'A3' | 'CUSTOM';
export type DocDateFormat = 'long' | 'dmy' | 'iso';
export type DocAlignment = 'left' | 'justify' | 'center' | 'right';
export type DocFieldType = 'text' | 'textarea' | 'date' | 'number' | 'select' | 'student' | 'teacher';
export type DocStatus = 'draft' | 'issued' | 'cancelled';

export interface DocCategory {
  id: string;
  name: string;
  code: string;
  institution_code: string;
  number_format: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocFieldDef {
  key: string;
  label: string;
  type: DocFieldType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
}

export interface DocTemplate {
  id: string;
  category_id: string;
  name: string;
  code: string;
  description: string;
  paper_format: DocPaperFormat;
  paper_width_mm: number;
  paper_height_mm: number;
  margin_top_mm: number;
  margin_right_mm: number;
  margin_bottom_mm: number;
  margin_left_mm: number;
  font_family: string;
  font_size: number;
  line_spacing: number;
  alignment: DocAlignment;
  header_enabled: boolean;
  header_line: boolean;
  header_line_width: number;
  footer_text: string;
  show_page_numbers: boolean;
  show_stamp_area: boolean;
  signatory_position: 'right' | 'left';
  date_format: DocDateFormat;
  body_template: string;
  fields_schema: DocFieldDef[];
  is_system: boolean;
  is_active: boolean;
  current_version: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocTemplateVersion {
  id: string;
  template_id: string;
  version: number;
  snapshot: Partial<DocTemplate>;
  created_by: string | null;
  created_at: string;
}

export interface SiasDocument {
  id: string;
  activity_id?: string | null;
  workflow_status?: string | null;
  workflow_note?: string | null;
  workflow_actor?: string | null;
  workflow_updated_at?: string | null;
  template_id: string | null;
  template_version: number | null;
  template_name: string;
  category_id: string;
  title: string;
  letter_number: string | null;
  number_seq: number | null;
  doc_date: string;
  recipient: string;
  signatory_name: string;
  signatory_role: string;
  signatory_nip: string;
  status: DocStatus;
  data: Record<string, unknown>;
  snapshot: DocSnapshot | null;
  issued_at: string | null;
  issued_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancel_reason: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocAttachment {
  id: string;
  document_id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string | null;
  created_at: string;
}

export interface DocAuditLog {
  id: number;
  document_id: string | null;
  template_id: string | null;
  letter_number: string;
  action: string;
  actor_id: string | null;
  actor_name: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DocSequence {
  id: string;
  category_id: string;
  year: number;
  last_number: number;
  updated_at: string;
}

export interface DocBodyLine {
  kind: 'p' | 'bullet' | 'title' | 'heading' | 'pagebreak';
  text: string;
}

/** Penanda pemisah halaman pada badan template (baris tersendiri). */
export const DOC_PAGE_BREAK_MARKER = '[[PAGEBREAK]]';

export interface DocSnapshot {
  templateName: string;
  categoryName: string;
  templateVersion: number;
  paper: { format: DocPaperFormat; widthMm: number; heightMm: number };
  style: {
    marginTopMm: number;
    marginRightMm: number;
    marginBottomMm: number;
    marginLeftMm: number;
    fontFamily: string;
    fontSize: number;
    lineSpacing: number;
    alignment: DocAlignment;
    headerEnabled: boolean;
    headerLine: boolean;
    headerLineWidth: number;
    footerText: string;
    showPageNumbers: boolean;
    showStampArea: boolean;
    signatoryPosition: 'right' | 'left';
    dateFormat: DocDateFormat;
  };
  kop: {
    foundationName: string;
    schoolName: string;
    identityLine: string;
    accreditation: string;
    address: string;
    phone: string;
    email: string;
    website: string;
    logoUrl: string | null;
  };
  letterNumber: string | null;
  docDate: string;
  place: string;
  title: string;
  attachment: string;
  recipient: string;
  bodyTemplate: string;
  bodyLines: DocBodyLine[];
  signatory: { name: string; role: string; nip: string };
  data: Record<string, string>;
}

export const DOC_PAPER_SIZES: Record<'A4' | 'F4' | 'A3', { label: string; widthMm: number; heightMm: number }> = {
  A4: { label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  F4: { label: 'F4/Folio (216 × 330 mm)', widthMm: 216, heightMm: 330 },
  A3: { label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 }
};

export const DOC_FONT_OPTIONS: Array<{ label: string; stack: string }> = [
  { label: 'Times New Roman (resmi)', stack: "'Times New Roman', Times, serif" },
  { label: 'Arial', stack: "Arial, Helvetica, sans-serif" },
  { label: 'Calibri', stack: "Calibri, Carlito, Arial, sans-serif" },
  { label: 'Georgia', stack: "Georgia, 'Times New Roman', serif" },
  { label: 'Plus Jakarta Sans', stack: "'Plus Jakarta Sans', Inter, Arial, sans-serif" },
  { label: 'Poppins', stack: "'Poppins', Arial, sans-serif" }
];

export const DOC_VARIABLES: Array<{ key: string; label: string }> = [
  { key: 'nomor_surat', label: 'Nomor surat' },
  { key: 'tanggal_surat', label: 'Tanggal surat' },
  { key: 'nama_sekolah', label: 'Nama sekolah' },
  { key: 'alamat_sekolah', label: 'Alamat sekolah' },
  { key: 'nama_kepala_sekolah', label: 'Nama kepala sekolah' },
  { key: 'jabatan_penandatangan', label: 'Jabatan penandatangan' },
  { key: 'nama_penandatangan', label: 'Nama penandatangan' },
  { key: 'nip_penandatangan', label: 'NIP penandatangan' },
  { key: 'perihal', label: 'Perihal' },
  { key: 'isi_surat', label: 'Isi surat' },
  { key: 'tempat_kegiatan', label: 'Tempat kegiatan' },
  { key: 'tanggal_kegiatan', label: 'Tanggal kegiatan' }
];

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const MONTHS_LONG = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

/** Memformat nomor surat dari pola; segmen kosong (kode kosong) dihilangkan. */
export function formatLetterNumber(
  pattern: string,
  input: { seq: number; code: string; institution: string; year: number; month: number; seqWidth?: number }
): string {
  const seqWidth = input.seqWidth ?? 0;
  const seq = seqWidth > 0 ? String(input.seq).padStart(seqWidth, '0') : String(input.seq);
  const roman = ROMAN_MONTHS[Math.min(12, Math.max(1, input.month)) - 1] ?? 'I';
  const rendered = pattern
    .replace(/\{seq(?::(\d+))?\}/g, (_m, width: string | undefined) =>
      width ? String(input.seq).padStart(Number(width), '0') : seq
    )
    .replace(/\{code\}/g, input.code.trim())
    .replace(/\{(?:inst|institution)\}/g, input.institution.trim())
    .replace(/\{roman\}/g, roman)
    .replace(/\{month\}/g, String(input.month).padStart(2, '0'))
    .replace(/\{year\}/g, String(input.year));
  return rendered
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('/');
}

/** Tanggal panjang Indonesia: long = "17 Desember 2026", dmy = 17/12/2026, iso = 2026-12-17. */
export function formatTanggalPanjang(isoDate: string, mode: DocDateFormat = 'long'): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate ?? '');
  if (!match) return isoDate || '-';
  const [, y, m, d] = match;
  const month = Number(m);
  if (mode === 'iso') return `${y}-${m}-${d}`;
  if (mode === 'dmy') return `${d}/${m}/${y}`;
  return `${Number(d)} ${MONTHS_LONG[month - 1] ?? m} ${y}`;
}

export function slugifyFieldKey(label: string, existing: string[]): string {
  const base =
    label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'field';
  let key = base;
  let counter = 2;
  while (existing.includes(key)) {
    key = `${base}_${counter}`;
    counter += 1;
  }
  return key;
}

const FIELD_TYPES: DocFieldType[] = ['text', 'textarea', 'date', 'number', 'select', 'student', 'teacher'];

/** Membersihkan skema formulir dari editor agar selalu valid. */
export function normalizeFieldsSchema(input: unknown): DocFieldDef[] {
  if (!Array.isArray(input)) return [];
  const keys: string[] = [];
  const result: DocFieldDef[] = [];
  for (const raw of input.slice(0, 40) as Array<Record<string, unknown>>) {
    const label = typeof raw?.label === 'string' ? raw.label.trim().slice(0, 120) : '';
    if (!label) continue;
    const type = (FIELD_TYPES as string[]).includes(String(raw?.type)) ? (raw.type as DocFieldType) : 'text';
    let key = typeof raw?.key === 'string' ? raw.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') : '';
    if (!key || keys.includes(key)) key = slugifyFieldKey(label, keys);
    keys.push(key);
    const options = Array.isArray(raw?.options)
      ? (raw.options as unknown[]).map((o) => String(o).trim()).filter(Boolean).slice(0, 30)
      : undefined;
    result.push({
      key,
      label,
      type,
      ...(raw?.required === true ? { required: true } : {}),
      ...(options && options.length > 0 ? { options } : {}),
      ...(typeof raw?.placeholder === 'string' && raw.placeholder.trim()
        ? { placeholder: raw.placeholder.trim().slice(0, 200) }
        : {})
    });
  }
  return result;
}

export interface SchoolIdentityParts {
  nss?: string | null;
  nds?: string | null;
  nisNumber?: string | null;
  npsn?: string | null;
  accreditation?: string | null;
}

/** Baris identitas kop dari data sekolah; bagian yang kosong dilewati. */
export function composeSchoolIdentity(parts: SchoolIdentityParts): string {
  return [
    parts.nss ? `NSS : ${parts.nss}` : '',
    parts.nds ? `NDS : ${parts.nds}` : '',
    parts.nisNumber ? `NIS : ${parts.nisNumber}` : '',
    parts.npsn ? `NPSN : ${parts.npsn}` : ''
  ]
    .filter(Boolean)
    .join('    ');
}

export interface DocSettingsLite {
  schoolName: string;
  foundationName: string;
  identityLine?: string;
  accreditation?: string;
  address: string;
  phone?: string;
  email?: string;
  website?: string;
  principalName: string;
  logoUrl: string | null;
}

export interface BuildSnapshotInput {
  template: DocTemplate;
  categoryName: string;
  data: Record<string, unknown>;
  settings: DocSettingsLite;
  letterNumber: string | null;
  docDate: string;
  place: string;
  title: string;
  attachment: string;
  recipient: string;
  signatory: { name: string; role: string; nip: string };
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ');
  return String(value);
}

/** Tempat surat ringkas dari alamat sekolah (mis. "Kedungpring"). */
export function placeFromAddress(address: string): string {
  const parts = String(address ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const kecamatan = parts.find((part) => /^kec\.?\s/i.test(part));
  if (kecamatan) return kecamatan.replace(/^kec\.?\s*/i, '');
  return parts[0] ?? '';
}

/** Segmen kabupaten dari alamat/tempat lengkap (mis. "Kab. Lamongan"), untuk SK. */
export function regencyFromPlace(place: string): string {
  const parts = String(place ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.find((part) => /^kab\.?\s/i.test(part) || /^kabupaten\s/i.test(part)) ?? '';
}

/** Memisahkan kode pos 5 digit di akhir alamat untuk baris kedua kop. */
export function splitPostalCode(address: string): { mainAddress: string; postalCode: string } {
  const text = String(address ?? '').trim();
  const match = text.match(/\b(\d{5})\s*\.?\s*$/);
  if (!match) return { mainAddress: text, postalCode: '' };
  return {
    mainAddress: text.slice(0, match.index).trim().replace(/[\s.,]+$/, ''),
    postalCode: match[1]
  };
}

/** Nama jenjang dari nama sekolah, untuk baris pertama kop resmi. */
export function schoolLevelLabel(schoolName: string): string {
  const name = (schoolName ?? '').trim().toUpperCase();
  if (name.startsWith('SMP')) return 'SEKOLAH MENENGAH PERTAMA';
  if (name.startsWith('SMK')) return 'SEKOLAH MENENGAH KEJURUAN';
  if (name.startsWith('SMA')) return 'SEKOLAH MENENGAH ATAS';
  if (name.startsWith('MTS')) return 'MADRASAH TSANAWIYAH';
  if (name.startsWith('MI')) return 'MADRASAH IBTIDAIYAH';
  if (name.startsWith('MA ')) return 'MADRASAH ALIYAH';
  if (name.startsWith('SD')) return 'SEKOLAH DASAR';
  return '';
}

/** Menggabungkan variabel sistem dengan data formulir (sistem menang untuk nomor/tanggal). */
export function buildDocumentVariables(input: BuildSnapshotInput): Record<string, string> {
  const dataVars: Record<string, string> = {};
  for (const [key, value] of Object.entries(input.data ?? {})) {
    dataVars[key] = stringifyValue(value);
  }
  return {
    ...dataVars,
    nomor_surat: input.letterNumber ?? '-',
    tanggal_surat: formatTanggalPanjang(input.docDate, input.template.date_format),
    nama_sekolah: input.settings.schoolName,
    alamat_sekolah: input.settings.address,
    nama_kepala_sekolah: input.settings.principalName || input.signatory.name,
    jabatan_penandatangan: input.signatory.role,
    nama_penandatangan: input.signatory.name,
    nip_penandatangan: input.signatory.nip,
    perihal: input.title,
    lampiran: input.attachment,
    tempat_surat: input.place
  };
}

/** Mengisi kolom template dari nilai yang diketahui; tanggal & pilihan memakai bawaan. */
export function prefillTemplateFields(
  template: DocTemplate,
  known: Record<string, string>,
  fallbackDate: string
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of template.fields_schema ?? []) {
    if (known[field.key] !== undefined) values[field.key] = known[field.key];
    else if (field.type === 'date') values[field.key] = fallbackDate;
    else if (field.type === 'select') values[field.key] = field.options?.[0] ?? '';
  }
  return values;
}

export type OfficialLineKind = 'normal' | 'label' | 'decision' | 'diktum';

/**
 * Mengenali baris struktural naskah dinas (khususnya SK):
 * label konsiderans, MEMUTUSKAN, dan diktum KESATU/KEDUA/...
 */
export function classifyOfficialLine(text: string): OfficialLineKind {
  const value = text.trim();
  if (/^MEMUTUSKAN\s*:/i.test(value)) return 'decision';
  if (/^(menimbang|mengingat|memperhatikan|menetapkan)\s*:/i.test(value)) return 'label';
  if (
    /^(kesatu|kedua|ketiga|keempat|kelima|keenam|ketujuh|kedelapan|kesembilan|kesepuluh|kesebelas|kedua belas)\s*:/i.test(
      value
    )
  ) {
    return 'diktum';
  }
  return 'normal';
}

/** Merender badan template menjadi baris paragraf/bullet setelah substitusi variabel. */
export function renderBodyLines(bodyTemplate: string, variables: Record<string, string>): DocBodyLine[] {
  const substituted = (bodyTemplate ?? '')
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key: string) => variables[key] ?? '')
    .replace(/\{(\w+)\}/g, (_m, key: string) => variables[key] ?? '');
  const lines: DocBodyLine[] = [];
  for (const rawLine of substituted.split('\n')) {
    for (const piece of rawLine.split('\r')) {
      const line = piece.trim();
      if (!line) continue;
      if (line.toUpperCase() === DOC_PAGE_BREAK_MARKER) {
        lines.push({ kind: 'pagebreak', text: '' });
      } else if (line.startsWith('## ')) {
        lines.push({ kind: 'heading', text: line.slice(3).trim() });
      } else if (line.startsWith('# ')) {
        lines.push({ kind: 'title', text: line.slice(2).trim() });
      } else if (line.startsWith('- ') || line.startsWith('• ')) {
        lines.push({ kind: 'bullet', text: line.replace(/^[-•]\s*/, '') });
      } else {
        lines.push({ kind: 'p', text: line });
      }
    }
  }
  return lines;
}

/** Snapshot final dokumen: seluruh yang perlu ditampilkan/dicetak tanpa bergantung template terkini. */
export function buildDocumentSnapshot(input: BuildSnapshotInput): DocSnapshot {
  const variables = buildDocumentVariables(input);
  const t = input.template;
  return {
    templateName: t.name,
    categoryName: input.categoryName,
    templateVersion: t.current_version,
    paper: { format: t.paper_format, widthMm: Number(t.paper_width_mm), heightMm: Number(t.paper_height_mm) },
    style: {
      marginTopMm: Number(t.margin_top_mm),
      marginRightMm: Number(t.margin_right_mm),
      marginBottomMm: Number(t.margin_bottom_mm),
      marginLeftMm: Number(t.margin_left_mm),
      fontFamily: t.font_family,
      fontSize: Number(t.font_size),
      lineSpacing: Number(t.line_spacing),
      alignment: t.alignment,
      headerEnabled: t.header_enabled,
      headerLine: t.header_line,
      headerLineWidth: Number(t.header_line_width),
      footerText: t.footer_text,
      showPageNumbers: t.show_page_numbers,
      showStampArea: t.show_stamp_area,
      signatoryPosition: t.signatory_position,
      dateFormat: t.date_format
    },
    kop: {
      foundationName: input.settings.foundationName,
      schoolName: input.settings.schoolName,
      identityLine: input.settings.identityLine ?? '',
      accreditation: input.settings.accreditation ?? '',
      address: input.settings.address,
      phone: input.settings.phone ?? '',
      email: input.settings.email ?? '',
      website: input.settings.website ?? '',
      logoUrl: input.settings.logoUrl
    },
    letterNumber: input.letterNumber,
    docDate: input.docDate,
    place: input.place,
    title: input.title,
    attachment: input.attachment,
    recipient: input.recipient,
    bodyTemplate: t.body_template,
    bodyLines: renderBodyLines(t.body_template, variables),
    signatory: input.signatory,
    data: variables
  };
}

/** Rencana satu halaman hasil pemenggalan dokumen. */
export interface DocPagePlan {
  recipient: boolean;
  bodyStart: number;
  bodyEnd: number;
  signature: boolean;
}

/**
 * Membagi dokumen menjadi halaman-halaman setinggi kertas: kop+meta selalu di
 * halaman pertama, baris badan mengalir halaman demi halaman, dan blok tanda
 * tangan tidak pernah terpotong (pindah utuh ke halaman berikutnya bila penuh).
 * Tinggi tiap unit adalah jaraknya ke unit berikutnya pada aliran ukur.
 */
export function paginateDocPages(input: {
  contentHeight: number;
  preludeHeight: number;
  recipientHeight?: number;
  bodyHeights: number[];
  /** Sejajar bodyHeights: true = baris ini membuka halaman baru (penanda [[PAGEBREAK]]). */
  pageBreaks?: boolean[];
  signatureHeight: number;
}): DocPagePlan[] {
  const pages: DocPagePlan[] = [{ recipient: false, bodyStart: 0, bodyEnd: 0, signature: false }];
  let y = Math.max(0, input.preludeHeight);
  let packedOnPage = false;
  const newPage = () => {
    pages.push({ recipient: false, bodyStart: pages.length ? pages[pages.length - 1].bodyEnd : 0, bodyEnd: pages.length ? pages[pages.length - 1].bodyEnd : 0, signature: false });
    y = 0;
    packedOnPage = false;
  };
  const fits = (h: number) => y + h <= input.contentHeight || h >= input.contentHeight;

  if (input.recipientHeight && input.recipientHeight > 0) {
    if (!fits(input.recipientHeight) && (packedOnPage || y > 0)) newPage();
    pages[pages.length - 1].recipient = true;
    y += input.recipientHeight;
    packedOnPage = true;
  }
  input.bodyHeights.forEach((h, index) => {
    if (input.pageBreaks?.[index] && (packedOnPage || y > 0)) newPage();
    if (!fits(h) && (packedOnPage || y > 0)) newPage();
    const page = pages[pages.length - 1];
    if (index === 0 || page.bodyEnd === 0) page.bodyStart = index;
    page.bodyEnd = index + 1;
    y += h;
    if (!input.pageBreaks?.[index]) packedOnPage = true;
  });
  if (!fits(input.signatureHeight) && (packedOnPage || y > 0)) newPage();
  pages[pages.length - 1].signature = true;
  return pages;
}

/** Baris-baris teks snapshot untuk ekspor DOCX (kop, nomor, badan, tanda tangan). */
export interface DocxLine {
  text: string;
  bold?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  sizePt?: number;
  bullet?: boolean;
  pageBreak?: boolean;
}

export function snapshotToDocxLines(snapshot: DocSnapshot): DocxLine[] {
  const lines: DocxLine[] = [];
  if (snapshot.style.headerEnabled) {
    const level = schoolLevelLabel(snapshot.kop.schoolName);
    if (level) lines.push({ text: level, bold: true, align: 'center', sizePt: 11 });
    lines.push({ text: snapshot.kop.schoolName.toUpperCase(), bold: true, align: 'center', sizePt: 16 });
    if (snapshot.kop.identityLine) lines.push({ text: snapshot.kop.identityLine, align: 'center', sizePt: 10 });
    if (snapshot.kop.accreditation && !(snapshot.kop.identityLine ?? '').includes(snapshot.kop.accreditation)) {
      lines.push({ text: snapshot.kop.accreditation, bold: true, align: 'center', sizePt: 11 });
    }
    const { mainAddress, postalCode } = splitPostalCode(snapshot.kop.address);
    if (mainAddress) lines.push({ text: `Alamat : ${mainAddress}`, align: 'center', sizePt: 9 });
    const addressLine2 = [
      postalCode ? `Kode Pos ${postalCode}` : '',
      snapshot.kop.phone ? `Telp : ${snapshot.kop.phone}` : ''
    ]
      .filter(Boolean)
      .join('. ');
    if (addressLine2) lines.push({ text: addressLine2, align: 'center', sizePt: 9 });
    const contact = [
      snapshot.kop.email ? `Email : ${snapshot.kop.email}` : '',
      snapshot.kop.website ? `Website : ${snapshot.kop.website}` : ''
    ]
      .filter(Boolean)
      .join('   ');
    if (contact) lines.push({ text: contact, align: 'center', sizePt: 8 });
    lines.push({ text: '' });
  }
  if (snapshot.letterNumber) lines.push({ text: `Nomor   : ${snapshot.letterNumber}` });
  if (snapshot.attachment) lines.push({ text: `Lampiran: ${snapshot.attachment}` });
  if (snapshot.title) lines.push({ text: `Hal     : ${snapshot.title}` });
  lines.push({ text: '' });
  if (snapshot.recipient) {
    lines.push({ text: 'Kepada Yth.' });
    lines.push({ text: snapshot.recipient });
    lines.push({ text: 'di tempat' });
    lines.push({ text: '' });
  }
  for (const line of snapshot.bodyLines) {
    if (line.kind === 'pagebreak') {
      lines.push({ text: '', pageBreak: true });
      continue;
    }
    if (line.kind === 'title') {
      lines.push({ text: line.text, bold: true, align: 'center', sizePt: snapshot.style.fontSize + 2 });
      continue;
    }
    if (line.kind === 'heading') {
      lines.push({ text: line.text, align: 'center', sizePt: snapshot.style.fontSize });
      continue;
    }
    const official = classifyOfficialLine(line.text);
    lines.push({
      text: line.text,
      bullet: line.kind === 'bullet',
      bold: official === 'decision' ? true : undefined,
      align: official === 'decision' ? 'center' : snapshot.style.alignment,
      sizePt: snapshot.style.fontSize
    });
  }
  lines.push({ text: '' });
  const isDecisionDoc = snapshot.bodyLines.some((line) => {
    const kind = classifyOfficialLine(line.text);
    return kind === 'decision' || kind === 'diktum';
  });
  const letterPlace = placeFromAddress(snapshot.place);
  if (isDecisionDoc) {
    lines.push({ text: `Ditetapkan di : ${regencyFromPlace(snapshot.place) || letterPlace || '-'}`, align: 'left' });
    lines.push({
      text: `Pada tanggal : ${formatTanggalPanjang(snapshot.docDate, snapshot.style.dateFormat)}`,
      align: 'left'
    });
  } else {
    const tanggalLine = [letterPlace, formatTanggalPanjang(snapshot.docDate, snapshot.style.dateFormat)]
      .filter(Boolean)
      .join(', ');
    if (tanggalLine) lines.push({ text: tanggalLine, align: 'left' });
  }
  lines.push({ text: snapshot.signatory.role, align: 'left' });
  lines.push({ text: '' });
  lines.push({ text: '' });
  lines.push({ text: snapshot.signatory.name, bold: true, underline: true, align: 'left' });
  if (snapshot.signatory.nip) {
    lines.push({ text: `NIP. ${snapshot.signatory.nip}`, align: 'left' });
  }
  return lines;
}

// ---------------------------------------------------------------------------
// DOCX minimal: ZIP (store) + CRC32 + word/document.xml. Cukup untuk dibuka
// Word/LibreOffice/Google Docs tanpa dependensi eksternal.
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function zipStore(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const chunks: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const u16 = (v: number) => Uint8Array.from([v & 0xff, (v >>> 8) & 0xff]);
  const u32 = (v: number) => Uint8Array.from([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]);
  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const localStart = offset;
    push(u32(0x04034b50));
    push(u16(20));
    push(u16(0x0800));
    push(u16(0));
    push(u16(0));
    push(u16(0x21));
    push(u32(crc));
    push(u32(entry.data.length));
    push(u32(entry.data.length));
    push(u16(nameBytes.length));
    push(u16(0));
    push(nameBytes);
    push(entry.data);
    centrals.push(u32(0x02014b50));
    centrals.push(u16(20));
    centrals.push(u16(20));
    centrals.push(u16(0x0800));
    centrals.push(u16(0));
    centrals.push(u16(0));
    centrals.push(u16(0x21));
    centrals.push(u32(crc));
    centrals.push(u32(entry.data.length));
    centrals.push(u32(entry.data.length));
    centrals.push(u16(nameBytes.length));
    centrals.push(u16(0));
    centrals.push(u16(0));
    centrals.push(u16(0));
    centrals.push(u16(0));
    centrals.push(u32(0));
    centrals.push(u32(localStart));
    centrals.push(nameBytes);
  }
  const centralStart = offset;
  let centralSize = 0;
  for (const c of centrals) {
    chunks.push(c);
    offset += c.length;
    centralSize += c.length;
  }
  push(u32(0x06054b50));
  push(u16(0));
  push(u16(0));
  push(u16(entries.length));
  push(u16(entries.length));
  push(u32(centralSize));
  push(u32(centralStart));
  push(u16(0));
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function buildDocxBlob(lines: DocxLine[]): Blob {
  const body = lines
    .map((line) => {
      if (line.pageBreak) return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      const align = line.align ?? 'left';
      const jc = align === 'justify' ? 'both' : align;
      const size = Math.round((line.sizePt ?? 12) * 2);
      const runs = line.text
        ? `<w:r><w:rPr>${line.bold ? '<w:b/>' : ''}${line.underline ? '<w:u w:val="single"/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(line.text)}</w:t></w:r>`
        : '';
      const pPr = `<w:pPr><w:jc w:val="${jc}"/>${line.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}</w:pPr>`;
      return `<w:p>${pPr}${runs}</w:p>`;
    })
    .join('');
  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}` +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
  const numberingXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum>` +
    `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`;
  const rels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`;
  const bytes = zipStore([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypes) },
    { name: '_rels/.rels', data: encoder.encode(rels) },
    { name: 'word/document.xml', data: encoder.encode(documentXml) },
    { name: 'word/numbering.xml', data: encoder.encode(numberingXml) },
    { name: 'word/_rels/document.xml.rels', data: encoder.encode(docRels) }
  ]);
  return new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
}

export function docxBytesContain(bytes: Uint8Array, needle: string): boolean {
  return decoder.decode(bytes).includes(needle);
}
