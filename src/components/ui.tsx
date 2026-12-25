import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from 'react';
import { LoaderCircle, RefreshCw, X } from 'lucide-react';

export function Card({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section
      id={id}
      className={`rounded-3xl border border-white/70 bg-white/85 p-4 shadow-card ring-1 ring-brand-950/5 backdrop-blur-xl transition-shadow duration-300 hover:shadow-glow sm:p-6 ${className}`}
    >
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  action
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        <span
          aria-hidden
          className="mt-2 block h-1 w-12 rounded-full bg-gradient-to-r from-brand-600 via-cyan-soft to-gold"
        />
        {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
};

export function Button({
  children,
  variant = 'primary',
  loading = false,
  className = '',
  disabled,
  ...props
}: ButtonProps) {
  const styles = {
    primary:
      'bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-lg shadow-brand-600/25 hover:shadow-glow hover:brightness-110 disabled:from-brand-200 disabled:to-brand-200 disabled:shadow-none',
    secondary:
      'border border-brand-200 bg-white/80 text-brand-800 shadow-sm backdrop-blur hover:border-brand-300 hover:bg-brand-50 disabled:text-slate-400',
    danger:
      'bg-gradient-to-r from-rose-600 to-rose-500 text-white shadow-lg shadow-rose-600/25 hover:brightness-110 disabled:from-rose-200 disabled:to-rose-200 disabled:shadow-none',
    ghost: 'text-brand-700 hover:bg-brand-50 disabled:text-slate-400'
  }[variant];

  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-semibold transition-all duration-200 hover:-translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 active:translate-y-0 active:scale-[.99] disabled:cursor-not-allowed sm:min-h-10 sm:gap-2 sm:px-4 sm:py-2 sm:text-sm ${styles} ${className}`}
    >
      {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  children
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-rose-600">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-slate-500">{hint}</span>
      ) : null}
    </label>
  );
}

const inputClass =
  'w-full min-h-10 rounded-xl border border-slate-200 bg-white/90 px-3.5 py-2 text-sm text-slate-900 shadow-inner shadow-slate-100 outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-600/15 disabled:bg-slate-100';

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ''}`} />;
}

export function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputClass} ${props.className ?? ''}`} />;
}

export function TextareaInput(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputClass} ${props.className ?? ''}`} />;
}

export function Badge({
  children,
  tone = 'neutral'
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const tones = {
    neutral: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-600/10',
    success: 'bg-emerald-100 text-emerald-800 ring-1 ring-inset ring-emerald-600/20',
    warning: 'bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-600/20',
    danger: 'bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-600/20',
    info: 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-600/25'
  }[tone];
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${tones}`}>
      {children}
    </span>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-brand-300/70 bg-gradient-to-b from-white to-brand-50/70 px-4 py-10 text-center shadow-inner">
      <p className="font-heading font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
    </div>
  );
}

export function LoadingState({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

/** Gagal mengambil data: pesan jelas + tombol muat ulang. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50/80 px-4 py-8 text-center shadow-inner">
      <p className="font-heading font-semibold text-rose-800">Gagal memuat data</p>
      <p className="mx-auto mt-1 max-w-md break-words text-sm text-rose-700">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100"
        >
          <RefreshCw className="h-4 w-4" aria-hidden /> Coba lagi
        </button>
      )}
    </div>
  );
}

/**
 * Membedakan tiga keadaan data: sedang memuat, gagal mengambil, dan kosong.
 * Isi hanya dirender saat data siap dan tidak kosong.
 */
export function AsyncContent({
  loading,
  error,
  onRetry,
  empty = false,
  emptyTitle = 'Belum ada data',
  emptyDescription,
  children
}: {
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: ReactNode;
}) {
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (empty) return <EmptyState title={emptyTitle} description={emptyDescription} />;
  return <>{children}</>;
}

/** Pengelompokan formulir panjang menjadi bagian berjudul. */
export function FormSection({
  title,
  description,
  children
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white/70 p-3 sm:p-4">
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
      {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-800 shadow-sm backdrop-blur"
    >
      {message}
    </div>
  );
}

export function InfoBanner({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 rounded-2xl border border-brand-200 bg-brand-50/90 px-4 py-3 text-sm text-brand-900 shadow-sm ring-1 ring-brand-600/10 backdrop-blur">
      {children}
    </div>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="group relative overflow-hidden rounded-3xl border border-white/70 bg-white/85 p-4 shadow-card ring-1 ring-brand-950/5 backdrop-blur-xl transition duration-300 hover:-translate-y-0.5 hover:shadow-glow sm:p-5">
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-600 via-cyan-soft to-gold"
      />
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-2 font-heading text-3xl font-bold text-brand-950">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export interface StorageBarSegment {
  label: string;
  value: number;
  color: string;
}

/**
 * Batang horizontal bertumpuk ala indikator penyimpanan HP: satu batang
 * berisi segmen-segmen proporsi beserta legenda nilai dan persennya.
 * Dipakai di kepala halaman untuk perbandingan inti halaman itu.
 */
export function StorageBar({
  label,
  segments,
  formatValue
}: {
  label: string;
  segments: StorageBarSegment[];
  formatValue?: (value: number) => string;
}) {
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.value), 0);
  const fmt = formatValue ?? ((v: number) => v.toLocaleString('id-ID'));
  const pct = (v: number) => (total > 0 ? Math.round((Math.max(0, v) / total) * 100) : 0);
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <div
        className="mt-2 flex h-[26px] overflow-hidden rounded-full bg-slate-200/70"
        role="img"
        aria-label={`${label}: ${segments.map((s) => `${s.label} ${fmt(s.value)} (${pct(s.value)}%)`).join(', ')}`}
      >
        {segments.map((seg, i) => (
          <div
            key={`${seg.label}-${i}`}
            style={{ width: `${pct(seg.value)}%`, background: seg.color }}
            className="h-full shrink-0"
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {segments.map((seg, i) => (
          <span key={`${seg.label}-${i}`} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: seg.color }} />
            <span className="text-slate-600">{seg.label}</span>
            <strong className="font-bold tabular-nums text-brand-950">
              {fmt(seg.value)} · {pct(seg.value)}%
            </strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export interface SummaryRow {
  label: string;
  value: string | number;
  note?: string;
}

/** Baris angka ringkas di bawah batang horizontal (label kiri, nilai kanan). */
export function SummaryRows({ rows }: { rows: SummaryRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="divide-y divide-slate-100 border-t border-slate-100">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
          <span className="text-slate-600">
            {row.label}
            {row.note && <span className="ml-2 text-xs text-slate-400">{row.note}</span>}
          </span>
          <span className="shrink-0 font-heading text-base font-bold tabular-nums text-brand-950">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Panel ringkasan di kepala halaman: batang horizontal bertumpuk
 * (StorageBar) untuk perbandingan inti halaman ini, dilengkapi baris
 * angka pelengkap. Kartu ringkasan besar tetap di dashboard; masalah
 * khusus halaman tetap ditampilkan sebagai notifikasi tersendiri.
 */
export function SummaryPanel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/70 bg-white/85 px-4 py-3.5 shadow-card ring-1 ring-brand-950/5 backdrop-blur-xl">
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Fokus masuk ke dialog saat dibuka, lalu kembali ke pemicu saat ditutup.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => previous?.focus?.();
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-brand-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-pop max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-glow ring-1 ring-white/50 outline-none sm:max-w-lg sm:rounded-3xl"
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ColorField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
        />
        <TextInput value={value} onChange={(event) => onChange(event.target.value)} spellCheck={false} />
      </div>
    </Field>
  );
}

export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={unit ? `${label} (${unit})` : label}>
      <TextInput
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => {
          if (event.target.value === '') return;
          const parsed = Number(event.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
      />
    </Field>
  );
}
