"use server";

import { redirect } from "next/navigation";
import { createAuthClient } from "@/lib/supabase-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export type LoginState = { error?: string };

/**
 * Login admin. Dua tahap, dan tahap kedua yang penting:
 *
 *   1. Supabase Auth memeriksa email + password.
 *   2. Allowlist `admin_users` memeriksa apakah akun itu memang admin.
 *
 * Punya akun Supabase Auth di project ini TIDAK membuat seseorang admin. Kalau
 * tahap 2 gagal, sesinya langsung dibuang lagi — kalau dibiarkan menggantung,
 * cookie sesi tetap ada di browser dan proxy akan mengira orang itu sudah login,
 * jadi ia akan terjebak di loop redirect antara / dan /login.
 */
export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (!email || !password) {
    return { error: "Email dan password wajib diisi." };
  }

  const supabase = await createAuthClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    return { error: "Email atau password salah." };
  }

  const { data: row } = await supabaseAdmin
    .from("admin_users")
    .select("id, is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!row || !row.is_active) {
    await supabase.auth.signOut();
    return { error: "Akun ini bukan admin." };
  }

  redirect("/");
}

export async function signOut() {
  const supabase = await createAuthClient();
  await supabase.auth.signOut();
  redirect("/login");
}
