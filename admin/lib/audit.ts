import "server-only";

import { supabaseAdmin } from "./supabase-admin";
import type { Admin } from "./dal";

/**
 * Catat satu tindakan admin.
 *
 * Semua tulisan panel ini memakai service role, jadi di sisi Postgres tidak ada
 * identitas siapa pun — tabel ini satu-satunya cara menelusuri kalau ada data
 * hilang. Kegagalan mencatat TIDAK boleh membatalkan operasinya (datanya sudah
 * berubah; melempar error di sini cuma membuat UI bohong), tapi harus terlihat
 * di log server.
 */
export async function writeAudit(params: {
  admin: Admin;
  action: string;
  resource: string;
  recordId?: string | null;
  before?: unknown;
  after?: unknown;
}) {
  const { error } = await supabaseAdmin.from("admin_audit_log").insert({
    admin_id: params.admin.id,
    admin_email: params.admin.email,
    action: params.action,
    resource: params.resource,
    record_id: params.recordId ? String(params.recordId) : null,
    before: params.before ?? null,
    after: params.after ?? null,
  });

  if (error) {
    console.error("[audit] gagal mencatat:", params.action, params.resource, error.message);
  }
}
