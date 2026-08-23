import { buildQuery } from "@/lib/query";

type Props = {
  /** Path resource, mis. "/events". */
  action: string;
  q?: string;
  sort?: string;
  dir?: string;
  /** Kolom yang dicari, dipakai untuk placeholder yang jujur. */
  columns: string[];
};

/**
 * Kotak cari sebagai form GET biasa.
 *
 * Tidak ada `useState`, tidak ada debounce, tidak ada "use client": submit-nya
 * mengubah URL, dan halaman list dirender ulang di server. Nomor halaman
 * sengaja tidak diteruskan — hasil pencarian baru selalu mulai dari halaman 1.
 */
export function SearchBox({ action, q, sort, dir, columns }: Props) {
  return (
    <form action={action} method="get" className="flex gap-2">
      {sort && <input type="hidden" name="sort" value={sort} />}
      {dir && <input type="hidden" name="dir" value={dir} />}

      <input
        type="search"
        name="q"
        defaultValue={q ?? ""}
        placeholder={`Cari di ${columns.join(", ")}…`}
        aria-label="Cari"
        className="w-full max-w-sm rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-faint"
      />
      <button
        type="submit"
        className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink-soft hover:bg-canvas"
      >
        Cari
      </button>
      {q && (
        <a
          href={`${action}${buildQuery({ sort, dir })}`}
          className="self-center text-sm text-ink-faint hover:text-ink-soft"
        >
          Bersihkan
        </a>
      )}
    </form>
  );
}
