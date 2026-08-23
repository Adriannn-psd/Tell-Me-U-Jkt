import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Klien ANON KEY — HANYA untuk autentikasi (login, logout, membaca sesi).
 *
 * Sesi disimpan di cookie `sb-*-auth-token`. Semua baca/tulis DATA memakai
 * supabaseAdmin (service role) di lib/supabase-admin.ts, bukan klien ini.
 *
 * setAll() bisa dipanggil dari Server Component saat token di-refresh, dan di
 * sana cookie tidak boleh ditulis — Next melempar error. Itu aman diabaikan:
 * refresh berikutnya terjadi di Server Action / proxy yang memang boleh menulis.
 */
export async function createAuthClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "dummy",
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Dipanggil dari Server Component — tidak bisa menulis cookie di sini.
          }
        },
      },
    }
  );
}
