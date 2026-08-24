import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { supabase } from "@/lib/supabase";
import {
  clearPhotoHidden,
  listRegisteredSheets,
  sheetIncludesFriend,
  upsertMutualanRow,
} from "@/lib/ospekSheets";

/**
 * "Pulihkan" — kebalikan dari baris yang dihapus di spreadsheet.
 *
 * Fotonya tidak pernah ke mana-mana: yang dihapus hanya barisnya di spreadsheet, dan
 * `ospek_photo_hidden` yang menahannya supaya tidak tampil (lihat
 * sql/ospek_photo_hidden.sql). Jadi memulihkan berarti dua hal: menulis barisnya
 * kembali ke tiap spreadsheet saya yang seharusnya memuatnya, lalu mencabut penanda
 * itu.
 *
 * Barisnya ditulis ulang lebih dulu, penandanya dicabut belakangan. Kalau urutannya
 * dibalik dan penulisan barisnya gagal, fotonya tampil di web tanpa baris di
 * spreadsheet — dan sinkron berikutnya akan menyembunyikannya lagi, jadi tombol
 * Pulihkan terlihat seperti tidak berfungsi.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session?.user?.discordId) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const myId = session.user.discordId;
    const { id } = await params;

    const { data: scan, error } = await supabase
      .from("ospek_scans")
      .select("id, scanner_id, scanned_id, photo_url")
      .eq("id", id)
      .single();

    if (error || !scan) {
      return NextResponse.json({ success: false, error: "Scan tidak ditemukan" }, { status: 404 });
    }
    if (scan.scanner_id !== myId && scan.scanned_id !== myId) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const friendId = scan.scanner_id === myId ? scan.scanned_id : scan.scanner_id;
    const { data: friend } = await supabase
      .from("users")
      .select("discord_id, full_name, instagram, kelas, prodi")
      .eq("discord_id", friendId)
      .single();

    if (!friend) {
      return NextResponse.json({ success: false, error: "Teman tidak ditemukan" }, { status: 404 });
    }

    /*
      URL-nya diambil dari `photo_url` (Cloudinary), bukan dari Drive: ID berkas
      Drive-nya tidak pernah disimpan di database — /api/ospek/sheets mencarinya
      dari nama berkas saat ekspor. Rumus IMAGE-nya jalan dengan keduanya, jadi
      baris hasil pemulihan bisa memakai URL Cloudinary sementara baris tetangganya
      memakai Drive.
    */
    if (process.env.GOOGLE_REFRESH_TOKEN) {
      const mySheets = (await listRegisteredSheets([myId])).get(myId) ?? [];
      for (const sheet of mySheets) {
        if (!sheetIncludesFriend(sheet, friend)) continue;
        await upsertMutualanRow({
          spreadsheetId: sheet.spreadsheetId,
          scanId: String(scan.id),
          friendName: friend.full_name || friend.discord_id,
          friendIg: friend.instagram,
          photoUrl: scan.photo_url || "",
        });
      }
    }

    await clearPhotoHidden(String(scan.id), myId);

    return NextResponse.json({ success: true, photoUrl: scan.photo_url || "" });
  } catch (error) {
    console.error("Restore photo error:", error);
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}
