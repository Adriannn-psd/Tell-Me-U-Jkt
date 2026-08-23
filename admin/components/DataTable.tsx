import Link from "next/link";
import { Cell } from "./Cell";
import { buildQuery } from "@/lib/query";
import type { OwnerInfo } from "@/lib/owners";
import type { ResourceConfig } from "@/lib/resources/types";

type Props = {
  config: ResourceConfig;
  rows: Record<string, unknown>[];
  owners: Map<string, OwnerInfo>;
  /** Kolom & arah urutan yang sedang aktif. */
  sort: { column: string; ascending: boolean };
  /** Nilai pencarian aktif, supaya link urut tidak menghilangkannya. */
  q?: string;
};

/**
 * Tabel list generik.
 *
 * Urutan dan pencarian ada di URL, bukan di state React — jadi halaman ini tetap
 * Server Component, hasilnya bisa di-bookmark, dan tombol back browser bekerja.
 */
export function DataTable({ config, rows, owners, sort, q }: Props) {
  const base = `/${config.key}`;
  const linkable = config.can.update || config.can.delete;

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-ink-faint">
        {q ? `Tidak ada baris yang cocok dengan "${q}".` : "Belum ada data."}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
          <tr>
            {config.listColumns.map((column) => {
              const active = sort.column === column.name;
              // Klik kolom yang sama = balik arah. Kolom lain selalu mulai naik.
              const nextAscending = active ? !sort.ascending : true;
              const sortable = column.sortable !== false;

              return (
                <th key={column.name} className="px-4 py-2 font-medium">
                  {sortable ? (
                    <Link
                      href={`${base}${buildQuery({
                        q,
                        sort: column.name,
                        dir: nextAscending ? "asc" : "desc",
                      })}`}
                      className="inline-flex items-center gap-1 hover:text-ink"
                    >
                      {column.label}
                      {active && <span aria-hidden>{sort.ascending ? "↑" : "↓"}</span>}
                      {active && (
                        <span className="sr-only">
                          {sort.ascending ? "diurutkan naik" : "diurutkan turun"}
                        </span>
                      )}
                    </Link>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
            {config.ownerColumn && <th className="px-4 py-2 font-medium">Pemilik</th>}
            {linkable && <th className="px-4 py-2" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const id = row[config.primaryKey];
            const ownerValue = config.ownerColumn ? row[config.ownerColumn] : null;
            const owner = typeof ownerValue === "string" ? owners.get(ownerValue) : undefined;

            return (
              <tr key={String(id ?? index)} className="border-b border-line last:border-0">
                {config.listColumns.map((column) => (
                  <td key={column.name} className="px-4 py-2 align-middle">
                    <Cell column={column} value={row[column.name]} />
                  </td>
                ))}

                {config.ownerColumn && (
                  <td className="px-4 py-2 align-middle">
                    {owner ? (
                      <span className="text-ink">{owner.label}</span>
                    ) : (
                      // Bukan sekadar kosong: bisa berarti pemiliknya sudah dihapus,
                      // atau kolomnya menyimpan kunci jenis lain dari yang dikira.
                      <span className="text-ink-faint">tidak dikenal</span>
                    )}
                  </td>
                )}

                {linkable && (
                  <td className="px-4 py-2 text-right">
                    {id !== null && id !== undefined && (
                      <Link
                        href={`${base}/${encodeURIComponent(String(id))}`}
                        className="text-brand hover:underline"
                      >
                        Buka
                      </Link>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
