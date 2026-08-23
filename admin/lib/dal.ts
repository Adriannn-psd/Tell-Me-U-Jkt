import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createAuthClient } from "./supabase-auth";
import { supabaseAdmin } from "./supabase-admin";

export type AdminRole = "moderator" | "admin" | "superadmin";

export type Admin = {
  id: string;
  email: string;
  name: string | null;
  role: AdminRole;
  is_active: boolean;
};

/** Urutan hak, dari paling kecil. Dipakai hasRole(). */
const ROLE_RANK: Record<AdminRole, number> = {
  moderator: 1,
  admin: 2,
  superadmin: 3,
};

export function hasRole(role: AdminRole, minRole: AdminRole) {
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}

/**
 * Data Access Layer — satu-satunya gerbang otorisasi aplikasi ini.
 *
 * RLS TIDAK menjaga apa pun di sini: semua query data memakai service role yang
 * memang melewatinya. proxy.ts juga tidak menjaga apa pun — ia cuma melihat ada
 * tidaknya cookie supaya halaman tidak berkedip. Jadi yang benar-benar menahan
 * adalah fungsi ini, dan ia harus dipanggil di setiap page DAN setiap Server
 * Action (Server Action bisa di-POST langsung tanpa lewat UI).
 *
 * cache() membuat satu render hanya sekali round-trip: layout, page, dan
 * beberapa komponen sekaligus bisa memanggilnya.
 *
 * getUser() (bukan getSession()) dipakai dengan sengaja — getSession() hanya
 * men-decode cookie tanpa memverifikasinya ke server Supabase, jadi bisa dipalsu.
 */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  const supabase = await createAuthClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: row } = await supabaseAdmin
    .from("admin_users")
    .select("id, email, name, role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (!row || !row.is_active) return null;
  return row as Admin;
});

export async function requireAdmin(minRole: AdminRole = "moderator"): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/login");
  if (!hasRole(admin.role, minRole)) redirect("/?error=forbidden");
  return admin;
}
