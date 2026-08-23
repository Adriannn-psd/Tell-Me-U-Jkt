import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { loadOspekPhotos, groupPhotosByKelas, photosInFolder } from "@/lib/ospek";
import { NONE } from "@/lib/people";
import { nf, fmtDateTime } from "@/lib/format";
import { StatRow } from "@/components/StatCard";
import { Badge, Card, Empty } from "@/components/ui";
import { OspekGallery } from "@/components/OspekGallery";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ kelas: string }> };

export default async function FotoOspekFolderPage({ params }: Props) {
  await requireAdmin();

  const { kelas: segment } = await params;
  const key = segment === NONE ? NONE : decodeURIComponent(segment);

  const { photos: all, truncated, error } = await loadOspekPhotos();
  const folder = groupPhotosByKelas(all).find((f) => f.key === key);
  if (!folder) notFound();

  const photos = photosInFolder(all, key);

  return (
    <div className="space-y-5">
      <div>
        <Link href="/foto-ospek" className="text-sm text-ink-soft hover:text-ink">
          ← Foto ospek
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1
            className={`text-xl font-semibold text-ink ${key === NONE ? "" : "font-mono"}`}
          >
            {folder.label}
          </h1>
          {folder.prodi && <Badge tone="brand">{folder.prodi}</Badge>}
          {key !== NONE && (
            <Link href={`/kelas/${encodeURIComponent(key)}`} className="text-sm text-brand hover:underline">
              Buka halaman kelas →
            </Link>
          )}
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          {key === NONE ? (
            <>
              Foto yang kedua pihaknya belum punya kolom{" "}
              <code className="font-mono text-xs">kelas</code>, jadi tidak ada folder kelas yang bisa
              memuatnya. Begitu salah satu orangnya diberi kelas, fotonya pindah sendiri ke folder
              itu.
            </>
          ) : (
            <>
              Semua foto yang salah satu pihaknya anggota kelas ini — termasuk mutualan dengan orang
              dari kelas lain, jadi foto yang sama juga tampil di folder kelas lawannya.
            </>
          )}
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          Gagal memuat data: {error} — daftar di bawah tidak lengkap.
        </p>
      )}

      {truncated && (
        <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          Jumlah barisnya melebihi batas aman yang ditarik halaman ini, jadi sebagian foto tidak ikut
          tampil.
        </p>
      )}

      <StatRow
        stats={[
          { label: "Foto", value: folder.photos, note: `Terbaru ${fmtDateTime(folder.latest)}` },
          { label: "Orang terlibat", value: folder.people, note: "Dihitung dari kedua sisi scan" },
          {
            label: "Mutualan sekelas",
            value: folder.internal,
            note:
              key === NONE
                ? "tidak berlaku untuk bucket ini"
                : `${nf(folder.photos - folder.internal)} dengan kelas lain`,
          },
          {
            label: "Tanpa gambar",
            value: folder.withoutImage,
            note: "Baris ada, foto-nya tidak pernah masuk",
            alertWhenPositive: true,
          },
        ]}
      />

      <Card
        title={`Galeri (${nf(photos.length)})`}
        description="Klik satu foto untuk melihat arah scan-nya, waktunya, dan menghapusnya."
      >
        {photos.length === 0 ? (
          <Empty>Folder ini kosong.</Empty>
        ) : (
          <OspekGallery photos={photos} />
        )}
      </Card>
    </div>
  );
}
