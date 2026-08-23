/**
 * Format angka & tanggal, satu tempat.
 *
 * Waktu selalu dipaksa ke Asia/Jakarta: servernya UTC (container / Vercel), jadi
 * `toLocaleString()` tanpa `timeZone` menulis jam yang bukan jam siapa pun di
 * sini — dan di panel admin, jam yang salah pada baris audit lebih berbahaya
 * daripada tidak ada jam.
 */

export const nf = (n: number) => n.toLocaleString("id-ID");

const WIB = "Asia/Jakarta";

export function fmtDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return `${d.toLocaleString("id-ID", {
    timeZone: WIB,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
}

export function fmtDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("id-ID", {
    timeZone: WIB,
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** "62% dari 55 pengguna" — angka mentah tanpa penyebutnya tidak bisa dinilai. */
export function share(part: number | null, total: number | null, unit = "pengguna") {
  if (part === null || total === null || total === 0) return undefined;
  return `${Math.round((part / total) * 100)}% dari ${nf(total)} ${unit}`;
}

/** Sisa dari total, mis. "21 belum" — biasanya itu yang jadi pekerjaan. */
export function rest(part: number | null, total: number | null, suffix: string) {
  if (part === null || total === null) return undefined;
  const left = total - part;
  return left <= 0 ? undefined : `${nf(left)} ${suffix}`;
}

export function joinNotes(...parts: (string | undefined)[]) {
  const kept = parts.filter(Boolean);
  return kept.length > 0 ? kept.join(" · ") : undefined;
}
