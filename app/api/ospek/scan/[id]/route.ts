import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { supabase } from "@/lib/supabase";
import { v2 as cloudinary } from "cloudinary";
import {
  clearPhotoHidden,
  deleteMutualanRow,
  listRegisteredSheets,
  sheetIncludesFriend,
} from "@/lib/ospekSheets";

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session?.user?.discordId) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    // 1. Get the scan record first
    const { data: scan, error: fetchError } = await supabase
      .from("ospek_scans")
      .select("id, scanner_id, scanned_id, photo_url")
      .eq("id", id)
      .single();

    if (fetchError || !scan) {
      return NextResponse.json({ success: false, error: "Scan tidak ditemukan" }, { status: 404 });
    }

    // 2. Only the two people in the mutualan may delete it.
    //
    // Harus di sini, SEBELUM Cloudinary: kalau penjagaan ini ada di bawah,
    // fotonya sudah hancur permanen sebelum permintaannya ditolak.
    // scanner_id/scanned_id dan session.user.discordId ketiganya Discord ID,
    // jadi dibandingkan langsung tanpa perlu resolve ke users.id.
    const me = session.user.discordId;
    if (scan.scanner_id !== me && scan.scanned_id !== me) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    // 3. Delete from Cloudinary if URL exists
    if (scan.photo_url && scan.photo_url.includes("cloudinary.com")) {
      try {
        // Extract public_id from URL
        const parts = scan.photo_url.split("/upload/");
        if (parts[1]) {
          // Remove version and extension: v1234567/folder/file.jpg -> folder/file
          const pathAfterUpload = parts[1].replace(/^v\d+\//, "");
          const publicId = pathAfterUpload.replace(/\.\w+$/, "");
          await cloudinary.uploader.destroy(publicId);
        }
      } catch (cloudErr) {
        console.error("Cloudinary delete error (non-fatal):", cloudErr);
      }
    }

    // 4. Delete from database
    const { error: deleteError } = await supabase
      .from("ospek_scans")
      .delete()
      .eq("id", id);

    if (deleteError) {
      console.error("DB delete error:", deleteError);
      return NextResponse.json({ success: false, error: "Gagal menghapus" }, { status: 500 });
    }

    /*
      5. Bersihkan jejaknya di luar tabel scan.

      Sengaja SETELAH penghapusan database, dan keduanya non-fatal. Kalau urutannya
      dibalik lalu penghapusan database gagal, barisnya sudah lenyap dari spreadsheet
      sementara fotonya masih ada di web — dan sinkron berikutnya akan melaporkannya
      sebagai "dihapus dari spreadsheet", padahal tidak ada yang menghapus apa pun.
      Dengan urutan ini, kegagalan paling buruk cuma meninggalkan baris yatim di
      spreadsheet; sinkron hanya menengok scan yang masih ada, jadi baris itu
      diabaikan.

      Barisnya dihapus dari spreadsheet KEDUA pihak, masing-masing dengan nama teman
      dari sudut pandangnya sendiri — di sheet si pemindai yang tertulis adalah yang
      dipindai, dan sebaliknya.
    */
    const friendIds = [scan.scanner_id, scan.scanned_id];
    const { data: people } = await supabase
      .from("users")
      .select("discord_id, full_name, kelas, prodi")
      .in("discord_id", friendIds);
    const peopleMap = new Map((people ?? []).map((u) => [u.discord_id, u]));

    if (process.env.GOOGLE_REFRESH_TOKEN) {
      const sheetsByOwner = await listRegisteredSheets(friendIds);
      for (const [ownerId, ownedSheets] of sheetsByOwner) {
        const friendId = ownerId === scan.scanner_id ? scan.scanned_id : scan.scanner_id;
        const friend = peopleMap.get(friendId);
        if (!friend) continue;
        for (const sheet of ownedSheets) {
          if (!sheetIncludesFriend(sheet, friend)) continue;
          await deleteMutualanRow({
            spreadsheetId: sheet.spreadsheetId,
            scanId: String(scan.id),
            friendName: friend.full_name || friendId,
          });
        }
      }
    }

    // Penandanya tidak punya foreign key ke ospek_scans (lihat
    // sql/ospek_photo_hidden.sql), jadi tidak ada cascade yang membersihkannya.
    // Tanpa baris ini, ID scan yang sama muncul lagi nanti akan langsung
    // tersembunyi tanpa sebab.
    await clearPhotoHidden(String(scan.id));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete scan error:", error);
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}
