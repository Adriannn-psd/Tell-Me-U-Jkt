import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { supabase } from "@/lib/supabase";

/**
 * Terjemahkan isi QR (Discord ID) menjadi orang yang bisa dikenali.
 *
 * Ada karena layar "Preview Hasil" dulu menampilkan Discord ID mentah — 18 digit
 * yang tidak memberi tahu siapa pun apakah QR yang tadi dipindai benar orangnya.
 * Yang dikembalikan sengaja cuma sebanyak yang dibutuhkan layar itu (nama, IG,
 * prodi, kelas, avatar): semuanya sudah tampil publik di halaman profil, jadi
 * endpoint ini tidak membuka apa pun yang baru — tapi tetap butuh sesi, supaya
 * ia tidak jadi alat menyapu tabel `users` lewat Discord ID acak.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ discordId: string }> }) {
  try {
    const session = await auth();
    if (!session?.user?.discordId) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { discordId } = await params;

    // QR yang sah selalu berisi Discord ID (deretan angka). Menolak yang lain di
    // sini membuat pesan "QR tidak dikenali" muncul tanpa perlu menyentuh DB.
    if (!/^\d{5,25}$/.test(discordId)) {
      return NextResponse.json({ success: false, error: "QR tidak dikenali" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("users")
      .select("discord_id, username, full_name, display_name, avatar_url, prodi, kelas, instagram")
      .eq("discord_id", discordId)
      .maybeSingle();

    if (error) {
      console.error("Ospek user lookup error:", error);
      return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json(
        { success: false, error: "Pemilik QR ini belum terdaftar" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      user: {
        discordId: data.discord_id,
        // `full_name` diisi dari OCR SKL, jadi itu nama yang paling bisa
        // dipercaya. Dua sisanya cadangan untuk akun yang belum verifikasi.
        fullName: data.full_name || data.display_name || data.username || "",
        username: data.username || "",
        instagram: data.instagram || "",
        prodi: data.prodi || "",
        kelas: data.kelas || "",
        avatarUrl: data.avatar_url || "",
      },
    });
  } catch (error) {
    console.error("Ospek user lookup error:", error);
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}
