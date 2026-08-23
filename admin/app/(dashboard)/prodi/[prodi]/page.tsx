import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import {
  loadDirectory,
  groupByProdi,
  loadKelasRows,
  isOspekReady,
  prodiNameOf,
  NONE,
} from "@/lib/people";
import { canonicalProdi } from "@/lib/kelas";
import { nf, share, rest, joinNotes } from "@/lib/format";
import { StatRow } from "@/components/StatCard";
import { Badge, Card, Empty } from "@/components/ui";
import { UserChip } from "@/components/UserChip";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ prodi: string }> };

/** Berapa nama yang ditampilkan sebelum halaman ini menyuruh pindah ke daftar pengguna. */
const PREVIEW = 48;

export default async function ProdiDetailPage({ params }: Props) {
  await requireAdmin();

  const { prodi: segment } = await params;
  const raw = segment === NONE ? null : decodeURIComponent(segment);

  /*
    Segmen URL juga dibawa ke nama resmi. Tanpa ini, `/prodi/Teknik%20Informasi`
    — tautan yang wajar dibuat orang setelah melihat isi kolomnya — menghasilkan
    404, padahal prodinya ada; ia cuma dikelompokkan dengan nama resminya.
  */
  const wanted = raw === null ? null : canonicalProdi(raw) ?? raw;

  const { rows: users } = await loadDirectory();
  const bucket = groupByProdi(users).find((b) => b.prodi === wanted);
  if (!bucket) notFound();

  const members = users.filter((u) => prodiNameOf(u) === wanted);
  const tanpaKelas = members.filter((u) => !u.kelas);

  // Info spreadsheet per kelas ikut ditarik supaya kolom terakhir tabel kelas
  // bisa menjawab "kelas ini sudah punya sheet ospek atau belum" tanpa klik.
  const kelasRows = await loadKelasRows(users);
  const sheetOf = new Map(kelasRows.map((k) => [k.kelas, k.spreadsheetId]));

  const filterQuery = `?prodi=${bucket.slug}`;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/prodi" className="text-sm text-ink-soft hover:text-ink">
          ← Program studi
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold text-ink">{bucket.label}</h1>
          {bucket.prefix ? (
            <Badge tone="brand">{bucket.prefix}</Badge>
          ) : (
            <Badge tone="warn">tanpa prefix kelas</Badge>
          )}
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          {bucket.known ? (
            <>
              Kelas prodi ini selalu berawalan{" "}
              <code className="font-mono text-xs">{bucket.prefix}</code>.
            </>
          ) : wanted === null ? (
            <>
              Akun yang kolom <code className="font-mono text-xs">prodi</code>-nya masih kosong —
              biasanya karena login Discord-nya belum punya role prodi dan SKL-nya belum diunggah.
            </>
          ) : (
            <>
              Nilai prodi ini tidak dikenal sistem kelas, jadi anggotanya tidak bisa diberi
              kelas sampai kolomnya dibetulkan.
            </>
          )}
        </p>
        {bucket.variants.length > 0 && (
          <p className="mt-1 text-sm text-ink-soft">
            {bucket.variants.length === 1 ? "Satu ejaan lain" : `${bucket.variants.length} ejaan lain`}{" "}
            ikut dihitung di sini: {bucket.variants.map((v) => `"${v}"`).join(", ")}. Prodinya sama,
            jadi prefix kelasnya juga sama — tapi kolom{" "}
            <code className="font-mono text-xs">users.prodi</code> mereka masih berbunyi begitu.
          </p>
        )}
      </div>

      <StatRow
        stats={[
          { label: "Mahasiswa", value: bucket.total, note: share(bucket.total, users.length, "total pengguna") },
          {
            label: "Terverifikasi",
            value: bucket.verified,
            note: joinNotes(share(bucket.verified, bucket.total), rest(bucket.verified, bucket.total, "belum")),
          },
          {
            label: "Punya kelas",
            value: bucket.withKelas,
            note: joinNotes(share(bucket.withKelas, bucket.total), rest(bucket.withKelas, bucket.total, "belum")),
          },
          {
            label: "Siap ikut ospek",
            value: bucket.ospekReady,
            note: "Terverifikasi + kelas + Instagram",
          },
        ]}
      />

      <Card
        title={`Kelas (${nf(bucket.classes.length)})`}
        description="Diambil dari kelas yang benar-benar dipakai anggota prodi ini, bukan dari daftar tetap."
        action={
          <Link href="/kelas" className="text-sm text-brand hover:underline">
            Semua kelas →
          </Link>
        }
      >
        {bucket.classes.length === 0 ? (
          <Empty>Belum ada anggota prodi ini yang punya kelas.</Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-4 py-2 font-medium">Kelas</th>
                  <th className="px-4 py-2 text-right font-medium">Anggota</th>
                  <th className="px-4 py-2 text-right font-medium">Terverifikasi</th>
                  <th className="px-4 py-2 text-right font-medium">Siap ospek</th>
                  <th className="px-4 py-2 font-medium">Spreadsheet ospek</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {bucket.classes.map((k) => (
                  <tr key={k.kelas} className="border-b border-line last:border-0 hover:bg-canvas">
                    <td className="px-4 py-2">
                      <Link
                        href={`/kelas/${encodeURIComponent(k.kelas)}`}
                        className="font-mono text-xs font-medium text-ink hover:text-brand"
                      >
                        {k.kelas}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-right font-medium text-ink">{nf(k.members)}</td>
                    <td className="px-4 py-2 text-right text-ink-soft">{nf(k.verified)}</td>
                    <td className="px-4 py-2 text-right text-ink-soft">{nf(k.ospekReady)}</td>
                    <td className="px-4 py-2">
                      {sheetOf.get(k.kelas) ? (
                        <Badge tone="ok">terdaftar</Badge>
                      ) : (
                        <Badge tone="neutral">belum ada</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Link
                        href={`/kelas/${encodeURIComponent(k.kelas)}`}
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
        )}
      </Card>

      {tanpaKelas.length > 0 && (
        <Card
          title={`Belum punya kelas (${nf(tanpaKelas.length)})`}
          description="Fitur ospek terkunci untuk mereka: papan kelas hanya terbuka kalau kolom kelas terisi."
          action={
            <Link
              href={`/users${filterQuery}&kelas=${NONE}`}
              className="text-sm text-brand hover:underline"
            >
              Buka di daftar pengguna →
            </Link>
          }
        >
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tanpaKelas.slice(0, PREVIEW).map((u) => (
              <li key={u.id}>
                <UserChip
                  user={u}
                  subtitle={u.is_verified ? "terverifikasi" : "belum terverifikasi"}
                />
              </li>
            ))}
          </ul>
          {tanpaKelas.length > PREVIEW && (
            <p className="mt-3 text-xs text-ink-faint">
              +{nf(tanpaKelas.length - PREVIEW)} lainnya tidak ditampilkan di sini.
            </p>
          )}
        </Card>
      )}

      <Card
        title={`Semua mahasiswa (${nf(members.length)})`}
        description="Klik nama untuk membuka profil lengkapnya."
        action={
          <Link href={`/users${filterQuery}`} className="text-sm text-brand hover:underline">
            Buka di daftar pengguna →
          </Link>
        }
      >
        {members.length === 0 ? (
          <Empty>Tidak ada anggota.</Empty>
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {members.slice(0, PREVIEW).map((u) => (
                <li key={u.id}>
                  <UserChip
                    user={u}
                    subtitle={u.kelas ?? (isOspekReady(u) ? "siap ospek" : "belum punya kelas")}
                  />
                </li>
              ))}
            </ul>
            {members.length > PREVIEW && (
              <p className="mt-3 text-xs text-ink-faint">
                Menampilkan {nf(PREVIEW)} dari {nf(members.length)}. Sisanya ada di daftar
                pengguna, yang punya pencarian dan paginasi.
              </p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
