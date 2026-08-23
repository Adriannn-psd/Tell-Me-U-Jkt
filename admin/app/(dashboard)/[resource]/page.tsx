import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getResource } from "@/lib/resources";
import { resolveOwners } from "@/lib/owners";
import { sanitizeSearch } from "@/lib/query";
import { DataTable } from "@/components/DataTable";
import { SearchBox } from "@/components/SearchBox";
import { Pagination } from "@/components/Pagination";
import type { ResourceConfig } from "@/lib/resources/types";

export const dynamic = "force-dynamic";

const PER_PAGE = 25;

type Props = {
  params: Promise<{ resource: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Tentukan kolom urutan dari URL.
 *
 * Nilai `?sort=` masuk ke `.order()` — jadi ia harus dicocokkan dengan daftar
 * kolom di config, bukan diteruskan apa adanya. Kolom sembarang dari URL berarti
 * pengunjung bisa mengurutkan (dan lewat pesan error, mengintip) kolom yang tidak
 * pernah dimaksudkan tampil.
 */
function resolveSort(config: ResourceConfig, sort?: string, dir?: string) {
  const allowed = config.listColumns.filter((c) => c.sortable !== false).map((c) => c.name);
  const column = sort && allowed.includes(sort) ? sort : config.defaultSort.column;
  const ascending = sort && allowed.includes(sort) ? dir !== "desc" : config.defaultSort.ascending;
  return { column, ascending };
}

export default async function ResourceListPage({ params, searchParams }: Props) {
  const { resource } = await params;
  const config = getResource(resource);
  if (!config) notFound();

  await requireAdmin(config.minRole);

  const sp = await searchParams;
  const q = first(sp.q)?.trim() || undefined;
  const sort = resolveSort(config, first(sp.sort), first(sp.dir));
  const page = Math.max(1, Number(first(sp.page) ?? 1) || 1);

  let query = supabaseAdmin.from(config.table).select("*", { count: "exact" });

  if (q && config.searchColumns.length > 0) {
    const clean = sanitizeSearch(q);
    if (clean) {
      query = query.or(config.searchColumns.map((c) => `${c}.ilike.%${clean}%`).join(","));
    }
  }

  const from = (page - 1) * PER_PAGE;
  const { data, count, error } = await query
    .order(sort.column, { ascending: sort.ascending })
    .range(from, from + PER_PAGE - 1);

  const rows = (data ?? []) as Record<string, unknown>[];
  const owners = await resolveOwners(config, rows);
  const base = `/${config.key}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{config.label}</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {config.description ?? (
              <>
                Tabel <code className="font-mono text-xs">{config.table}</code>
              </>
            )}
          </p>
        </div>

        {config.can.create && (
          <Link
            href={`${base}/new`}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Tambah
          </Link>
        )}
      </div>

      {config.warning && (
        <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          {config.warning}
        </p>
      )}

      {config.searchColumns.length > 0 && (
        <SearchBox
          action={base}
          q={q}
          sort={first(sp.sort)}
          dir={first(sp.dir)}
          columns={config.searchColumns}
        />
      )}

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          Gagal memuat data: {error.message}
        </p>
      ) : (
        <>
          <DataTable config={config} rows={rows} owners={owners} sort={sort} q={q} />
          <Pagination
            base={base}
            page={page}
            perPage={PER_PAGE}
            total={count ?? null}
            q={q}
            sort={first(sp.sort)}
            dir={first(sp.dir)}
          />
        </>
      )}
    </div>
  );
}
