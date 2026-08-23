import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadDirectory, loadKelasRows, isOspekReady, displayNameOf } from "@/lib/people";
import type { DirectoryUser } from "@/lib/people";
import { partsOfKelas, prodiForKelas } from "@/lib/kelas";
import { nf, share, fmtDateTime } from "@/lib/format";
import { StatRow } from "@/components/StatCard";
import { Badge, Card, Empty, Mono, ExternalLink } from "@/components/ui";
import { UserChip } from "@/components/UserChip";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ kelas: string }> };

type ScanRow = {
  id: string;
  scanner_id: string | null;
  scanned_id: string | null;
  photo_url: string | null;
  created_at: string | null;
};

export default async function KelasDetailPage({ params }: Props) {
  await requireAdmin();

  const { kelas: segment } = await params;
  const kelas = decodeURIComponent(segment);

  const { rows: users } = await loadDirectory();
  const rows = await loadKelasRows(users);
  const row = rows.find((r) => r.kelas === kelas);
  if (!row) notFound();

  const members = users.filter((u) => u.kelas === kelas);
  const parts = partsOfKelas(kelas);
  const prodi = prodiForKelas(kelas);

  /*
    Scan ospek dihitung dari sisi admin, bukan dari sisi satu mahasiswa.

    Papan di web utama hanya mengembalikan scan yang pemirsanya ikut terlibat
    (`app/api/ospek/board/[kelas]/route.ts:38`), jadi tidak ada satu pun tempat
    di web utama yang bisa menjawab "siapa di kelas ini yang belum kenal
    siapa pun". Di sini seluruh baris yang menyentuh anggota kelas ditarik
    sekali, lalu pasangannya dihitung di memori.

    Discord ID hanya berisi angka, tapi tetap disaring sebelum masuk `.in.()`
    karena nilainya diinterpolasi ke string filter PostgREST.
  */
  const discordIds = members
    .map((u) => u.discord_id)
    .filter((id): id is string => Boolean(id) && /^\d+$/.test(id!));

  let scans: ScanRow[] = [];
  let scanError: string | null = null;
  if (discordIds.length > 0) {
    const list = discordIds.join(",");
    const { data, error } = await supabaseAdmin
      .from("ospek_scans")
      .select("id, scanner_id, scanned_id, photo_url, created_at")
      .or(`scanner_id.in.(${list}),scanned_id.in.(${list})`)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("[kelas] gagal memuat ospek_scans:", error.message);
      scanError = error.message;
    }
    scans = (data ?? []) as ScanRow[];
  }

  const inClass = new Set(discordIds);
  /** Discord ID → lawan-lawan yang sudah dipasangkan dengannya. */
  const partners = new Map<string, Set<string>>();
  const addPair = (a: string, b: string) => {
    if (!partners.has(a)) partners.set(a, new Set());
    partners.get(a)!.add(b);
  };
  for (const s of scans) {
    if (!s.scanner_id || !s.scanned_id) continue;
    addPair(s.scanner_id, s.scanned_id);
    addPair(s.scanned_id, s.scanner_id);
  }

  const statOf = (u: (typeof members)[number]) => {
    const set = u.discord_id ? partners.get(u.discord_id) : undefined;
    const all = set ? [...set] : [];
    return { sekelas: all.filter((id) => inClass.has(id)).length, total: all.length };
  };

  /** Scan yang kedua pihaknya anggota kelas ini — itu yang jadi target papan. */
  const internal = scans.filter(
    (s) => s.scanner_id && s.scanned_id && inClass.has(s.scanner_id) && inClass.has(s.scanned_id)
  );
  const belumScan = members.filter((u) => statOf(u).total === 0);
  const targetPasangan = (members.length * (members.length - 1)) / 2;

  const sheetUrl = row.spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${row.spreadsheetId}`
    : null;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/kelas" className="text-sm text-ink-soft hover:text-ink">
          ← Kelas
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-xl font-semibold text-ink">{kelas}</h1>
          {row.validFormat ? (
            <Badge tone="ok">format valid</Badge>
          ) : (
            <Badge tone="warn">format tidak standar</Badge>
          )}
          {row.spreadsheetId ? (
            <Badge tone="brand">sheet terdaftar</Badge>
          ) : (
            <Badge tone="neutral">tanpa sheet</Badge>
          )}
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          {prodi ? (
            <>
              Prefiks <code className="font-mono text-xs">{parts.prefix}</code> menandai prodi{" "}
              <Link href={`/prodi/${encodeURIComponent(prodi)}`} className="text-brand hover:underline">
                {prodi}
              </Link>
              , angkatan 20{parts.tahun}, jalur {parts.tengah}, nomor {parts.nomor}.
            </>
          ) : (
            <>
              Prefiks kelas ini tidak cocok dengan satu pun prodi resmi, jadi prodinya tidak bisa
              disimpulkan dari namanya.
            </>
          )}
        </p>
      </div>

      {row.prodiFromMembers.some((p) => p !== row.prodiFromPrefix) && (
        <div className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn">
          <p className="font-semibold">Prodi anggota tidak seragam dengan prefiks kelas</p>
          <p className="mt-1">
            Prefiks menyatakan <strong>{row.prodiFromPrefix ?? "tidak diketahui"}</strong>, tapi
            kolom <code className="font-mono text-xs">prodi</code> anggotanya berisi{" "}
            {row.prodiFromMembers.map((p) => `"${p}"`).join(", ")}. Satu di antaranya salah — dan
            karena kelas itu paten sekali diisi, biasanya yang salah adalah kolom prodinya.
          </p>
        </div>
      )}

      {scanError && (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          Gagal memuat scan ospek: {scanError} — kolom mutualan di bawah kosong, bukan berarti nol.
        </p>
      )}

      <StatRow
        stats={[
          { label: "Anggota", value: members.length, note: `${nf(row.verified)} terverifikasi` },
          {
            label: "Siap ikut ospek",
            value: row.ospekReady,
            note: share(row.ospekReady, members.length, "anggota"),
          },
          {
            label: "Mutualan sekelas",
            value: internal.length,
            note:
              targetPasangan > 0
                ? `dari ${nf(targetPasangan)} kemungkinan pasangan`
                : "belum ada pasangan yang mungkin",
          },
          {
            label: "Belum punya mutualan",
            value: belumScan.length,
            note: "Belum pernah scan dan belum pernah di-scan",
            alertWhenPositive: true,
          },
        ]}
      />

      {/*
        Kartu ini read-only sekarang. Baris `ospek_sheets` ditulis sendiri oleh web
        utama saat sheet-nya dibuat, dan tidak ada gunanya disunting dari sini:
        salah satu karakter di ID-nya membuat `appendToSheet()` gagal diam-diam,
        jadi satu kelas berhenti tercatat tanpa satu pun pesan error. Aksinya
        diarahkan ke galeri fotonya — itu yang benar-benar diurus dari panel.
      */}
      <Card
        title="Spreadsheet ospek"
        description="Dipakai web utama untuk mencatat setiap mutualan baru ke Google Sheets. Barisnya dibuat otomatis dari web utama, bukan dari panel ini."
        action={
          <Link
            href={`/foto-ospek/${encodeURIComponent(kelas)}`}
            className="text-sm text-brand hover:underline"
          >
            Lihat foto ospek kelas ini →
          </Link>
        }
      >
        {sheetUrl ? (
          <div className="space-y-1 text-sm">
            <p>
              <Mono>{row.spreadsheetId}</Mono>
            </p>
            <p>
              <ExternalLink href={sheetUrl}>Buka di Google Sheets</ExternalLink>
            </p>
          </div>
        ) : (
          <p className="text-sm text-ink-soft">
            Belum ada. Scan tetap tersimpan di database, tapi{" "}
            <code className="font-mono text-xs">appendToSheet()</code> di web utama diam-diam
            berhenti — jadi mutualan kelas ini tidak pernah masuk spreadsheet mana pun.
          </p>
        )}
      </Card>

      <Card
        title={`Anggota (${nf(members.length)})`}
        description="Kolom mutualan menghitung pasangan scan, bukan jumlah foto: satu pasangan hanya sekali."
        action={
          <Link
            href={`/users?kelas=${encodeURIComponent(kelas)}`}
            className="text-sm text-brand hover:underline"
          >
            Buka di daftar pengguna →
          </Link>
        }
      >
        {members.length === 0 ? (
          <Empty>
            Kelas ini belum punya anggota — barisnya muncul karena sheet-nya sudah didaftarkan
            lebih dulu.
          </Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-4 py-2 font-medium">Nama</th>
                  <th className="px-4 py-2 font-medium">Prodi</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 text-right font-medium">Mutualan sekelas</th>
                  <th className="px-4 py-2 text-right font-medium">Total mutualan</th>
                </tr>
              </thead>
              <tbody>
                {members.map((u) => {
                  const s = statOf(u);
                  return (
                    <tr key={u.id} className="border-b border-line last:border-0 hover:bg-canvas">
                      <td className="px-4 py-2">
                        <UserChip user={u} size={28} />
                      </td>
                      <td className="px-4 py-2 text-ink-soft">
                        {u.prodi ? (
                          <Link
                            href={`/prodi/${encodeURIComponent(u.prodi)}`}
                            className="hover:text-brand"
                          >
                            {u.prodi}
                          </Link>
                        ) : (
                          <span className="text-ink-faint">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2">
                        <span className="flex flex-wrap gap-1">
                          {isOspekReady(u) ? (
                            <Badge tone="ok">siap ospek</Badge>
                          ) : (
                            <>
                              {!u.is_verified && <Badge tone="warn">belum verifikasi</Badge>}
                              {!u.instagram && <Badge tone="neutral">tanpa Instagram</Badge>}
                            </>
                          )}
                          {u.is_private && <Badge tone="neutral">privat</Badge>}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right font-medium text-ink">
                        {nf(s.sekelas)}
                        <span className="ml-1 text-xs font-normal text-ink-faint">
                          / {nf(Math.max(members.length - 1, 0))}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right text-ink-soft">{nf(s.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {belumScan.length > 0 && (
        <Card
          title={`Belum punya mutualan (${nf(belumScan.length)})`}
          description="Tidak pernah muncul di ospek_scans, baik sebagai pemindai maupun yang dipindai."
        >
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {belumScan.map((u) => (
              <li key={u.id}>
                <UserChip
                  user={u}
                  subtitle={isOspekReady(u) ? "siap ospek, belum mulai" : "gerbang ospek belum lolos"}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card
        title={`Scan terbaru (${nf(scans.length)})`}
        description="Semua baris ospek_scans yang menyentuh anggota kelas ini, termasuk pasangan dari kelas lain."
      >
        {scans.length === 0 ? (
          <Empty>Belum ada scan sama sekali di kelas ini.</Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-4 py-2 font-medium">Pemindai</th>
                  <th className="px-4 py-2 font-medium">Yang dipindai</th>
                  <th className="px-4 py-2 font-medium">Foto</th>
                  <th className="px-4 py-2 font-medium">Waktu</th>
                </tr>
              </thead>
              <tbody>
                {scans.slice(0, 50).map((s) => (
                  <tr key={s.id} className="border-b border-line last:border-0 hover:bg-canvas">
                    <td className="px-4 py-2">
                      <ScanParty discordId={s.scanner_id} users={users} inClass={inClass} />
                    </td>
                    <td className="px-4 py-2">
                      <ScanParty discordId={s.scanned_id} users={users} inClass={inClass} />
                    </td>
                    <td className="px-4 py-2">
                      {s.photo_url ? (
                        <ExternalLink href={s.photo_url}>lihat foto</ExternalLink>
                      ) : (
                        <span className="text-ink-faint">tanpa foto</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-xs text-ink-soft">{fmtDateTime(s.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {scans.length > 50 && (
              <p className="px-4 pt-3 text-xs text-ink-faint">
                Menampilkan 50 terbaru dari {nf(scans.length)}.
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

/**
 * Satu pihak dalam satu baris scan.
 *
 * `ospek_scans` menyimpan Discord ID, bukan `users.id`, jadi namanya harus
 * dicari balik ke direktori. Kalau tidak ketemu — akunnya sudah dihapus tapi
 * scan-nya tertinggal — Discord ID mentahnya yang ditampilkan, bukan dibiarkan
 * kosong.
 */
function ScanParty({
  discordId,
  users,
  inClass,
}: {
  discordId: string | null;
  users: DirectoryUser[];
  inClass: Set<string>;
}) {
  if (!discordId) return <span className="text-ink-faint">—</span>;
  const u = users.find((x) => x.discord_id === discordId);
  if (!u) return <Mono>{discordId}</Mono>;
  return (
    <span className="flex items-center gap-2">
      <Link href={`/users/${u.id}`} className="text-sm text-ink hover:text-brand">
        {displayNameOf(u)}
      </Link>
      {!inClass.has(discordId) && <Badge tone="neutral">kelas lain</Badge>}
    </span>
  );
}
