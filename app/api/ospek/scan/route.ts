import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { supabase } from "@/lib/supabase";
import { google } from "googleapis";
import { v2 as cloudinary } from "cloudinary";
import {
  clearPhotoHidden,
  listRegisteredSheets,
  sheetIncludesFriend,
  upsertMutualanRow,
} from "@/lib/ospekSheets";

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Configure Google Auth
const getAuthClient = () => {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    "https://developers.google.com/oauthplayground"
  );
  oauth2Client.setCredentials({
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
  });
  return oauth2Client;
};

const getDriveService = () => google.drive({ version: "v3", auth: getAuthClient() });

/**
 * Folder induk semua foto ospek di Drive.
 *
 * `GOOGLE_DRIVE_ROOT_FOLDER_ID` dipakai bersama tiga fitur — "Tell Me U Jkt WEB" —
 * dan masing-masing punya folder sendiri di dalamnya ("Karya" di /api/posts,
 * "Dokumentasi" di /api/dokumentasi). Foto ospek dulu satu-satunya yang menaruh
 * folder prodi LANGSUNG di root, jadi nama prodi berserakan di sebelah folder fitur
 * lain sementara folder FOTBAR OSPEK yang sudah dibuat tangan tetap kosong.
 *
 * Namanya harus sama persis dengan folder yang sudah ada di Drive (huruf besar
 * semua): getOrCreateFolder mencari dengan pencocokan nama tepat, jadi selisih satu
 * huruf akan membuat folder kedua di sebelahnya, bukan memakai yang itu.
 */
const OSPEK_PHOTOS_FOLDER = "FOTBAR OSPEK";

/*
  Helper: Get or Create Google Drive Folder.

  Nama folder di sini datang dari data pengguna (prodi, kelas, nama lengkap) dan
  ditempelkan ke dalam string query Drive, jadi kutip satunya HARUS di-escape. Tanpa
  itu satu nama seperti "Ma'ruf" membuat query-nya tidak sah: pencariannya gagal,
  folder barunya dibuat lagi setiap kali, dan fotonya tersebar di folder kembar.
*/
async function getOrCreateFolder(drive: any, folderName: string, parentId: string) {
  const escaped = folderName.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const res = await drive.files.list({
    q: `mimeType='application/vnd.google-apps.folder' and name='${escaped}' and '${parentId}' in parents and trashed=false`,
    fields: "files(id, name)",
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  if (res.data.files && res.data.files.length > 0) {
    return res.data.files[0].id;
  }

  const folder = await drive.files.create({
    requestBody: {
      name: folderName,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
    },
    fields: "id",
    supportsAllDrives: true,
  });

  return folder.data.id;
}

// Helper: Append row to Google Sheets if exists
async function appendToSheet(scannerName: string, scannedName: string, scannedIg: string, photoUrl: string, kelas: string) {
  try {
    const { data: sheetData } = await supabase
      .from("ospek_sheets")
      .select("spreadsheet_id")
      .eq("kelas", kelas)
      .single();

    if (!sheetData) return; // No sheet for this kelas

    const sheets = google.sheets({ version: "v4", auth: getAuthClient() });
    
    // Get current row count to determine row number
    const existing = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetData.spreadsheet_id,
      range: "Data Mutualan!A:A",
    });
    const rowNum = (existing.data.values?.length || 1);

    const now = new Date();
    const timeStr = now.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });

    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetData.spreadsheet_id,
      range: "Data Mutualan!A2",
      valueInputOption: "RAW",
      requestBody: {
        values: [[rowNum, scannerName, scannedName, scannedIg ? `@${scannedIg}` : "", timeStr, photoUrl]],
      },
    });
  } catch (err) {
    console.error("Sheets append error (non-fatal):", err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.discordId) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const scannerId = session.user.discordId;
    const body = await req.json();
    /**
     * `replace` = foto ulang untuk mutualan yang SUDAH ada, dikirim tombol "Foto lagi
     * dengan orang ini". Harus diminta eksplisit: pesan "Kalian sudah pernah
     * mutualan!" adalah satu-satunya penjaga terhadap scan ganda yang tidak
     * disengaja, jadi jangan sampai setiap scan berikutnya diam-diam menimpa foto
     * yang sudah ada.
     */
    const { scannedId, photoBase64, replace } = body;

    if (!scannedId || !photoBase64) {
      return NextResponse.json({ success: false, error: "Data tidak lengkap" }, { status: 400 });
    }

    if (scannerId === scannedId) {
      return NextResponse.json({ success: false, error: "Tidak bisa scan QR sendiri!" }, { status: 400 });
    }

    // 1. Dapatkan detail kedua user dari database
    const { data: usersData, error: usersError } = await supabase
      .from("users")
      .select("discord_id, full_name, prodi, kelas, instagram")
      .in("discord_id", [scannerId, scannedId]);

    if (usersError || !usersData || usersData.length !== 2) {
      return NextResponse.json({ success: false, error: "Pengguna tidak valid" }, { status: 400 });
    }

    const scanner = usersData.find(u => u.discord_id === scannerId);
    const scanned = usersData.find(u => u.discord_id === scannedId);

    if (!scanner || !scanned) {
      return NextResponse.json({ success: false, error: "Pengguna tidak ditemukan" }, { status: 400 });
    }

    // Convert base64 to buffer
    const base64Data = photoBase64.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");
    
    // Create clean filenames
    const cleanScannerName = (scanner.full_name || "Scanner").replace(/[^a-zA-Z0-9]/g, "_");
    const cleanScannedName = (scanned.full_name || "Scanned").replace(/[^a-zA-Z0-9]/g, "_");
    const fileName = `${cleanScannerName}_dan_${cleanScannedName}.jpg`;

    let photoUrl = "";

    // 2. Upload Preview ke Cloudinary
    if (process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      photoUrl = await new Promise((resolve, reject) => {
        cloudinary.uploader.upload_stream(
          {
            folder: "ospek_mutualan",
            public_id: `${scannerId}_${scannedId}_${Date.now()}`,
            format: "jpg",
            transformation: [{ width: 800, crop: "limit", quality: "auto", fetch_format: "auto" }]
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result?.secure_url || "");
          }
        ).end(buffer);
      });
    } else {
      // Fallback ke Supabase
      const fallbackName = `${scannerId}_${scannedId}_${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from("ospek_photos")
        .upload(fallbackName, buffer, { contentType: "image/jpeg" });
        
      if (!uploadError) {
        const { data: publicUrlData } = supabase.storage.from("ospek_photos").getPublicUrl(fallbackName);
        photoUrl = publicUrlData.publicUrl;
      }
    }

    // 3. Upload Original ke Google Drive
    //
    // Sarangnya, dari akar Drive yang dibagi bertiga:
    //
    //   Tell Me U Jkt WEB / FOTBAR OSPEK
    //     └ <prodi pemindai> / <kelas pemindai> / <nama pemindai>
    //         └ <prodi yang dipindai> / <kelas yang dipindai> / foto.jpg
    //
    // Jadi tiap orang punya satu folder atas namanya sendiri, dan di dalamnya
    // fotonya sudah terpilah per prodi & kelas teman yang diajak foto.
    /*
      ID berkas Drive-nya disimpan keluar dari blok ini karena dipakai lagi di
      langkah 6: spreadsheet ekspor memakai `=IMAGE("https://drive.google.com/uc…")`
      untuk fotonya, sama seperti yang ditulis /api/ospek/sheets. Kalau upload
      Drive-nya gagal, URL Cloudinary yang dipakai — gambarnya tetap muncul.
    */
    let driveFileId: string | null = null;
    if (process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID && process.env.GOOGLE_REFRESH_TOKEN) {
      try {
        const drive = getDriveService();
        const rootFolderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID;

        /*
          Satu berkas, satu folder tujuan.

          Dulu berkasnya dicoba didaftarkan ke DUA induk sekaligus (folder nama
          pemindai dan folder nama yang dipindai). Google Drive tidak lagi menerima
          itu sejak 2020 — satu berkas hanya boleh punya satu induk — jadi induk
          keduanya tidak pernah benar-benar berlaku. Sekarang tujuannya satu dan
          tegas, dan sudut pandang yang dipindai tetap terjangkau lewat galeri web
          maupun spreadsheet ekspornya sendiri.
        */
        const chain = [
          OSPEK_PHOTOS_FOLDER,
          scanner.prodi || "Unknown_Prodi",
          scanner.kelas || "Unknown_Kelas",
          scanner.full_name || "Unknown",
          scanned.prodi || "Unknown_Prodi",
          scanned.kelas || "Unknown_Kelas",
        ];

        let targetFolderId = rootFolderId;
        for (const name of chain) {
          targetFolderId = await getOrCreateFolder(drive, name, targetFolderId);
        }

        // Upload foto ke folder target
        const stream = require('stream');
        const bufferStream = new stream.PassThrough();
        bufferStream.end(buffer);

        const driveRes = await drive.files.create({
          requestBody: {
            name: fileName,
            parents: [targetFolderId],
          },
          media: {
            mimeType: "image/jpeg",
            body: bufferStream,
          },
          fields: "id",
          supportsAllDrives: true,
        });

        if (driveRes.data.id) {
          driveFileId = driveRes.data.id;
          try {
            await drive.permissions.create({
              fileId: driveRes.data.id,
              requestBody: { role: "reader", type: "anyone" },
              supportsAllDrives: true,
            });
          } catch (permErr) {
            console.error("Failed to set public permission on photo:", permErr);
          }
        }
      } catch (driveErr) {
        console.error("Google Drive Upload Error:", driveErr);
      }
    }

    // 4. Save to database
    //
    // ID barisnya dibawa keluar karena langkah 6 memakainya sebagai pengenal baris di
    // spreadsheet (kolom ID SCAN yang tersembunyi) — itu yang membuat foto ulang
    // memperbarui baris yang sama, bukan menambah baris kedua untuk orang yang sama.
    let scanId: string | null = null;

    if (replace) {
      const { data: existing } = await supabase
        .from("ospek_scans")
        .select("id")
        .or(
          `and(scanner_id.eq.${scannerId},scanned_id.eq.${scannedId}),` +
            `and(scanner_id.eq.${scannedId},scanned_id.eq.${scannerId})`
        )
        .maybeSingle();

      if (existing) {
        const { error: updateError } = await supabase
          .from("ospek_scans")
          .update({ photo_url: photoUrl })
          .eq("id", existing.id);

        if (updateError) {
          console.error("DB update error:", updateError);
          return NextResponse.json({ success: false, error: "Gagal memperbarui foto" }, { status: 500 });
        }
        scanId = String(existing.id);
      }
      // Tidak ketemu = mutualannya belum ada. Jatuh ke insert di bawah, bukan 404:
      // hasil akhir yang diminta pengguna ("ada foto saya dengan orang ini") sama.
    }

    if (!scanId) {
      const { data: inserted, error: dbError } = await supabase
        .from("ospek_scans")
        .insert({
          scanner_id: scannerId,
          scanned_id: scannedId,
          photo_url: photoUrl
        })
        .select("id")
        .single();

      if (dbError) {
        console.error("DB insert error:", dbError);
        if (dbError.code === "23505") {
          return NextResponse.json({ success: false, error: "Kalian sudah pernah mutualan!" }, { status: 400 });
        }
        return NextResponse.json({ success: false, error: "Gagal menyimpan data scan" }, { status: 500 });
      }
      scanId = inserted ? String(inserted.id) : null;
    }

    // 5. Auto-append ke Google Sheets (untuk kedua kelas yang terlibat)
    if (process.env.GOOGLE_REFRESH_TOKEN) {
      const scannerKelas = scanner.kelas;
      const scannedKelas = scanned.kelas;

      if (scannerKelas) {
        await appendToSheet(scanner.full_name, scanned.full_name, scanned.instagram || "", photoUrl, scannerKelas);
      }
      if (scannedKelas && scannedKelas !== scannerKelas) {
        await appendToSheet(scanner.full_name, scanned.full_name, scanned.instagram || "", photoUrl, scannedKelas);
      }
    }

    /*
      6. Auto-append ke spreadsheet ekspor PRIBADI kedua pihak.

      Langkah 5 di atas hanya menyentuh sheet kelas di tabel `ospek_sheets`, dan
      tidak ada satu pun kode di repo ini yang menulis tabel itu — jadi sampai
      sekarang tidak ada foto baru yang pernah benar-benar masuk spreadsheet mana
      pun secara otomatis. Yang dipakai orang adalah spreadsheet hasil tombol
      "Export ke Sheets", dan itulah yang dicatat di `ospek_user_sheets`.

      Tiap pemilik melihat TEMANNYA di kolom nama, jadi barisnya dihitung dari
      sudut pandang pemilik sheet-nya: untuk sheet si pemindai yang ditulis adalah
      yang dipindai, dan sebaliknya. Semua kegagalan di sini non-fatal — scan-nya
      sudah tersimpan di langkah 4, dan spreadsheet cuma cerminannya.

      Upsert, bukan append: barisnya dikenali dari ID scan di kolom E yang
      tersembunyi. Jadi foto ulang menimpa baris yang sama, dan percobaan kedua
      setelah gagal separuh jalan tidak meninggalkan baris kembar.
    */
    if (process.env.GOOGLE_REFRESH_TOKEN && scanId) {
      const rowPhotoUrl = driveFileId
        ? `https://drive.google.com/uc?export=view&id=${driveFileId}`
        : photoUrl;

      /*
        Foto pengganti membuat penghapusan lama tidak berlaku lagi, dan itu berlaku
        untuk KEDUA pihak: barisnya ditulis ulang di spreadsheet keduanya, jadi
        penanda "dihapus dari spreadsheet" milik siapa pun sudah tidak cocok dengan
        keadaan sheet-nya.
      */
      if (replace) await clearPhotoHidden(scanId);

      const sheetsByOwner = await listRegisteredSheets([scannerId, scannedId]);
      for (const [ownerId, ownedSheets] of sheetsByOwner) {
        const friend = ownerId === scannerId ? scanned : scanner;
        for (const sheet of ownedSheets) {
          if (!sheetIncludesFriend(sheet, friend)) continue;
          await upsertMutualanRow({
            spreadsheetId: sheet.spreadsheetId,
            scanId,
            friendName: friend.full_name || friend.discord_id,
            friendIg: friend.instagram,
            photoUrl: rowPhotoUrl,
          });
        }
      }
    }

    return NextResponse.json({ success: true, photoUrl });

  } catch (error) {
    console.error("Scan API Error:", error);
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}
