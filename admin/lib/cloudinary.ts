import "server-only";

import { v2 as cloudinary } from "cloudinary";

/**
 * Menghancurkan aset Cloudinary dari URL-nya.
 *
 * Kolom di database menyimpan URL penuh, bukan `public_id`, jadi id-nya harus
 * dipulihkan dari URL itu. Pemetaannya dipertahankan sama dengan web utama
 * (`app/api/ospek/scan/[id]/route.ts`): potong di `/upload/`, buang segmen versi
 * `v1234567/`, buang ekstensinya. Folder di dalam public_id ikut terbawa dan
 * memang harus — `ospek/abc123` bukan `abc123`.
 *
 * Kredensialnya `CLOUDINARY_*` yang sama dengan web utama. Kalau tidak ada,
 * fungsi ini melapor `skipped` alih-alih melempar: baris databasenya tetap boleh
 * dihapus, dan pemanggilnya yang memberi tahu admin bahwa fotonya masih ada.
 */

let configured = false;

function ensureConfig(): boolean {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !key || !secret) return false;

  if (!configured) {
    cloudinary.config({ cloud_name: cloud, api_key: key, api_secret: secret });
    configured = true;
  }
  return true;
}

export function publicIdFromUrl(url: string): string | null {
  if (!url.includes("res.cloudinary.com") && !url.includes("cloudinary.com")) return null;
  const afterUpload = url.split("/upload/")[1];
  if (!afterUpload) return null;

  // Transformasi (`q_auto,f_auto,w_1080/`) juga muncul di posisi ini kalau URL-nya
  // pernah dioptimalkan. Ciri segmen versi adalah `v` + angka, jadi semua segmen
  // sebelum itu dibuang; kalau tidak ada segmen versi, tidak ada yang dibuang.
  const segments = afterUpload.split("/");
  const versionAt = segments.findIndex((s) => /^v\d+$/.test(s));
  const idPath = (versionAt === -1 ? segments : segments.slice(versionAt + 1)).join("/");
  if (!idPath) return null;

  return idPath.replace(/\.\w+$/, "") || null;
}

export type DestroyResult =
  | { status: "destroyed"; publicId: string }
  | { status: "skipped"; reason: string };

export async function destroyByUrl(url?: string | null): Promise<DestroyResult> {
  if (!url) return { status: "skipped", reason: "baris ini tidak punya URL foto" };

  const publicId = publicIdFromUrl(url);
  if (!publicId) {
    return { status: "skipped", reason: "URL-nya bukan aset Cloudinary" };
  }

  if (!ensureConfig()) {
    return {
      status: "skipped",
      reason: "kredensial CLOUDINARY_* tidak ada di environment panel ini",
    };
  }

  try {
    const res = await cloudinary.uploader.destroy(publicId);
    // `not found` bukan kegagalan yang perlu menahan penghapusan baris: fotonya
    // memang sudah tidak ada.
    if (res?.result === "ok" || res?.result === "not found") {
      return { status: "destroyed", publicId };
    }
    return { status: "skipped", reason: `Cloudinary menjawab "${res?.result}"` };
  } catch (err) {
    console.error("[cloudinary] destroy gagal:", publicId, err);
    return { status: "skipped", reason: "permintaan ke Cloudinary gagal" };
  }
}
