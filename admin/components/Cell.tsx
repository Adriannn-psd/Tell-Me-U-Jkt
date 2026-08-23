import type { Column } from "@/lib/resources/types";

function truncate(text: string, at?: number): string {
  if (!at || text.length <= at) return text;
  return `${text.slice(0, at)}…`;
}

/**
 * Render satu sel tabel sesuai `column.render`.
 *
 * Sengaja bukan client component: seluruh halaman list adalah Server Component,
 * dan tidak ada satu pun sel yang butuh interaksi.
 */
export function Cell({ column, value }: { column: Column; value: unknown }) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-ink-faint">—</span>;
  }

  switch (column.render) {
    case "boolean":
      return value ? (
        <span className="rounded-full bg-ok-soft px-2 py-0.5 text-xs font-medium text-ok">Ya</span>
      ) : (
        <span className="text-ink-faint">Tidak</span>
      );

    case "datetime":
      return (
        <span className="whitespace-nowrap text-ink-soft">
          {new Date(String(value)).toLocaleString("id-ID")}
        </span>
      );

    case "date":
      return (
        <span className="whitespace-nowrap text-ink-soft">
          {new Date(String(value)).toLocaleDateString("id-ID")}
        </span>
      );

    case "tags": {
      const items = Array.isArray(value) ? value : [value];
      if (items.length === 0) return <span className="text-ink-faint">—</span>;
      return (
        <span className="flex flex-wrap gap-1">
          {items.slice(0, 4).map((item, i) => (
            <span key={i} className="rounded bg-canvas px-1.5 py-0.5 text-xs text-ink-soft">
              {truncate(String(item), 24)}
            </span>
          ))}
          {items.length > 4 && (
            <span className="text-xs text-ink-faint">+{items.length - 4}</span>
          )}
        </span>
      );
    }

    case "image": {
      const src = Array.isArray(value) ? String(value[0] ?? "") : String(value);
      if (!src) return <span className="text-ink-faint">—</span>;
      // <img> biasa, bukan next/image: URL-nya bebas diisi admin (dan scraper),
      // jadi host-nya tidak bisa didaftarkan lebih dulu di images.remotePatterns.
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className="h-10 w-10 rounded object-cover ring-1 ring-line"
          loading="lazy"
        />
      );
    }

    case "url":
      return (
        <a
          href={String(value)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand underline underline-offset-2"
        >
          {truncate(String(value), column.truncate ?? 40)}
        </a>
      );

    case "code":
      return (
        <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink-soft">
          {truncate(String(value), column.truncate ?? 24)}
        </code>
      );

    default: {
      const text = typeof value === "object" ? JSON.stringify(value) : String(value);
      return <span className="text-ink">{truncate(text, column.truncate ?? 60)}</span>;
    }
  }
}
