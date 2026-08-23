/**
 * Bangun query string dari nilai yang mungkin kosong.
 *
 * Kunci yang `undefined` atau string kosong dibuang, jadi URL-nya tetap pendek
 * dan bisa dibandingkan: `/events?sort=title` bukan `/events?q=&sort=title&page=1`.
 */
export function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    const text = String(value);
    if (text === "") continue;
    search.set(key, text);
  }

  const text = search.toString();
  return text ? `?${text}` : "";
}

/**
 * Bersihkan input pencarian sebelum masuk ke filter PostgREST.
 *
 * Nilainya diinterpolasi ke dalam string `.or("kolom.ilike.%x%,…")`, jadi koma
 * dan tanda kurung di input bisa menyuntikkan kondisi tambahan. Pola ini sama
 * dengan yang dipakai web utama di `app/api/search/route.ts:25-28`.
 */
export function sanitizeSearch(raw: string): string {
  return raw.replace(/[%,()"\\]/g, "").trim().slice(0, 50);
}
