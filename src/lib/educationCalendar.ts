/**
 * Kalender pendidikan: membaca sumber online/manual (ICS, JSON, CSV, RSS),
 * membersihkan data tidak tepercaya, mencocokkan dengan data tersimpan, dan
 * memetakan tanggal ke tahun ajaran aktif.
 */

export interface CalendarFeedItem {
  /** Kunci stabil untuk mencocokkan tarikan berikutnya dengan data tersimpan. */
  externalKey: string;
  title: string;
  startDate: string;
  endDate: string | null;
  description: string;
  source: string;
  sourceUrl: string;
}

export interface CalendarExistingItem {
  externalKey: string;
  title: string;
  startDate: string;
  endDate: string | null;
}

export type CalendarDiffState = 'new' | 'changed' | 'same';

export interface CalendarDiffItem extends CalendarFeedItem {
  state: CalendarDiffState;
  changes: string[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Menyeragamkan tanggal dari teks (ISO, dd/mm/yyyy, atau Date) menjadi YYYY-MM-DD. */
export function toIsoDate(value: unknown): string {
  const text = String(value ?? '').trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  // Format ICS: YYYYMMDD atau YYYYMMDDTHHMMSSZ.
  const compact = text.match(/^(\d{4})(\d{2})(\d{2})(T\d{6}Z?)?$/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

/** Membersihkan teks dari internet: buang tag HTML/karakter kontrol, batasi panjang. */
export function sanitizeText(value: unknown, maxLength = 500): string {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/** Tautan hanya diterima bila https dan hostnya ada di allowlist (cegah SSRF). */
export function sourceUrlAllowed(url: string, allowedHosts: string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(String(url ?? ''));
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  return allowedHosts.some((allowed) => {
    const base = allowed.toLowerCase().trim();
    return base.length > 0 && (host === base || host.endsWith(`.${base}`));
  });
}

function keyFrom(seed: string): string {
  return seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function makeItem(input: {
  uid?: string;
  title: unknown;
  start: unknown;
  end?: unknown;
  description?: unknown;
  source: string;
  sourceUrl: string;
}): CalendarFeedItem | null {
  const title = sanitizeText(input.title, 200);
  const startDate = toIsoDate(input.start);
  if (!title || !ISO_DATE.test(startDate)) return null;
  const endDate = toIsoDate(input.end);
  const uid = sanitizeText(input.uid, 120);
  return {
    externalKey: uid || keyFrom(`${title}-${startDate}`),
    title,
    startDate,
    endDate: ISO_DATE.test(endDate) && endDate >= startDate ? endDate : null,
    description: sanitizeText(input.description, 1000),
    source: input.source,
    sourceUrl: input.sourceUrl
  };
}

/** Membaca kalender ICS (VEVENT: UID, DTSTART, DTEND, SUMMARY, DESCRIPTION). */
export function parseIcsCalendar(text: string, source = '', sourceUrl = ''): CalendarFeedItem[] {
  const unfolded = String(text ?? '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  const items: CalendarFeedItem[] = [];
  for (const block of unfolded.split(/BEGIN:VEVENT/).slice(1)) {
    const event = block.split(/END:VEVENT/)[0] ?? '';
    const field = (name: string): string => {
      const match = event.match(new RegExp(`^${name}[^:]*:(.*)$`, 'm'));
      return (match?.[1] ?? '').replace(/\\n/gi, ' ').replace(/\\,/g, ',').trim();
    };
    const item = makeItem({
      uid: field('UID'),
      title: field('SUMMARY'),
      start: field('DTSTART'),
      end: field('DTEND'),
      description: field('DESCRIPTION'),
      source,
      sourceUrl
    });
    if (item) items.push(item);
  }
  return items;
}

/** Membaca JSON: larik objek dengan kunci umum (title/nama, start/tanggal, end, description). */
export function parseJsonCalendar(text: string, source = '', sourceUrl = ''): CalendarFeedItem[] {
  let data: unknown;
  try {
    data = JSON.parse(String(text ?? ''));
  } catch {
    return [];
  }
  const list = Array.isArray(data) ? data : Array.isArray((data as { items?: unknown })?.items) ? (data as { items: unknown[] }).items : [];
  const items: CalendarFeedItem[] = [];
  for (const raw of list) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const item = makeItem({
      uid: String(row.uid ?? row.id ?? ''),
      title: row.title ?? row.summary ?? row.name ?? row.nama ?? row.agenda,
      start: row.start ?? row.start_date ?? row.startDate ?? row.tanggal ?? row.tanggal_mulai,
      end: row.end ?? row.end_date ?? row.endDate ?? row.tanggal_selesai,
      description: row.description ?? row.keterangan ?? row.desc,
      source,
      sourceUrl
    });
    if (item) items.push(item);
  }
  return items;
}

/** Memecah satu baris CSV dengan dukungan tanda kutip. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',' || ch === ';') {
      out.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out.map((cell) => cell.trim());
}

/** Membaca CSV dengan baris judul kolom (title, start, end, description). */
export function parseCsvCalendar(text: string, source = '', sourceUrl = ''): CalendarFeedItem[] {
  const rows = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.trim());
  if (rows.length < 2) return [];
  const headers = splitCsvLine(rows[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const pick = (cells: string[], names: string[]) => {
    for (const name of names) {
      const index = headers.indexOf(name);
      if (index >= 0 && cells[index]) return cells[index];
    }
    return '';
  };
  const items: CalendarFeedItem[] = [];
  for (const row of rows.slice(1)) {
    const cells = splitCsvLine(row);
    const item = makeItem({
      uid: pick(cells, ['uid', 'id']),
      title: pick(cells, ['title', 'judul', 'nama', 'agenda', 'name']),
      start: pick(cells, ['start', 'mulai', 'tanggal', 'tanggal_mulai', 'start_date']),
      end: pick(cells, ['end', 'selesai', 'tanggal_selesai', 'end_date']),
      description: pick(cells, ['description', 'keterangan', 'catatan']),
      source,
      sourceUrl
    });
    if (item) items.push(item);
  }
  return items;
}

/** Membaca RSS/Atom: judul dan tanggal tiap entri menjadi agenda satu hari. */
export function parseRssCalendar(text: string, source = '', sourceUrl = ''): CalendarFeedItem[] {
  const xml = String(text ?? '');
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
  const items: CalendarFeedItem[] = [];
  for (const block of blocks) {
    const tag = (name: string) => block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1] ?? '';
    const strip = (value: string) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    const item = makeItem({
      uid: strip(tag('guid')) || strip(tag('id')),
      title: tag('title'),
      start: strip(tag('pubDate')) || strip(tag('updated')) || strip(tag('published')),
      description: strip(tag('description')) || strip(tag('summary')),
      source,
      sourceUrl
    });
    if (item) items.push(item);
  }
  return items;
}

/** Memilih parser sesuai format sumber (auto: kenali dari isi). */
export function parseCalendarFeed(
  text: string,
  format: 'auto' | 'ics' | 'json' | 'csv' | 'rss' = 'auto',
  source = '',
  sourceUrl = ''
): CalendarFeedItem[] {
  const body = String(text ?? '');
  const kind =
    format !== 'auto'
      ? format
      : /BEGIN:VCALENDAR|BEGIN:VEVENT/i.test(body)
        ? 'ics'
        : /<rss|<feed|<item|<entry/i.test(body)
          ? 'rss'
          : body.trim().startsWith('[') || body.trim().startsWith('{')
            ? 'json'
            : 'csv';
  if (kind === 'ics') return parseIcsCalendar(body, source, sourceUrl);
  if (kind === 'json') return parseJsonCalendar(body, source, sourceUrl);
  if (kind === 'rss') return parseRssCalendar(body, source, sourceUrl);
  return parseCsvCalendar(body, source, sourceUrl);
}

/** Membandingkan tarikan dengan data tersimpan: baru / berubah / sudah ada. */
export function diffCalendarItems(existing: CalendarExistingItem[], incoming: CalendarFeedItem[]): CalendarDiffItem[] {
  const byKey = new Map(existing.map((item) => [item.externalKey, item]));
  return incoming.map((item) => {
    const old = byKey.get(item.externalKey);
    if (!old) return { ...item, state: 'new' as const, changes: [] };
    const changes: string[] = [];
    if (old.title !== item.title) changes.push('judul');
    if (old.startDate !== item.startDate) changes.push('tanggal mulai');
    if ((old.endDate ?? null) !== (item.endDate ?? null)) changes.push('tanggal selesai');
    return { ...item, state: changes.length ? ('changed' as const) : ('same' as const), changes };
  });
}

/**
 * Memetakan agenda ke tahun ajaran aktif. Tanggal di luar rentang tidak
 * dibuang: ditandai agar pengguna memutuskan sebelum menerapkan.
 */
export function mapCalendarToAcademicYear(
  item: CalendarFeedItem,
  year: { start_date: string; end_date: string } | null
): CalendarFeedItem & { inRange: boolean } {
  if (!year) return { ...item, inRange: true };
  const start = toIsoDate(year.start_date);
  const end = toIsoDate(year.end_date);
  const itemEnd = item.endDate ?? item.startDate;
  const inRange = Boolean(start && end) && itemEnd >= start && item.startDate <= end;
  return { ...item, inRange };
}
