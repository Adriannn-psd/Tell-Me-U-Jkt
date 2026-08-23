import Link from "next/link";
import { requireAdmin } from "@/lib/dal";
import { loadDirectory, loadKelasRows, NONE } from "@/lib/people";
import { nf, share } from "@/lib/format";
import { StatRow } from "@/components/StatCard";
import { Badge, Empty } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function KelasListPage() {
  await requireAdmin();

  const { rows: users, truncated, error } = await loadDirectory();
  const rows = await loadKelasRows(users);

  const withMembers = rows.filter((r) => r.members > 0);
  const tanpaAnggota = rows.filter((r) => r.members === 0);
  const formatSalah = rows.filter((r) => !r.validFormat);
  const bentrokProdi = rows.filter(
    (r) =>
      r.prodiFromPrefix !== null &&
      r.prodiFromMembers.some((p) => p !== r.prodiFromPrefix)
  );
  const belumAdaSheet = withMembers.filter((r) => !r.spreadsheetId);
  const tanpaKelas = users.filter((u) => !u.kelas).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Kelas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Gabungan dari kolom <code className="font-mono text-xs">users.kelas</code> dan tabel{" "}
          <code className="font-mono text-xs">ospek_sheets</code>. Kelas yang sheet-nya sudah
          didaftarkan tapi belum ada anggotanya tetap ditampilkan.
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
          { label: "Kelas aktif", value: withMembers.length, note: "Punya minimal 1 anggota" },
          {
            label: "Sheet ospek terdaftar",
            value: rows.filter((r) => r.spreadsheetId).length,
            note: `${nf(belumAdaSheet.length)} kelas aktif belum punya sheet`,
            href: "/ospek_sheets",
          },
          {
            label: "Kelas tanpa anggota",
            value: tanpaAnggota.length,
            note: "Sheet-nya sudah ada, mahasiswanya belum masuk",
          },
          {
            label: "Pengguna tanpa kelas",
            value: tanpaKelas,
            note: share(tanpaKelas, users.length),
            alertWhenPositive: true,
            href: `/users?kelas=${NONE}`,
          },
        ]}
      />

      {formatSalah.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn">
          <p className="font-semibold">{formatSalah.length} kelas formatnya tidak standar</p>
          <p className="mt-1">
            {formatSalah.map((r) => r.kelas).join(", ")}. Nilai ini tidak lolos{" "}
            <code className="font-mono text-xs">isValidKelas()</code>, jadi prodinya tidak bisa
            disimpulkan dari prefiks dan papan ospeknya bisa berperilaku aneh.
          </p>
        </div>
      )}

      {bentrokProdi.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn">
          <p className="font-semibold">
            {bentrokProdi.length} kelas berisi anggota dari prodi lain
          </p>
          <p className="mt-1">
            {bentrokProdi.map((r) => r.kelas).join(", ")}. Prefiks kelas menyatakan satu prodi
            tapi kolom <code className="font-mono text-xs">prodi</code> anggotanya menyebut yang
            lain — salah satu dari keduanya salah tulis.
          </p>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
            <tr>
              <th className="px-4 py-2 font-medium">Kelas</th>
              <th className="px-4 py-2 font-medium">Prodi (dari prefiks)</th>
              <th className="px-4 py-2 text-right font-medium">Anggota</th>
              <th className="px-4 py-2 text-right font-medium">Terverifikasi</th>
              <th className="px-4 py-2 text-right font-medium">Siap ospek</th>
              <th className="px-4 py-2 font-medium">Sheet ospek</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <Empty>Belum ada kelas — belum satu pun pengguna punya kolom kelas terisi.</Empty>
                </td>
              </tr>
            )}

            {rows.map((r) => (
              <tr key={r.kelas} className="border-b border-line last:border-0 hover:bg-canvas">
                <td className="px-4 py-2">
                  <Link
                    href={`/kelas/${encodeURIComponent(r.kelas)}`}
                    className="font-mono text-xs font-medium text-ink hover:text-brand"
                  >
                    {r.kelas}
                  </Link>
                  {!r.validFormat && (
                    <span className="ml-2">
                      <Badge tone="warn">format aneh</Badge>
                    </span>
                  )}
                </td>
                <td className="px-4 py-2">
                  {r.prodiFromPrefix ? (
                    <Link
                      href={`/prodi/${encodeURIComponent(r.prodiFromPrefix)}`}
                      className="text-ink-soft hover:text-brand"
                    >
                      {r.prodiFromPrefix}
                    </Link>
                  ) : (
                    <span className="text-ink-faint">tidak diketahui</span>
                  )}
                  {r.prodiFromMembers.some((p) => p !== r.prodiFromPrefix) && (
                    <span className="ml-2">
                      <Badge tone="warn">anggota: {r.prodiFromMembers.join(", ")}</Badge>
                    </span>
                  )}
                </td>
                <td className="px-4 py-2 text-right font-medium text-ink">{nf(r.members)}</td>
                <td className="px-4 py-2 text-right text-ink-soft">{nf(r.verified)}</td>
                <td className="px-4 py-2 text-right text-ink-soft">{nf(r.ospekReady)}</td>
                <td className="px-4 py-2">
                  {r.spreadsheetId ? (
                    <Badge tone="ok">terdaftar</Badge>
                  ) : (
                    <Badge tone="neutral">belum ada</Badge>
                  )}
                </td>
                <td className="px-4 py-2 text-right">
                  <Link
                    href={`/kelas/${encodeURIComponent(r.kelas)}`}
                    className="text-brand hover:underline"
                  >
                    Buka
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
