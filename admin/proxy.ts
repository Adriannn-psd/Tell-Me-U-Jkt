import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Redirect optimistis saja — BUKAN gerbang otorisasi.
 *
 * Dokumentasi Next 16 menyatakan proxy tidak dimaksudkan sebagai solusi sesi
 * atau otorisasi, dan Server Function di-POST ke route tempat ia dipakai (jadi
 * perubahan matcher bisa menghapus cakupan proxy tanpa terasa). Yang menahan
 * adalah requireAdmin() di lib/dal.ts — lihat komentar di sana.
 *
 * Di sini cuma dicek ADA TIDAKNYA cookie sesi Supabase. Isinya tidak
 * diverifikasi: cookie palsu akan lolos proxy lalu tetap ditolak DAL.
 * Gunanya semata agar pengunjung tanpa sesi langsung ke /login tanpa berkedip.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const hasSessionCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

  if (!hasSessionCookie && pathname !== "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (hasSessionCookie && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|jpeg|webp|ico)$).*)"],
};
