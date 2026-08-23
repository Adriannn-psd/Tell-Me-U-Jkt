import "server-only";

import { supabaseAdmin } from "./supabase-admin";

/**
 * Menghitung baris tanpa menariknya.
 *
 * `count: "exact", head: true` membuat Postgres yang menghitung dan tidak
 * mengirim satu baris pun — sebelas angka di dashboard jadi sebelas COUNT, bukan
 * sebelas SELECT. Kegagalan dikembalikan sebagai `null`, bukan `0`: kartu yang
 * gagal dihitung harus bisa berkata "—", karena "0" adalah jawaban yang berbeda
 * dan sama-sama masuk akal.
 */
export type CountQuery = ReturnType<typeof newCountQuery>;

export function newCountQuery(table: string) {
  return supabaseAdmin.from(table).select("*", { count: "exact", head: true });
}

export async function countRows(
  table: string,
  filter?: (q: CountQuery) => CountQuery
): Promise<number | null> {
  let query = newCountQuery(table);
  if (filter) query = filter(query);

  const { count, error } = await query;
  if (error) {
    console.error(`[counts] gagal menghitung ${table}:`, error.message);
    return null;
  }
  return count ?? 0;
}
