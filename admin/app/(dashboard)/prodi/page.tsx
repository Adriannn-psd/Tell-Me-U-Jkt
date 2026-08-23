import Link from "next/link";
import { requireAdmin } from "@/lib/dal";
import { loadDirectory, groupByProdi, NONE } from "@/lib/people";
import { nf, share } from "@/lib/format";
import { StatRow } from "@/components/StatCard";
import { Badge, Empty } from "@/components/ui";
import { PRODI_CLASS_PREFIX } from "@/lib/kelas";

export const dynamic = "force-dynamic";

export default async function ProdiListPage() {
  await requireAdmin();

  const { rows: users, truncated, error } = await loadDirectory();
  const buckets = groupByProdi(users);

  const totalKelas = new Set(users.map((u) => u.kelas).filter(Boolean)).size;
  const tanpaProdi = buckets.find((b) => b.prodi === null)?.total ?? 0;
  const anomali = buckets.filter((b) => b.prodi !== null && !b.known);
  const ejaanLain = buckets.filter((b) => b.variants.length > 0);

  /*
    Prodi resmi yang belum punya satu pun mahasiswa tetap ditampilkan sebagai
    baris kosong. Kalau tidak, "Informatika: 0" tidak bisa dibedakan dari
    "Informatika tidak ada di sistem" — dan yang pertama itu informasi.
  */
  const kosong = Object.keys(PRODI_CLASS_PREFIX).filter(
    (p) => !buckets.some((b) => b.prodi === p)
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Program studi</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Dihitung dari kolom <code className="font-mono text-xs">users.prodi</code>. Klik satu
          prodi untuk melihat kelas-kelasnya, lalu klik kelasnya untuk melihat anggotanya.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          Gagal memuat pengguna: {error} — angka di bawah tidak lengkap.
        </p>
      )}

      {truncated && (
        <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          Baris pengguna melebihi batas aman yang ditarik halaman ini, jadi hitungannya
          dipotong. Angka di bawah adalah batas bawah, bukan total sebenarnya.
        </p>
      )}

      <StatRow
        stats={[
          { label: "Mahasiswa terdaftar", value: users.length, note: "Semua akun yang pernah login" },
          {
            label: "Prodi terpakai",
            value: buckets.filter((b) => b.prodi !== null).length,
            note: `${Object.keys(PRODI_CLASS_PREFIX).length} prodi resmi di sistem`,
          },
          { label: "Kelas aktif", value: totalKelas, note: "Kelas yang punya minimal 1 anggota", href: "/kelas" },
          {
            label: "Belum punya prodi",
            value: tanpaProdi,
            note: share(tanpaProdi, users.length),
            alertWhenPositive: true,
            href: `/users?prodi=${NONE}`,
          },
        ]}
      />

      {anomali.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn">
          <p className="font-semibold">
            {anomali.length} nilai prodi tidak dikenal sistem kelas
          </p>
          <p className="mt-1">
            {anomali.map((b) => `"${b.prodi}" (${nf(b.total)} orang)`).join(", ")}. Nilai ini
            tidak cocok dengan satu pun dari lima prodi resmi, jadi{" "}
            <code className="font-mono text-xs">prefixForProdi()</code> mengembalikan null:
            mahasiswa tersebut <strong>tidak bisa diberi kelas</strong> sampai kolom prodinya
            dibetulkan.
          </p>
        </div>
      )}

      {ejaanLain.length > 0 && (
        <div className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
          <p className="font-semibold text-ink">Satu prodi, lebih dari satu ejaan</p>
          <p className="mt-1">
            {ejaanLain
              .map(
                (b) =>
                  `${b.variants.map((v) => `"${v}"`).join(", ")} dihitung sebagai ${b.label}`
              )
              .join("; ")}
            . Keduanya prodi yang sama, jadi barisnya digabung di sini — tapi kolom{" "}
            <code className="font-mono text-xs">users.prodi</code> masih menyimpan ejaan
            aslinya, dan itulah yang dilihat mahasiswa di profilnya sendiri.
          </p>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
            <tr>
              <th className="px-4 py-2 font-medium">Prodi</th>
              <th className="px-4 py-2 font-medium">Prefix kelas</th>
              <th className="px-4 py-2 text-right font-medium">Mahasiswa</th>
              <th className="px-4 py-2 text-right font-medium">Terverifikasi</th>
              <th className="px-4 py-2 text-right font-medium">Punya kelas</th>
              <th className="px-4 py-2 text-right font-medium">Siap ospek</th>
              <th className="px-4 py-2 text-right font-medium">Kelas</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {buckets.length === 0 && (
              <tr>
                <td colSpan={8}>
                  <Empty>Belum ada pengguna.</Empty>
                </td>
              </tr>
            )}

            {buckets.map((b) => (
              <tr key={b.slug} className="border-b border-line last:border-0 hover:bg-canvas">
                <td className="px-4 py-2">
                  <Link href={`/prodi/${b.slug}`} className="font-medium text-ink hover:text-brand">
                    {b.label}
                  </Link>
                  {b.prodi !== null && !b.known && (
                    <span className="ml-2">
                      <Badge tone="warn">tidak dikenal</Badge>
                    </span>
                  )}
                  {b.variants.length > 0 && (
                    <p className="mt-0.5 text-xs text-ink-faint">
                      termasuk {b.variants.map((v) => `"${v}"`).join(", ")}
                    </p>
                  )}
                </td>
                <td className="px-4 py-2">
                  {b.prefix ? (
                    <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink-soft">
                      {b.prefix}
                    </code>
                  ) : (
                    <span className="text-ink-faint">tidak ada</span>
                  )}
                </td>
                <td className="px-4 py-2 text-right font-medium text-ink">{nf(b.total)}</td>
                <td className="px-4 py-2 text-right text-ink-soft">
                  {nf(b.verified)}
                  <span className="ml-1 text-xs text-ink-faint">
                    {b.total > 0 ? `${Math.round((b.verified / b.total) * 100)}%` : ""}
                  </span>
                </td>
                <td className="px-4 py-2 text-right text-ink-soft">
                  {nf(b.withKelas)}
                  <span className="ml-1 text-xs text-ink-faint">
                    {b.total > 0 ? `${Math.round((b.withKelas / b.total) * 100)}%` : ""}
                  </span>
                </td>
                <td className="px-4 py-2 text-right text-ink-soft">{nf(b.ospekReady)}</td>
                <td className="px-4 py-2 text-right text-ink-soft">{nf(b.classes.length)}</td>
                <td className="px-4 py-2 text-right">
                  <Link href={`/prodi/${b.slug}`} className="text-brand hover:underline">
                    Buka
                  </Link>
                </td>
              </tr>
            ))}

            {kosong.map((p) => (
              <tr key={p} className="border-b border-line last:border-0">
                <td className="px-4 py-2 text-ink-faint">{p}</td>
                <td className="px-4 py-2">
                  <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink-faint">
                    {PRODI_CLASS_PREFIX[p]}
                  </code>
                </td>
                <td className="px-4 py-2 text-right text-ink-faint">0</td>
                <td className="px-4 py-2 text-right text-ink-faint">0</td>
                <td className="px-4 py-2 text-right text-ink-faint">0</td>
                <td className="px-4 py-2 text-right text-ink-faint">0</td>
                <td className="px-4 py-2 text-right text-ink-faint">0</td>
                <td className="px-4 py-2 text-right text-xs text-ink-faint">belum ada</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
