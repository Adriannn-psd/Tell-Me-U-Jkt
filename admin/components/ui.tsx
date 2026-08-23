import Link from "next/link";

/**
 * Potongan tampilan yang dipakai berulang di halaman bespoke (prodi, kelas,
 * pengguna). Semuanya Server Component tanpa state — tidak ada satu pun yang
 * butuh interaksi, jadi tidak ada "use client" di berkas ini.
 */

export type Tone = "neutral" | "ok" | "warn" | "danger" | "brand";

const TONE_CLASS: Record<Tone, string> = {
  neutral: "bg-canvas text-ink-soft ring-line",
  ok: "bg-ok-soft text-ok ring-ok/20",
  warn: "bg-warn-soft text-warn ring-warn/20",
  danger: "bg-danger-soft text-danger ring-danger/20",
  brand: "bg-brand-soft text-brand ring-brand/20",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE_CLASS[tone]}`}
    >
      {children}
    </span>
  );
}

export function Card({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-ink-soft">{description}</p>}
        </div>
        {action}
      </div>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** Satu baris label → nilai. Label sempit dan tetap, supaya kolom nilainya rata. */
export function DetailRow({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-0.5 border-b border-line py-2 last:border-0 sm:flex-nowrap">
      <p className="w-44 shrink-0 text-xs text-ink-faint">{label}</p>
      <div className="min-w-0 flex-1 text-sm text-ink">
        {children}
        {hint && <p className="mt-0.5 text-xs text-ink-faint">{hint}</p>}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-1 py-6 text-center text-sm text-ink-faint">{children}</p>;
}

/** Nilai kosong ditulis "—", bukan dibiarkan blank: blank tidak bisa dibedakan dari bug render. */
export function Value({ children }: { children?: React.ReactNode }) {
  if (children === null || children === undefined || children === "") {
    return <span className="text-ink-faint">—</span>;
  }
  return <>{children}</>;
}

export function Mono({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-xs break-all text-ink-soft">
      {children}
    </code>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-sm text-ink-soft hover:text-ink">
      ← {children}
    </Link>
  );
}

export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand underline underline-offset-2 hover:opacity-80"
    >
      {children}
    </a>
  );
}
