import "server-only";

import { supabaseAdmin } from "./supabase-admin";
import type { ResourceConfig } from "./resources/types";

export type OwnerInfo = { label: string; username: string | null; userId: string | null };

/**
 * Ubah kolom pemilik jadi nama yang bisa dibaca.
 *
 * Alasan `ownerKey` ada: kolom `user_id` di repo ini bisa berisi Discord ID
 * (tasks, post_likes, post_comments, ospek_scans) atau UUID `users.id` (posts,
 * dokumentasi_*, notifications). Query ke kolom yang salah tidak melempar error
 * — ia cuma mengembalikan nol baris, jadi kesalahannya muncul sebagai "—" di
 * layar dan mudah terlewat. Karena itu kunci mana yang dipakai harus dinyatakan
 * di config, bukan ditebak dari nama kolom.
 *
 * Satu query untuk seluruh halaman (25 baris), bukan satu query per baris.
 */
export async function resolveOwners(
  config: ResourceConfig,
  rows: Record<string, unknown>[]
): Promise<Map<string, OwnerInfo>> {
  const result = new Map<string, OwnerInfo>();
  if (!config.ownerColumn || !config.ownerKey) return result;

  const values = Array.from(
    new Set(
      rows
        .map((r) => r[config.ownerColumn as string])
        .filter((v): v is string => typeof v === "string" && v.length > 0)
    )
  );
  if (values.length === 0) return result;

  const column = config.ownerKey === "discord" ? "discord_id" : "id";
  const { data, error } = await supabaseAdmin
    .from("users")
    .select("id, discord_id, username, full_name")
    .in(column, values);

  if (error) {
    console.error("[owners] gagal resolve pemilik:", error.message);
    return result;
  }

  for (const user of data ?? []) {
    const key = config.ownerKey === "discord" ? user.discord_id : user.id;
    if (!key) continue;
    result.set(String(key), {
      label: user.full_name || user.username || String(key),
      username: user.username ?? null,
      userId: user.id ?? null,
    });
  }

  return result;
}
