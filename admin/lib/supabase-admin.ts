import "server-only";

import { createClient } from "@supabase/supabase-js";

/**
 * Klien SERVICE ROLE — melewati RLS sepenuhnya.
 *
 * Ini yang dipakai untuk SEMUA baca/tulis data (sama seperti lib/supabase.ts di
 * web utama). Karena RLS dilewati, otorisasi TIDAK datang dari Postgres: yang
 * menahan adalah requireAdmin() di lib/dal.ts, dipanggil di setiap page dan
 * setiap Server Action. `import "server-only"` memastikan kunci ini tidak pernah
 * ikut ke bundle browser.
 *
 * Untuk login/sesi, pakai lib/supabase-auth.ts (anon key) — jangan yang ini.
 *
 * Placeholder-nya menjaga `next build` tetap jalan tanpa env (image Docker
 * dibangun tanpa .env; nilai sebenarnya masuk saat runtime lewat env_file).
 */
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn(
    "[admin/supabase] NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY tidak ada — " +
      "memakai placeholder. Normal saat build, TIDAK normal saat runtime."
  );
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "dummy";

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
