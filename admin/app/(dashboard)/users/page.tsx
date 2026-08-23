import Link from "next/link";
import { requireAdmin } from "@/lib/dal";
import { loadDirectory, displayNameOf, isOspekReady, prodiNameOf, NONE } from "@/lib/people";
import type { DirectoryUser } from "@/lib/people";
import { canonicalProdi } from "@/lib/kelas";
import { nf, fmtDate } from "@/lib/format";
import { buildQuery, sanitizeSearch } from "@/lib/query";
import { Badge, Empty } from "@/components/ui";
import { UserChip } from "@/components/UserChip";
import { Pagination } from "@/components/Pagination";

export const dynamic = "force-dynamic";

const PER_PAGE = 25;

/*
  Berbeda dengan mesin CRUD generik, halaman ini menyaring dan mengurutkan di
  memori, bukan lewat PostgREST.

  Alasannya bukan kemalasan: pilihan isi dropdown prodi dan kelas harus datang
  dari nilai yang benar-benar ada di tabel, dan "kelas kosong" plus "siap ikut
  ospek" adalah kondisi gabungan yang tidak bisa dinyatakan sebagai satu filter
  PostgREST. Menariknya sekali lalu menghitung di sini juga membuat angka di
  halaman ini persis sama dengan /prodi dan /kelas, yang memakai fungsi
  pengelompokan yang sama.
*/

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** `"1"` → harus true, `"0"` → harus false, sisanya → jangan disaring. */
const tri = (v: string | undefined) => (v === "1" ? true : v === "0" ? false : null);

type SortKey = "nama" | "username" | "prodi" | "kelas" | "bergabung";

const SORT_VALUE: Record<SortKey, (u: DirectoryUser) => string> = {
  nama: (u) => displayNameOf(u).toLowerCase(),
  username: (u) => (u.username ?? "").toLowerCase(),
  prodi: (u) => (prodiNameOf(u) ?? "").toLowerCase(),
  kelas: (u) => (u.kelas ?? "").toLowerCase(),
  bergabung: (u) => u.created_at ?? "",
};

const SORT_LABEL: Record<SortKey, string> = {
  nama: "Nama",
  username: "Username",
  prodi: "Prodi",
  kelas: "Kelas",
  bergabung: "Bergabung",
};

export default async function UsersListPage({ searchParams }: Props) {
  await requireAdmin();

  const sp = await searchParams;
  const q = sanitizeSearch(one(sp.q) ?? "");
  const fProdi = one(sp.prodi) ?? "";
  const fKelas = one(sp.kelas) ?? "";
  const fVerified = one(sp.verified) ?? "";
  const fPrivate = one(sp.private) ?? "";
  const fOspek = one(sp.ospek) ?? "";

  const sortParam = one(sp.sort) ?? "";
  const sort: SortKey = sortParam in SORT_VALUE ? (sortParam as SortKey) : "nama";
  const dir = one(sp.dir) === "desc" ? "desc" : "asc";
  const page = Math.max(1, Number(one(sp.page) ?? 1) || 1);

  const { rows: all, truncated, error } = await loadDirectory();

  /*
    Dropdown prodi berisi nama resmi, bukan isi kolom apa adanya: "Teknik
    Informasi" dan "Teknologi Informasi" adalah prodi yang sama, jadi dua pilihan
    untuk satu prodi cuma membuat penyaringnya berbohong — pilih yang satu, hilang
    yang lain. `prodiNameOf()` yang sama juga dipakai /prodi, jadi angkanya cocok.
  */
  const prodiOptions = [...new Set(all.map((u) => prodiNameOf(u)).filter(Boolean))].sort() as string[];
  const kelasOptions = [...new Set(all.map((u) => u.kelas).filter(Boolean))].sort() as string[];

  /** Nilai dari URL ikut dinormalkan, supaya tautan lama `?prodi=Teknik Informasi` tetap menyaring. */
  const prodiWanted = fProdi && fProdi !== NONE ? canonicalProdi(fProdi) ?? fProdi : fProdi;

  const needle = q.toLowerCase();
  const filtered = all.filter((u) => {
    if (needle) {
      const haystack = [u.username, u.full_name, u.display_name, u.instagram, u.discord_id, u.kelas]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }

    if (fProdi) {
      const prodi = prodiNameOf(u);
      if (fProdi === NONE ? prodi !== null : prodi !== prodiWanted) return false;
    }
    if (fKelas) {
      if (fKelas === NONE ? Boolean(u.kelas) : u.kelas !== fKelas) return false;
    }

    const wantVerified = tri(fVerified);
    if (wantVerified !== null && Boolean(u.is_verified) !== wantVerified) return false;

    const wantPrivate = tri(fPrivate);
    if (wantPrivate !== null && Boolean(u.is_private) !== wantPrivate) return false;

    const wantOspek = tri(fOspek);
    if (wantOspek !== null && isOspekReady(u) !== wantOspek) return false;

    return true;
  });

  const pick = SORT_VALUE[sort];
  const sorted = [...filtered].sort((a, b) => {
    const cmp = pick(a).localeCompare(pick(b));
    // Nilai kosong selalu di belakang, ke arah mana pun urutannya, supaya
    // "urut kelas" tidak diawali 44 baris tanpa kelas.
    if (cmp === 0) return displayNameOf(a).localeCompare(displayNameOf(b));
    if (!pick(a)) return 1;
    if (!pick(b)) return -1;
    return dir === "asc" ? cmp : -cmp;
  });

  const total = sorted.length;
  const rows = sorted.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  /** Filter aktif, dibawa ulang di setiap tautan urut dan paginasi. */
  const extra = {
    prodi: fProdi || undefined,
    kelas: fKelas || undefined,
    verified: fVerified || undefined,
    private: fPrivate || undefined,
    ospek: fOspek || undefined,
  };

  const sortHref = (key: SortKey) =>
    `/users${buildQuery({
      q,
      ...extra,
      sort: key,
      dir: sort === key && dir === "asc" ? "desc" : "asc",
    })}`;

  const anyFilter = Boolean(q || fProdi || fKelas || fVerified || fPrivate || fOspek);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Pengguna</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {anyFilter ? (
              <>
                {nf(total)} dari {nf(all.length)} akun cocok dengan filter di bawah.
              </>
            ) : (
              <>
                {nf(all.length)} akun. Klik nama untuk membuka detail lengkapnya, termasuk
                tombol verifikasi dan riwayatnya.
              </>
            )}
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <Link href="/prodi" className="text-brand hover:underline">
            Per prodi →
          </Link>
          <Link href="/kelas" className="text-brand hover:underline">
            Per kelas →
          </Link>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          Gagal memuat pengguna: {error} — daftar di bawah tidak lengkap.
        </p>
      )}

      {truncated && (
        <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          Baris pengguna melebihi batas aman halaman ini, jadi daftarnya dipotong.
        </p>
      )}

      <form
        action="/users"
        method="get"
        className="flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface p-3"
      >
        {/* Urutan dibawa lewat hidden input supaya menyaring tidak mengacak urutannya. */}
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="dir" value={dir} />

        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-faint">Cari</span>
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="nama, username, Instagram, Discord ID…"
            className="w-64 rounded-lg border border-line bg-canvas px-3 py-1.5 text-sm text-ink placeholder:text-ink-faint"
          />
        </label>

        <Select name="prodi" label="Prodi" value={prodiWanted} options={prodiOptions} noneLabel="Belum punya prodi" />
        <Select name="kelas" label="Kelas" value={fKelas} options={kelasOptions} noneLabel="Belum punya kelas" />
        <Select
          name="verified"
          label="Verifikasi"
          value={fVerified}
          pairs={[
            { value: "1", label: "Terverifikasi" },
            { value: "0", label: "Belum" },
          ]}
        />
        <Select
          name="ospek"
          label="Ospek"
          value={fOspek}
          pairs={[
            { value: "1", label: "Siap ikut" },
            { value: "0", label: "Terkunci" },
          ]}
        />
        <Select
          name="private"
          label="Privasi"
          value={fPrivate}
          pairs={[
            { value: "1", label: "Privat" },
            { value: "0", label: "Publik" },
          ]}
        />

        <button
          type="submit"
          className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-sm font-medium text-ink-soft hover:bg-surface"
        >
          Terapkan
        </button>
        {anyFilter && (
          <Link href="/users" className="self-center text-sm text-ink-faint hover:text-ink-soft">
            Bersihkan
          </Link>
        )}
      </form>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
            <tr>
              {(["nama", "username", "prodi", "kelas"] as SortKey[]).map((key) => (
                <th key={key} className="px-4 py-2 font-medium">
                  <Link href={sortHref(key)} className="hover:text-ink">
                    {SORT_LABEL[key]}
                    {sort === key && <span className="ml-1">{dir === "asc" ? "↑" : "↓"}</span>}
                  </Link>
                </th>
              ))}
              <th className="px-4 py-2 font-medium">Instagram</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">
                <Link href={sortHref("bergabung")} className="hover:text-ink">
                  Bergabung
                  {sort === "bergabung" && <span className="ml-1">{dir === "asc" ? "↑" : "↓"}</span>}
                </Link>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <Empty>
                    {anyFilter
                      ? "Tidak ada akun yang cocok dengan filter ini."
                      : "Belum ada pengguna."}
                  </Empty>
                </td>
              </tr>
            )}

            {rows.map((u) => (
              <tr key={u.id} className="border-b border-line last:border-0 hover:bg-canvas">
                <td className="px-4 py-2">
                  <UserChip user={u} size={28} subtitle={u.discord_id ?? "tanpa Discord ID"} />
                </td>
                <td className="px-4 py-2 text-ink-soft">
                  {u.username ? `@${u.username}` : <span className="text-ink-faint">—</span>}
                </td>
                <td className="px-4 py-2">
                  {u.prodi ? (
                    <Link
                      href={`/prodi/${encodeURIComponent(u.prodi.trim())}`}
                      className="text-ink-soft hover:text-brand"
                    >
                      {u.prodi}
                    </Link>
                  ) : (
                    <Link href={`/prodi/${NONE}`} className="text-ink-faint hover:text-brand">
                      belum ada
                    </Link>
                  )}
                </td>
                <td className="px-4 py-2">
                  {u.kelas ? (
                    <Link
                      href={`/kelas/${encodeURIComponent(u.kelas)}`}
                      className="font-mono text-xs text-ink-soft hover:text-brand"
                    >
                      {u.kelas}
                    </Link>
                  ) : (
                    <span className="text-ink-faint">—</span>
                  )}
                </td>
                <td className="px-4 py-2 text-ink-soft">
                  {u.instagram ? (
                    <a
                      href={`https://instagram.com/${u.instagram.replace(/^@/, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-brand"
                    >
                      @{u.instagram.replace(/^@/, "")}
                    </a>
                  ) : (
                    <span className="text-ink-faint">—</span>
                  )}
                </td>
                <td className="px-4 py-2">
                  <span className="flex flex-wrap gap-1">
                    {u.is_verified ? (
                      <Badge tone="ok">terverifikasi</Badge>
                    ) : (
                      <Badge tone="warn">belum</Badge>
                    )}
                    {isOspekReady(u) && <Badge tone="brand">siap ospek</Badge>}
                    {u.is_private && <Badge tone="neutral">privat</Badge>}
                  </span>
                </td>
                <td className="px-4 py-2 text-xs text-ink-soft">{fmtDate(u.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        base="/users"
        page={page}
        perPage={PER_PAGE}
        total={total}
        q={q}
        sort={sort}
        dir={dir}
        extra={extra}
      />
    </div>
  );
}

/**
 * Satu dropdown filter. Nilai kosong = "semua", dan `NONE` = "kolomnya kosong"
 * — dua keadaan yang berbeda dan sama-sama perlu bisa dipilih.
 */
function Select({
  name,
  label,
  value,
  options,
  pairs,
  noneLabel,
}: {
  name: string;
  label: string;
  value: string;
  options?: string[];
  pairs?: { value: string; label: string }[];
  noneLabel?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-ink-faint">{label}</span>
      <select
        name={name}
        defaultValue={value}
        className="rounded-lg border border-line bg-canvas px-2 py-1.5 text-sm text-ink"
      >
        <option value="">Semua</option>
        {noneLabel && <option value={NONE}>{noneLabel}</option>}
        {options?.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        {pairs?.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}
