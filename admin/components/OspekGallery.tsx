"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { deleteOspekScan } from "@/actions/ospek";
import { fmtDateTime } from "@/lib/format";

/**
 * Galeri foto mutualan + panel detailnya.
 *
 * Satu-satunya bagian ospek di panel ini yang harus client: ubin yang bisa
 * diklik, modal, dan tombol hapus yang menghilangkan ubinnya tanpa memuat ulang
 * seluruh halaman. Datanya tetap dihitung di server (`lib/ospek.ts`) dan dikirim
 * jadi props — komponen ini tidak pernah menyentuh Supabase.
 *
 * Tipe props-nya ditulis ulang di sini, tidak diimpor dari `lib/ospek.ts`, supaya
 * berkas server-only itu tidak ikut tersangkut ke bundel klien lewat jalur mana
 * pun. Bentuknya sengaja dibuat kompatibel struktural dengan `OspekPhoto`.
 */

export type GalleryParty = {
  discordId: string | null;
  userId: string | null;
  name: string;
  username: string | null;
  instagram: string | null;
  avatarUrl: string | null;
  kelas: string | null;
  prodi: string | null;
  known: boolean;
};

export type GalleryPhoto = {
  id: string;
  photoUrl: string | null;
  createdAt: string | null;
  scanner: GalleryParty;
  scanned: GalleryParty;
};

export function OspekGallery({ photos: initial }: { photos: GalleryPhoto[] }) {
  const [photos, setPhotos] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const open = photos.find((p) => p.id === openId) ?? null;

  const close = () => {
    setOpenId(null);
    setError(null);
  };

  const remove = (id: string) => {
    if (!window.confirm("Hapus foto ini? Gambarnya ikut dihapus dari Cloudinary dan tidak bisa dikembalikan.")) {
      return;
    }
    setError(null);
    start(async () => {
      const res = await deleteOspekScan(id);
      if (res.ok) {
        setPhotos((prev) => prev.filter((p) => p.id !== id));
        setNote(res.note ?? null);
        setOpenId(null);
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <>
      {note && (
        <p className="mb-3 rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          {note}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
        {photos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpenId(p.id)}
            className="group flex flex-col gap-1.5 text-left"
          >
            <span className="relative block aspect-square overflow-hidden rounded-xl border border-line bg-canvas transition group-hover:border-brand">
              {p.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photoUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center text-xs text-ink-faint">
                  tanpa gambar
                </span>
              )}
            </span>
            <span className="block min-w-0">
              <span className="block truncate text-xs font-medium text-ink group-hover:text-brand">
                {p.scanner.name}
              </span>
              <span className="block truncate text-xs text-ink-faint">& {p.scanned.name}</span>
            </span>
          </button>
        ))}
      </div>

      {open && (
        <PhotoDialog
          photo={open}
          pending={pending}
          error={error}
          onClose={close}
          onDelete={() => remove(open.id)}
        />
      )}
    </>
  );
}

/**
 * Panel detail satu foto.
 *
 * Peran keduanya ditulis eksplisit ("Memindai QR" / "Pemilik QR yang dipindai"),
 * bukan "A & B", karena di panel admin arah scan itulah yang menjelaskan siapa
 * yang mengumpulkan mutualan dan siapa yang hanya menunjukkan QR-nya. Di web
 * utama pembedaan yang sama pernah hilang dan panelnya berbunyi "Rahmat & Rahmat".
 */
function PhotoDialog({
  photo,
  pending,
  error,
  onClose,
  onDelete,
}: {
  photo: GalleryPhoto;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-line bg-surface md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-h-0 flex-1 items-center justify-center bg-canvas p-3">
          {photo.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo.photoUrl}
              alt={`${photo.scanner.name} & ${photo.scanned.name}`}
              className="max-h-[70vh] max-w-full rounded-lg object-contain"
            />
          ) : (
            <p className="py-16 text-sm text-ink-faint">
              Baris ini tidak punya <code className="font-mono text-xs">photo_url</code>.
            </p>
          )}
        </div>

        <div className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-line px-4 py-4 md:w-[320px] md:border-l md:border-t-0">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Detail foto</h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-line px-2 py-0.5 text-sm text-ink-soft hover:text-ink"
            >
              Tutup
            </button>
          </div>

          <PartyBlock role="Memindai QR" party={photo.scanner} />
          <PartyBlock role="Pemilik QR yang dipindai" party={photo.scanned} />

          <div>
            <p className="text-xs text-ink-faint">Waktu mutualan</p>
            <p className="text-sm text-ink">{fmtDateTime(photo.createdAt)}</p>
          </div>

          <div>
            <p className="text-xs text-ink-faint">ID baris</p>
            <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-xs break-all text-ink-soft">
              {photo.id}
            </code>
          </div>

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={onDelete}
            disabled={pending}
            className="mt-auto rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
          >
            {pending ? "Menghapus…" : "Hapus foto"}
          </button>
        </div>
      </div>
    </div>
  );
}

function PartyBlock({ role, party }: { role: string; party: GalleryParty }) {
  return (
    <div>
      <p className="text-xs text-ink-faint">{role}</p>
      <p className="text-sm font-medium text-ink">
        {party.userId ? (
          <Link href={`/users/${party.userId}`} className="hover:text-brand">
            {party.name}
          </Link>
        ) : (
          // Akunnya sudah tidak ada di `users`, jadi tidak ada halaman yang bisa
          // dituju — Discord ID mentahnya tetap ditampilkan supaya barisnya
          // masih bisa ditelusuri.
          <span className="font-mono text-xs text-ink-soft">{party.name}</span>
        )}
      </p>
      <p className="text-xs text-ink-soft">
        {party.kelas ? (
          <Link href={`/kelas/${encodeURIComponent(party.kelas)}`} className="hover:text-brand">
            {party.kelas}
          </Link>
        ) : (
          <span className="text-ink-faint">tanpa kelas</span>
        )}
        {party.instagram && (
          <>
            {" · "}
            <a
              href={`https://instagram.com/${party.instagram}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand hover:underline"
            >
              @{party.instagram}
            </a>
          </>
        )}
      </p>
    </div>
  );
}
