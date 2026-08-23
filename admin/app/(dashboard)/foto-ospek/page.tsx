import Link from "next/link";
import { requireAdmin } from "@/lib/dal";
import { loadOspekPhotos, groupPhotosByKelas } from "@/lib/ospek";
import { NONE } from "@/lib/people";
import { nf, fmtDateTime } from "@/lib/format";
import { StatRow } from "@/components/StatCard";
import { Badge, Empty } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function FotoOspekPage() {
  await requireAdmin();

  const { photos, truncated, error } = await loadOspekPhotos();
  const folders = groupPhotosByKelas(photos);

  const kelasFolders = folders.filter((f) => f.key !== NONE);
  const tanpaKelas = folders.find((f) => f.key === NONE) ?? null;
  const tanpaGambar = photos.filter((p) => !p.photoUrl).length;
  const orang = new Set(
    photos.flatMap((p) => [p.scanner.discordId, p.scanned.discordId].filter(Boolean) as string[])
  ).size;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Foto ospek</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Folder per kelas, sama seperti papan mutualan yang dilihat mahasiswa — bedanya di sini
          semua orang ada, bukan hanya foto yang admin ikut terlibat di dalamnya. Satu foto muncul
          di folder kedua pihaknya, karena mutualan selalu melibatkan dua kelas.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          Gagal memuat data: {error} — folder di bawah tidak lengkap.
        </p>
      )}

      {truncated && (
        <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          Jumlah barisnya melebihi batas aman yang ditarik halaman ini, jadi hitungannya dipotong.
          Angka di bawah adalah batas bawah, bukan total sebenarnya.
        </p>
      )}

      <StatRow
        stats={[
          {
            label: "Total foto",
            value: photos.length,
            note: `${nf(orang)} orang terlibat`,
          },
          {
            label: "Kelas berisi foto",
            value: kelasFolders.length,
            note: "Folder yang punya minimal 1 mutualan",
          },
          {
            label: "Baris tanpa gambar",
            value: tanpaGambar,
            note: "Scan tersimpan, foto-nya gagal diunggah",
            alertWhenPositive: true,
          },
          {
            label: "Foto tanpa kelas",
            value: tanpaKelas?.photos ?? 0,
            note: "Kedua pihaknya belum punya kolom kelas",
            alertWhenPositive: true,
            href: tanpaKelas ? `/foto-ospek/${NONE}` : undefined,
          },
        ]}
      />

      {folders.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <Empty>Belum ada satu pun foto mutualan di tabel ospek_scans.</Empty>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {folders.map((f) => (
            <Link
              key={f.key}
              href={`/foto-ospek/${f.slug}`}
              className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition hover:border-brand hover:shadow-sm"
            >
              {/*
                Sampulnya foto asli pertama di folder itu, bukan ikon: dengan
                puluhan kelas yang namanya cuma beda dua karakter terakhir,
                gambar adalah satu-satunya pembeda yang bisa dikenali sekilas.
              */}
              <div className="relative aspect-[4/3] bg-canvas">
                {f.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={f.cover}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover opacity-90 transition group-hover:opacity-100"
                  />
                ) : (
                  <span className="flex h-full items-center justify-center text-xs text-ink-faint">
                    tanpa gambar
                  </span>
                )}
                <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-xs font-medium text-white">
                  {nf(f.photos)} foto
                </span>
              </div>

              <div className="flex flex-1 flex-col gap-1 px-3 py-2.5">
                <p className="truncate font-mono text-xs font-semibold text-ink group-hover:text-brand">
                  {f.label}
                </p>
                <p className="truncate text-xs text-ink-soft">{f.prodi ?? "prodi tidak diketahui"}</p>
                <p className="mt-auto pt-1 text-xs text-ink-faint">
                  {nf(f.people)} orang · {nf(f.internal)} sekelas
                </p>
                <p className="truncate text-xs text-ink-faint">
                  Terbaru: {fmtDateTime(f.latest)}
                </p>
                {f.withoutImage > 0 && (
                  <span className="pt-1">
                    <Badge tone="warn">{nf(f.withoutImage)} tanpa gambar</Badge>
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
