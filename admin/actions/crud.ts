"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { getResource } from "@/lib/resources";
import type { Field, ResourceConfig } from "@/lib/resources/types";

export type CrudState = { error?: string };

/**
 * Ubah nilai FormData (selalu string) jadi tipe kolomnya.
 *
 * Checkbox tidak mengirim apa pun saat tidak dicentang — itulah kenapa boolean
 * dibaca sebagai "ada/tidak ada", bukan dibandingkan dengan "false".
 */
function coerce(field: Field, formData: FormData): { value: unknown } | { error: string } {
  const raw = formData.get(field.name);

  switch (field.type) {
    case "boolean":
      return { value: raw !== null && raw !== "" && raw !== "false" };

    case "number": {
      const text = String(raw ?? "").trim();
      if (!text) return { value: null };
      const num = Number(text);
      if (Number.isNaN(num)) return { error: `${field.label} harus berupa angka.` };
      return { value: num };
    }

    case "tags": {
      const text = String(raw ?? "");
      // Satu per baris. Urutan dipertahankan — di radar_kampus_posts urutan
      // media_urls itu urutan carousel-nya.
      const items = text
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      return { value: items };
    }

    case "json": {
      const text = String(raw ?? "").trim();
      if (!text) return { value: null };
      try {
        return { value: JSON.parse(text) };
      } catch {
        return { error: `${field.label} bukan JSON yang valid.` };
      }
    }

    default: {
      const text = String(raw ?? "").trim();
      return { value: text === "" ? null : text };
    }
  }
}

function buildPayload(
  config: ResourceConfig,
  formData: FormData,
  mode: "create" | "update"
): { payload: Record<string, unknown> } | { error: string } {
  const payload: Record<string, unknown> = {};

  for (const field of config.fields) {
    if (field.type === "readonly") continue;
    if (mode === "update" && field.lockOnEdit) continue;

    const coerced = coerce(field, formData);
    if ("error" in coerced) return { error: coerced.error };

    if (field.required && (coerced.value === null || coerced.value === "")) {
      return { error: `${field.label} wajib diisi.` };
    }

    payload[field.name] = coerced.value;
  }

  return { payload };
}

/**
 * Ambil config dari registry berdasarkan key dari FormData.
 *
 * Nama tabel TIDAK pernah datang dari request. Kalau ia datang dari sana, satu
 * POST langsung ke endpoint action ini bisa menulis ke tabel mana pun —
 * termasuk `admin_users`, yang berarti siapa pun bisa mengangkat dirinya admin.
 */
function resolveConfig(formData: FormData): ResourceConfig | null {
  const key = String(formData.get("resourceKey") || "");
  return getResource(key);
}

export async function createRow(_prev: CrudState, formData: FormData): Promise<CrudState> {
  const config = resolveConfig(formData);
  if (!config) return { error: "Resource tidak dikenal." };

  // Setiap action memanggil requireAdmin() sendiri: Server Action adalah POST ke
  // route-nya sendiri dan tidak melewati layout yang terproteksi.
  const admin = await requireAdmin(config.minRole);
  if (!config.can.create) return { error: "Resource ini tidak bisa dibuat dari panel." };

  const built = buildPayload(config, formData, "create");
  if ("error" in built) return { error: built.error };

  const { data, error } = await supabaseAdmin
    .from(config.table)
    .insert(built.payload)
    .select()
    .single();

  if (error) {
    console.error(`[crud] insert ${config.table} gagal:`, error.message);
    return { error: `Gagal menyimpan: ${error.message}` };
  }

  await writeAudit({
    admin,
    action: "create",
    resource: config.key,
    recordId: data?.[config.primaryKey],
    after: data,
  });

  revalidatePath(`/${config.key}`);
  redirect(`/${config.key}`);
}

export async function updateRow(_prev: CrudState, formData: FormData): Promise<CrudState> {
  const config = resolveConfig(formData);
  if (!config) return { error: "Resource tidak dikenal." };

  const admin = await requireAdmin(config.minRole);
  if (!config.can.update) return { error: "Resource ini tidak bisa disunting dari panel." };

  const id = String(formData.get("recordId") || "");
  if (!id) return { error: "Baris yang mau disunting tidak jelas." };

  const built = buildPayload(config, formData, "update");
  if ("error" in built) return { error: built.error };

  // Diambil sebelum update supaya audit log punya `before` yang sebenarnya.
  const { data: before } = await supabaseAdmin
    .from(config.table)
    .select("*")
    .eq(config.primaryKey, id)
    .maybeSingle();

  const { data: after, error } = await supabaseAdmin
    .from(config.table)
    .update(built.payload)
    .eq(config.primaryKey, id)
    .select()
    .maybeSingle();

  if (error) {
    console.error(`[crud] update ${config.table} gagal:`, error.message);
    return { error: `Gagal menyimpan: ${error.message}` };
  }

  await writeAudit({
    admin,
    action: "update",
    resource: config.key,
    recordId: id,
    before,
    after,
  });

  revalidatePath(`/${config.key}`);
  redirect(`/${config.key}`);
}

export async function deleteRow(_prev: CrudState, formData: FormData): Promise<CrudState> {
  const config = resolveConfig(formData);
  if (!config) return { error: "Resource tidak dikenal." };

  const admin = await requireAdmin(config.minRole);
  if (!config.can.delete) return { error: "Resource ini tidak bisa dihapus dari panel." };

  const id = String(formData.get("recordId") || "");
  if (!id) return { error: "Baris yang mau dihapus tidak jelas." };

  const { data: before } = await supabaseAdmin
    .from(config.table)
    .select("*")
    .eq(config.primaryKey, id)
    .maybeSingle();

  if (!before) return { error: "Barisnya sudah tidak ada." };

  const { error } = await supabaseAdmin.from(config.table).delete().eq(config.primaryKey, id);

  if (error) {
    console.error(`[crud] delete ${config.table} gagal:`, error.message);
    return { error: `Gagal menghapus: ${error.message}` };
  }

  await writeAudit({
    admin,
    action: "delete",
    resource: config.key,
    recordId: id,
    before,
  });

  revalidatePath(`/${config.key}`);

  // Dipanggil dari halaman detail: barisnya sudah tidak ada, jadi tinggal di URL
  // itu berarti 404. Dari halaman list, flag ini tidak dikirim dan kita cukup
  // membiarkan revalidate menyegarkan tabelnya.
  if (formData.get("backToList")) redirect(`/${config.key}`);

  return {};
}
