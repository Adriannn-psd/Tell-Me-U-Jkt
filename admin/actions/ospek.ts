"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { destroyByUrl } from "@/lib/cloudinary";

/**
 * Hapus satu foto mutualan ospek.
 *
 * `ospek_scans` tidak masuk registry resource generik, jadi `deleteRow()` tidak
 * bisa dipakai — dan memang tidak boleh: barisnya membawa aset Cloudinary yang
 * harus ikut dihapus, kalau tidak gambarnya tetap bisa dibuka oleh siapa pun yang
 * pernah menyimpan URL-nya. Urutannya sama dengan web utama
 * (`app/api/ospek/scan/[id]/route.ts`): aset dulu, baris kemudian.
 *
 * Kalau Cloudinary gagal atau kredensialnya tidak ada, barisnya TETAP dihapus dan
 * pemanggilnya menerima `note` untuk diberitahukan ke admin. Alasannya: admin
 * menghapus foto karena isinya bermasalah, dan menahan penghapusan baris hanya
 * membuat foto itu tetap tampil di panel dan di web utama. Gambar yatim di
 * Cloudinary lebih ringan akibatnya daripada foto bermasalah yang masih terpasang
 * — dan `note`-nya membuat sisa pekerjaannya tidak hilang tanpa jejak.
 *
 * Hak minimum tetap "moderator", default panel: menertibkan konten memang
 * pekerjaan moderator. requireAdmin() dipanggil di sini, bukan hanya di halaman,
 * karena Server Action adalah endpoint POST-nya sendiri.
 */

export type DeleteScanState = { ok: true; note?: string } | { ok: false; error: string };

type ScanRow = {
  id: string;
  scanner_id: string | null;
  scanned_id: string | null;
  photo_url: string | null;
  created_at: string | null;
};

export async function deleteOspekScan(scanId: string): Promise<DeleteScanState> {
  const admin = await requireAdmin();

  const id = String(scanId || "").trim();
  if (!id) return { ok: false, error: "Foto yang mau dihapus tidak jelas." };

  const { data: before, error: readError } = await supabaseAdmin
    .from("ospek_scans")
    .select("id, scanner_id, scanned_id, photo_url, created_at")
    .eq("id", id)
    .maybeSingle();

  if (readError) {
    console.error("[ospek] gagal membaca scan:", readError.message);
    return { ok: false, error: `Gagal membaca barisnya: ${readError.message}` };
  }
  if (!before) return { ok: false, error: "Fotonya sudah tidak ada." };

  const row = before as ScanRow;
  const destroyed = await destroyByUrl(row.photo_url);

  const { error } = await supabaseAdmin.from("ospek_scans").delete().eq("id", id);
  if (error) {
    console.error("[ospek] gagal menghapus scan:", error.message);
    return { ok: false, error: `Gagal menghapus: ${error.message}` };
  }

  await writeAudit({
    admin,
    action: "delete",
    resource: "ospek_scans",
    recordId: id,
    // Hasil Cloudinary ikut dicatat: tanpa itu tidak ada cara tahu foto mana yang
    // barisnya sudah hilang tapi gambarnya masih hidup.
    before: { ...row, cloudinary: destroyed },
  });

  revalidatePath("/foto-ospek");

  return {
    ok: true,
    note:
      destroyed.status === "destroyed"
        ? undefined
        : `Baris terhapus, tapi gambarnya masih ada di Cloudinary — ${destroyed.reason}.`,
  };
}
