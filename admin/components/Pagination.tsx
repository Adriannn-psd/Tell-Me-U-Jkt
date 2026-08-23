import Link from "next/link";
import { buildQuery } from "@/lib/query";

type Props = {
  base: string;
  page: number;
  perPage: number;
  /** Total baris hasil filter. `null` kalau Supabase tidak mengembalikan count. */
  total: number | null;
  q?: string;
  sort?: string;
  dir?: string;
  /**
   * Filter tambahan milik halaman bespoke (mis. `prodi`, `kelas`, `verified` di
   * `/users`). Tanpa ini, menekan "Berikutnya" akan membuang filternya dan
   * halaman 2 memperlihatkan hasil yang berbeda dari halaman 1.
   */
  extra?: Record<string, string | undefined>;
};

export function Pagination({ base, page, perPage, total, q, sort, dir, extra }: Props) {
  const from = (page - 1) * perPage + 1;
  const to = total === null ? from + perPage - 1 : Math.min(page * perPage, total);
  const lastPage = total === null ? page + 1 : Math.max(1, Math.ceil(total / perPage));
  const hasPrev = page > 1;
  const hasNext = page < lastPage;

  const href = (target: number) =>
    `${base}${buildQuery({ q, sort, dir, ...extra, page: target })}`;

  const buttonClass =
    "rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink-soft hover:bg-canvas";

  return (
    <div className="flex items-center justify-between gap-4">
      <p className="text-sm text-ink-faint">
        {total === null
          ? `Halaman ${page}`
          : total === 0
            ? "0 baris"
            : `${from}–${to} dari ${total.toLocaleString("id-ID")} baris`}
      </p>

      <div className="flex gap-2">
        {hasPrev ? (
          <Link href={href(page - 1)} className={buttonClass}>
            Sebelumnya
          </Link>
        ) : (
          <span className={`${buttonClass} cursor-default opacity-40`}>Sebelumnya</span>
        )}
        {hasNext ? (
          <Link href={href(page + 1)} className={buttonClass}>
            Berikutnya
          </Link>
        ) : (
          <span className={`${buttonClass} cursor-default opacity-40`}>Berikutnya</span>
        )}
      </div>
    </div>
  );
}
