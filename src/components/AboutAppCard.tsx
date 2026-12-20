import { useEffect, useState, type ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Copyright,
  Globe,
  Info,
  Mail,
  Package,
  ScrollText,
  ShieldCheck
} from 'lucide-react';
import { Card, Modal } from './ui';
import { APP_VERSION } from '../lib/version';
import {
  ABOUT_CONTACT_EMAIL,
  ABOUT_DEVELOPER,
  ABOUT_WEBSITE_URL,
  PRIVACY_POLICY_TEXT,
  TERMS_AND_CONDITIONS_TEXT,
  THIRD_PARTY_LIBRARIES,
  THIRD_PARTY_LICENSES_NOTE,
  copyrightNotice
} from '../lib/aboutApp';

/** Bagian yang bisa dibuka dari kartu/dialog Tentang Aplikasi. */
export type AboutAppView = 'menu' | 'privacy' | 'terms' | 'licenses';

const DETAIL_TITLES: Record<Exclude<AboutAppView, 'menu'>, string> = {
  privacy: 'Kebijakan Privasi',
  terms: 'Syarat & Ketentuan',
  licenses: 'Lisensi Sumber Terbuka'
};

function AboutRow({
  icon,
  title,
  subtitle,
  value,
  onClick,
  href,
  external = false,
  ariaLabel
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  onClick?: () => void;
  href?: string;
  external?: boolean;
  ariaLabel?: string;
}) {
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-800">{title}</span>
        {subtitle && <span className="block text-xs text-slate-500">{subtitle}</span>}
      </span>
      {value ? (
        <span className="shrink-0 text-right text-xs text-slate-500">{value}</span>
      ) : (
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
      )}
    </>
  );
  const className = 'flex w-full items-center gap-3 py-3 text-left transition hover:text-brand-800';
  return (
    <li>
      {href ? (
        <a
          href={href}
          className={className}
          aria-label={ariaLabel ?? title}
          {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        >
          {body}
        </a>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={className} aria-label={ariaLabel ?? `Buka ${title.toLowerCase()}`}>
          {body}
        </button>
      ) : (
        <div className="flex w-full items-center gap-3 py-3 text-left">{body}</div>
      )}
    </li>
  );
}

/** Baris-baris Tentang Aplikasi; dipakai kartu Pengaturan dan dialog header. */
function AboutRows({ onOpen }: { onOpen: (view: Exclude<AboutAppView, 'menu'>) => void }) {
  return (
    <ul className="divide-y divide-slate-100">
      <AboutRow
        icon={<ShieldCheck className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
        title="Kebijakan Privasi"
        subtitle="Lihat kebijakan privasi kami"
        onClick={() => onOpen('privacy')}
      />
      <AboutRow
        icon={<ScrollText className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
        title="Syarat & Ketentuan"
        subtitle="Lihat syarat dan ketentuan"
        onClick={() => onOpen('terms')}
      />
      <AboutRow
        icon={<Mail className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
        title="Hubungi Kami"
        subtitle={ABOUT_CONTACT_EMAIL}
        href={`mailto:${ABOUT_CONTACT_EMAIL}`}
        ariaLabel={`Kirim email ke ${ABOUT_CONTACT_EMAIL}`}
      />
      <AboutRow
        icon={<Info className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
        title="Versi Aplikasi"
        value={APP_VERSION}
      />
      <AboutRow
        icon={<Code2 className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
        title="Dikembangkan oleh"
        subtitle="Pengembang SiKANDA 45-3"
        value={ABOUT_DEVELOPER}
      />
      <AboutRow
        icon={<Globe className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
        title="Situs Web Sekolah"
        subtitle="Portal SMP Empat Lima 3 Kedungpring"
        href={ABOUT_WEBSITE_URL}
        external
        ariaLabel="Buka situs web sekolah di tab baru"
      />
      <AboutRow
        icon={<Package className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
        title="Lisensi Sumber Terbuka"
        subtitle="Pustaka yang dipakai aplikasi"
        onClick={() => onOpen('licenses')}
      />
      <li className="flex items-center gap-2 py-3 text-xs text-slate-500">
        <Copyright className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{copyrightNotice()}</span>
      </li>
    </ul>
  );
}

function AboutDetail({ view }: { view: Exclude<AboutAppView, 'menu'> }) {
  if (view === 'licenses') {
    return (
      <>
        <ul className="divide-y divide-slate-100 text-sm">
          {THIRD_PARTY_LIBRARIES.map((library) => (
            <li key={library.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 break-all font-medium text-slate-800">{library.name}</span>
              <span className="shrink-0 text-xs text-slate-500">
                v{library.version} · {library.license}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">{THIRD_PARTY_LICENSES_NOTE}</p>
      </>
    );
  }
  const text = view === 'privacy' ? PRIVACY_POLICY_TEXT : TERMS_AND_CONDITIONS_TEXT;
  return <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">{text}</p>;
}

/**
 * Dialog Tentang Aplikasi: menu baris, lalu detail privasi/syarat/lisensi
 * dengan tombol kembali. Dipakai dari header dan dari kartu Pengaturan.
 */
export function AboutAppDialog({
  open,
  initialView = 'menu',
  onClose
}: {
  open: boolean;
  initialView?: AboutAppView;
  onClose: () => void;
}) {
  const [view, setView] = useState<AboutAppView>(initialView);
  useEffect(() => {
    if (open) setView(initialView);
  }, [open, initialView]);
  return (
    <Modal open={open} title={view === 'menu' ? 'Tentang Aplikasi' : DETAIL_TITLES[view]} onClose={onClose}>
      {view !== 'menu' && (
        <button
          type="button"
          onClick={() => setView('menu')}
          className="mb-2 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> Kembali
        </button>
      )}
      {view === 'menu' ? (
        <>
          <p className="mb-1 text-xs text-slate-500">SiKANDA 45-3 · SMP Empat Lima 3 Kedungpring</p>
          <AboutRows onOpen={setView} />
        </>
      ) : (
        <AboutDetail view={view} />
      )}
    </Modal>
  );
}

/** Kartu Tentang Aplikasi untuk halaman Pengaturan. */
export function AboutAppCard() {
  const [open, setOpen] = useState(false);
  const [initialView, setInitialView] = useState<AboutAppView>('menu');
  return (
    <Card>
      <h2 className="font-semibold text-slate-900">Tentang Aplikasi</h2>
      <div className="mt-3">
        <AboutRows
          onOpen={(view) => {
            setInitialView(view);
            setOpen(true);
          }}
        />
      </div>
      <AboutAppDialog open={open} initialView={initialView} onClose={() => setOpen(false)} />
    </Card>
  );
}
