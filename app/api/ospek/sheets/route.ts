import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { supabase } from "@/lib/supabase";
import { google } from "googleapis";
import {
  OSPEK_DRIVE_FOLDER,
  SHEET_HEADER,
  TAB,
  escapeDriveQueryValue,
  findRegisteredSheet,
  listHiddenScanIds,
  photoCell,
  rememberSheet,
  spreadsheetUrl,
  type SheetType,
} from "@/lib/ospekSheets";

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

// Helper: Get or Create Google Drive Folder
async function getOrCreateFolder(drive: any, name: string, parentId: string) {
  const res = await drive.files.list({
    q: `mimeType='application/vnd.google-apps.folder' and name='${escapeDriveQueryValue(name)}' and '${parentId}' in parents and trashed=false`,
    fields: "files(id, name)",
    spaces: "drive",
  });
  if (res.data.files && res.data.files.length > 0) {
    return res.data.files[0].id;
  }
  const folder = await drive.files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
    },
    fields: "id",
  });
  return folder.data.id;
}

// Helper: Find existing spreadsheet
async function getFileByName(drive: any, name: string, parentId: string) {
  const res = await drive.files.list({
    q: `mimeType='application/vnd.google-apps.spreadsheet' and name='${escapeDriveQueryValue(name)}' and '${parentId}' in parents and trashed=false`,
    fields: "files(id, name)",
    spaces: "drive",
  });
  if (res.data.files && res.data.files.length > 0) {
    return res.data.files[0].id;
  }
  return null;
}

/** Cari folder TANPA membuatnya — dipakai jalur baca (GET), yang tidak boleh
 *  meninggalkan folder kosong di Drive hanya karena halaman ospek dibuka. */
async function findFolder(drive: any, name: string, parentId: string) {
  const res = await drive.files.list({
    q: `mimeType='application/vnd.google-apps.folder' and name='${escapeDriveQueryValue(name)}' and '${parentId}' in parents and trashed=false`,
    fields: "files(id, name)",
    spaces: "drive",
  });
  return res.data.files?.[0]?.id ?? null;
}

/**
 * Nama berkas + folder tujuan untuk satu ekspor.
 *
 * Dipakai dua arah: POST membuat folder yang belum ada (`create: true`), GET hanya
 * menengok (`create: false`) dan menjawab `folderId: null` begitu satu tingkat
 * folder tidak ditemukan. Keduanya WAJIB memakai fungsi yang sama — kalau nama
 * berkasnya dihitung dua kali dengan aturan yang sedikit berbeda, GET akan
 * melaporkan "belum ada" untuk spreadsheet yang sebenarnya ada, dan POST membuat
 * yang kedua di sebelahnya.
 *
 * `legacyFolderId` adalah tempat spreadsheet ini DULU dibuat: rantai yang sama
 * persis, tapi langsung dari akar Drive, sebelum semuanya dipindah ke bawah
 * FOTBAR OSPEK. Ia hanya DITENGOK, tidak pernah dibuat — kalau tidak, memindahkan
 * sarangnya justru menghidupkan lagi folder-folder prodi di akar yang mau
 * dihilangkan. Yang memakainya: POST memindahkan spreadsheet lama ke tempat baru
 * (berkas yang sama, ID yang sama, jadi tautan yang sudah disebar tetap hidup),
 * dan GET tetap bisa menemukan spreadsheet yang belum pernah tersentuh ekspor
 * ulang. Tanpa keduanya, pemilik spreadsheet lama akan dibuatkan yang KEDUA di
 * lokasi baru dan barisnya berhenti bertambah di yang lama.
 */
async function resolveTarget(
  drive: any,
  opts: {
    type: SheetType;
    value: string;
    myName: string;
    scannedProdi: string;
    scannedKelas: string;
    rootFolderId: string;
    create: boolean;
  }
): Promise<{ sheetName: string; folderId: string | null; legacyFolderId: string | null }> {
  const walk = async (
    names: string[],
    parentId: string | null,
    create: boolean
  ): Promise<string | null> => {
    let id = parentId;
    for (const name of names) {
      if (!id) return null;
      id = create
        ? await getOrCreateFolder(drive, name, id)
        : await findFolder(drive, name, id);
    }
    return id;
  };

  const base = await walk([OSPEK_DRIVE_FOLDER], opts.rootFolderId, opts.create);

  if (opts.type === "kelas") {
    const chain = [opts.scannedProdi, opts.scannedKelas, opts.myName];
    return {
      sheetName: `Mutualan Kelas - ${opts.value} (${opts.myName})`,
      folderId: await walk(chain, base, opts.create),
      legacyFolderId: await walk(chain, opts.rootFolderId, false),
    };
  }

  if (opts.type === "prodi") {
    const chain = [opts.scannedProdi, opts.myName];
    return {
      sheetName: `Mutualan Prodi - ${opts.value} (${opts.myName})`,
      folderId: await walk(chain, base, opts.create),
      legacyFolderId: await walk(chain, opts.rootFolderId, false),
    };
  }

  return {
    sheetName: `Ospek Mutualan - Gabungan (${opts.myName})`,
    folderId: base,
    legacyFolderId: opts.rootFolderId,
  };
}

/**
 * Folder ekspor `kelas`/`prodi` bersarang di prodi & kelas TEMAN, bukan milik
 * sendiri, dan itu dibaca dari scan pertama yang lolos saringan. Jadi jalur baca
 * pun butuh daftar scan-nya untuk bisa menebak folder yang sama.
 */
async function scanContext(myId: string, type: SheetType, value: string) {
  const { data: allScans } = await supabase
    .from("ospek_scans")
    .select("scanner_id, scanned_id, photo_url, created_at")
    .or(`scanner_id.eq.${myId},scanned_id.eq.${myId}`)
    .order("created_at", { ascending: true });

  const scans = allScans ?? [];
  const ids = [...new Set(scans.flatMap((s) => [s.scanner_id, s.scanned_id]).concat(myId))];
  const { data: users } = await supabase
    .from("users")
    .select("discord_id, full_name, instagram, kelas, prodi")
    .in("discord_id", ids);

  const userMap = new Map((users ?? []).map((u) => [u.discord_id, u]));
  const friendOf = (scan: { scanner_id: string; scanned_id: string }) =>
    userMap.get(scan.scanner_id === myId ? scan.scanned_id : scan.scanner_id);

  let filteredScans = scans;
  if (type === "kelas") {
    filteredScans = scans.filter((s) => friendOf(s)?.kelas === value);
  } else if (type === "prodi") {
    filteredScans = scans.filter((s) => {
      const f = friendOf(s);
      return f?.prodi === value || f?.kelas?.startsWith(value);
    });
  }

  const firstFriend = filteredScans.length > 0 ? friendOf(filteredScans[0]) : null;
  return {
    filteredScans,
    userMap,
    scannedProdi: firstFriend?.prodi || value,
    scannedKelas: firstFriend?.kelas || value,
  };
}

/**
 * GET: spreadsheet mana yang sudah pernah dibuat orang ini untuk tipe ini?
 *
 * Dulu ini stub yang selalu menjawab `url: null`, sehingga `checkSheet()` di
 * BoardDetail tidak pernah menemukan apa pun dan tombolnya selamanya berbunyi
 * "Export ke Sheets" — padahal cabang "Buka Sheet"-nya sudah ada di sana.
 *
 * Registry `ospek_user_sheets` dibaca lebih dulu (satu query, tanpa Google).
 * Kalau kosong — misalnya spreadsheet-nya dibuat sebelum registry ini ada, atau
 * SQL-nya belum dijalankan — Drive ditengok dengan nama & folder yang sama persis
 * seperti saat pembuatan, lalu hasilnya dicatat supaya panggilan berikutnya murah.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.discordId) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const myId = session.user.discordId;
    const myName = session.user.fullName || session.user.name || "Unknown User";

    const typeParam = req.nextUrl.searchParams.get("type") || "gabungan";
    if (typeParam !== "gabungan" && typeParam !== "kelas" && typeParam !== "prodi") {
      return NextResponse.json({ success: false, error: "type tidak dikenal" }, { status: 400 });
    }
    const type: SheetType = typeParam;
    const value = req.nextUrl.searchParams.get("value") || "";

    const registered = await findRegisteredSheet(myId, type, value);
    if (registered) {
      return NextResponse.json({ success: true, url: spreadsheetUrl(registered) });
    }

    const rootFolderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID;
    if (!rootFolderId || !process.env.GOOGLE_REFRESH_TOKEN) {
      return NextResponse.json({ success: true, url: null });
    }

    const drive = google.drive({ version: "v3", auth: getAuthClient() });
    const ctx = await scanContext(myId, type, value);
    const target = await resolveTarget(drive, {
      type,
      value,
      myName,
      scannedProdi: ctx.scannedProdi,
      scannedKelas: ctx.scannedKelas,
      rootFolderId,
      create: false,
    });

    const spreadsheetId = target.folderId
      ? await getFileByName(drive, target.sheetName, target.folderId)
      : null;

    /*
      Belum ada di tempat baru? Tengok tempat lamanya di akar.

      Spreadsheet yang dibuat sebelum semuanya dipindah ke bawah FOTBAR OSPEK masih
      duduk di sana sampai pemiliknya menekan Export lagi (POST-lah yang
      memindahkannya). Tanpa jaring ini tombolnya berbunyi "Export ke Sheets" lagi
      untuk spreadsheet yang jelas-jelas ada.
    */
    const legacyId =
      !spreadsheetId && target.legacyFolderId && target.legacyFolderId !== target.folderId
        ? await getFileByName(drive, target.sheetName, target.legacyFolderId)
        : null;

    const foundId = spreadsheetId || legacyId;
    if (!foundId) {
      return NextResponse.json({ success: true, url: null });
    }

    await rememberSheet({
      discordId: myId,
      type,
      value,
      spreadsheetId: foundId,
      spreadsheetName: target.sheetName,
    });
    return NextResponse.json({ success: true, url: spreadsheetUrl(foundId) });
  } catch (error) {
    console.error("Sheets GET error:", error);
    // Tombolnya tinggal jatuh ke mode "Export ke Sheets"; jangan sampai satu
    // kegagalan Drive membuat papan kelasnya ikut gagal dimuat.
    return NextResponse.json({ success: true, url: null });
  }
}


// POST: Create or Update a spreadsheet for personal mutualan export
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.discordId) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const myId = session.user.discordId;
    const myName = session.user.fullName || session.user.name || "Unknown User";

    const body = await req.json();
    const { type, value } = body; // type: "gabungan" | "kelas" | "prodi"
    if (!type) {
      return NextResponse.json({ success: false, error: "type required" }, { status: 400 });
    }

    const authClient = getAuthClient();
    const drive = google.drive({ version: "v3", auth: authClient });
    const sheets = google.sheets({ version: "v4", auth: authClient });
    const rootFolderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID;

    if (!rootFolderId) {
      return NextResponse.json({ success: false, error: "Root folder ID not configured" }, { status: 500 });
    }


    // 0. Fetch the personal scans first to build userMap
    //
    // `id` ikut diambil karena setiap baris membawa ID scan-nya di kolom E — itu
    // yang menyambungkan baris spreadsheet ke foto di web (lihat SHEET_HEADER).
    const { data: allScans, error: scansError } = await supabase
      .from("ospek_scans")
      .select("id, scanner_id, scanned_id, photo_url, created_at")
      .or(`scanner_id.eq.${myId},scanned_id.eq.${myId}`)
      .order("created_at", { ascending: true });

    if (scansError) throw scansError;

    let filteredScans = allScans || [];
    let userMap = new Map();

    if (allScans && allScans.length > 0) {
      const allIds = [...new Set(allScans.flatMap(s => [s.scanner_id, s.scanned_id]))];
      const { data: allUsers } = await supabase
        .from("users")
        .select("discord_id, full_name, instagram, kelas, prodi")
        .in("discord_id", allIds);

      userMap = new Map(allUsers?.map(u => [u.discord_id, u]) || []);

      if (type === "kelas") {
        filteredScans = allScans.filter(scan => {
          const friendId = scan.scanner_id === myId ? scan.scanned_id : scan.scanner_id;
          const friend = userMap.get(friendId);
          return friend?.kelas === value;
        });
      } else if (type === "prodi") {
        filteredScans = allScans.filter(scan => {
          const friendId = scan.scanner_id === myId ? scan.scanned_id : scan.scanner_id;
          const friend = userMap.get(friendId);
          return friend?.prodi === value || friend?.kelas?.startsWith(value);
        });
      }
    } else {
      // If no scans, still fetch the current user
      const { data: meUser } = await supabase.from("users").select("discord_id, full_name, instagram, kelas, prodi").eq("discord_id", myId).single();
      if (meUser) userMap.set(myId, meUser);
    }
  
    // 1. Get scanned prodi & kelas from first scan to properly nest folders
    let scannedProdi = value;
    let scannedKelas = value;
    if (filteredScans.length > 0) {
      const firstFriendId = filteredScans[0].scanner_id === myId ? filteredScans[0].scanned_id : filteredScans[0].scanner_id;
      const firstFriend = userMap.get(firstFriendId);
      scannedProdi = firstFriend?.prodi || "Unknown_Prodi";
      scannedKelas = firstFriend?.kelas || "Unknown_Kelas";
    }
  
    // 2. Determine target folder and sheet name
    const target = await resolveTarget(drive, {
      type: type as SheetType,
      value: value || "",
      myName,
      scannedProdi,
      scannedKelas,
      rootFolderId,
      create: true,
    });
    const targetFolderId = target.folderId!;
    const sheetName = target.sheetName;

    // 3. Check if sheet already exists
    let spreadsheetId = await getFileByName(drive, sheetName, targetFolderId);
    let spreadsheetUrlValue = "";

    /*
      3.0. Pindahkan spreadsheet lama, jangan buat yang kedua.

      Sebelum ini spreadsheet ekspor bersarang langsung dari akar Drive
      (akar → Prodi → Kelas → Nama), sementara sekarang semuanya di bawah
      FOTBAR OSPEK. Mengubah sarangnya saja berarti setiap pemilik spreadsheet lama
      dibuatkan yang BARU di lokasi baru: yang lama berhenti diperbarui padahal
      tautannya sudah disebar ke teman-temannya, dan `ospek_user_sheets` menunjuk
      salah satu dari keduanya tergantung mana yang lebih dulu ditemukan.

      Jadi berkasnya dipindah — ID-nya tidak berubah, jadi semua tautan yang sudah
      ada, baris registry, dan penanda `ospek_photo_hidden` tetap berlaku. Kalau
      pemindahannya gagal, yang lama tetap dipakai apa adanya: berada di folder yang
      salah jauh lebih murah daripada dua spreadsheet yang saling menua.
    */
    if (!spreadsheetId && target.legacyFolderId && target.legacyFolderId !== targetFolderId) {
      const legacyId = await getFileByName(drive, sheetName, target.legacyFolderId);
      if (legacyId) {
        spreadsheetId = legacyId;
        try {
          const info = await drive.files.get({ fileId: legacyId, fields: "parents" });
          await drive.files.update({
            fileId: legacyId,
            addParents: targetFolderId,
            removeParents: info.data.parents?.join(",") || "",
          });
        } catch (moveErr) {
          console.error("Gagal memindahkan spreadsheet lama ke FOTBAR OSPEK (non-fatal):", moveErr);
        }
      }
    }

    if (!spreadsheetId) {
      // 3.a. Create new spreadsheet
      const spreadsheet = await sheets.spreadsheets.create({
        requestBody: {
          properties: { title: sheetName },
          sheets: [
            {
              properties: {
                title: "Data Mutualan",
                gridProperties: { frozenRowCount: 1 },
              },
            },
          ],
        },
      });

      spreadsheetId = spreadsheet.data.spreadsheetId!;
      spreadsheetUrlValue = spreadsheetUrl(spreadsheetId);
      const actualSheetId = spreadsheet.data.sheets?.[0]?.properties?.sheetId || 0;

      // Move spreadsheet to the correct folder
      const fileInfo = await drive.files.get({ fileId: spreadsheetId, fields: 'parents' });
      const previousParents = fileInfo.data.parents?.join(',') || '';
      
      await drive.files.update({
        fileId: spreadsheetId,
        addParents: targetFolderId,
        removeParents: previousParents,
      });

      // Make it public (anyone with link can edit)
      await drive.permissions.create({
        fileId: spreadsheetId,
        requestBody: { role: "writer", type: "anyone" },
      });

      // Format header
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${TAB}!A1:E1`,
        valueInputOption: "RAW",
        requestBody: {
          values: [SHEET_HEADER],
        },
      });

      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              repeatCell: {
                range: { sheetId: actualSheetId, startRowIndex: 0, endRowIndex: 1 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.9, green: 0.15, blue: 0.12 },
                    textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
                  },
                },
                fields: "userEnteredFormat(backgroundColor,textFormat)",
              },
            },
            {
              autoResizeDimensions: {
                dimensions: { sheetId: actualSheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 5 },
              },
            },
            {
              updateDimensionProperties: {
                range: { sheetId: actualSheetId, dimension: "COLUMNS", startIndex: 1, endIndex: 2 },
                properties: { pixelSize: 150 },
                fields: "pixelSize",
              },
            },
            /*
              Kolom E (ID SCAN) disembunyikan, bukan dihilangkan.

              Isinya cuma pengenal internal dan tidak ada gunanya dilihat pemiliknya,
              tapi harus tetap ADA: itu satu-satunya cara baris ini masih dikenali
              setelah pemiliknya mengganti nama di kolom C atau menyusun ulang
              barisnya. Disembunyikan lewat hiddenByUser, jadi pemiliknya masih bisa
              memunculkannya sendiri kalau memang mau.
            */
            {
              updateDimensionProperties: {
                range: { sheetId: actualSheetId, dimension: "COLUMNS", startIndex: 4, endIndex: 5 },
                properties: { hiddenByUser: true },
                fields: "hiddenByUser",
              },
            },
            {
              updateDimensionProperties: {
                range: { sheetId: actualSheetId, dimension: "ROWS", startIndex: 1 },
                properties: { pixelSize: 150 },
                fields: "pixelSize",
              },
            },
          ],
        },
      });
    } else {
      spreadsheetUrlValue = spreadsheetUrl(spreadsheetId);

      /*
        Spreadsheet lama (dibuat sebelum kolom ID SCAN ada) ikut dinaikkan ke bentuk
        baru di sini: judul kolom E ditulis dan kolomnya disembunyikan. Tanpa ini
        baris hasil ekspor ulang tetap membawa ID di kolom E, tapi tanpa judul dan
        dalam kolom yang terlihat — jadi kelihatan seperti data acak yang bocor ke
        spreadsheet orang.
      */
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${TAB}!A1:E1`,
        valueInputOption: "RAW",
        requestBody: { values: [SHEET_HEADER] },
      });
      try {
        const meta = await sheets.spreadsheets.get({
          spreadsheetId,
          fields: "sheets.properties(sheetId,title)",
        });
        const tabId = meta.data.sheets?.find((s) => s.properties?.title === TAB)?.properties?.sheetId;
        if (tabId !== undefined && tabId !== null) {
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: {
              requests: [
                {
                  updateDimensionProperties: {
                    range: { sheetId: tabId, dimension: "COLUMNS", startIndex: 4, endIndex: 5 },
                    properties: { hiddenByUser: true },
                    fields: "hiddenByUser",
                  },
                },
              ],
            },
          });
        }
      } catch (hideErr) {
        console.error("Gagal menyembunyikan kolom ID SCAN (non-fatal):", hideErr);
      }

      // Clear old data to rewrite
      await sheets.spreadsheets.values.clear({
        spreadsheetId,
        range: `${TAB}!A2:F1000`,
      });
    }

    /*
      Catat spreadsheet-nya SEBELUM barisnya ditulis.

      Gunanya bukan cuma supaya tombolnya berubah jadi "Buka Sheet" saat halaman
      dimuat lagi, tapi supaya /api/ospek/scan tahu ke mana foto berikutnya harus
      ditambahkan. Tanpa baris registry ini, satu-satunya cara memperbarui
      spreadsheet adalah menekan Export lagi — yang justru menghapus lalu menulis
      ulang seluruh isinya.
    */
    await rememberSheet({
      discordId: myId,
      type: type as SheetType,
      value: value || "",
      spreadsheetId,
      spreadsheetName: sheetName,
    });

      if (filteredScans.length > 0) {
        /*
          Foto yang SUDAH dihapus pemiliknya dari spreadsheet tidak ditulis ulang.

          Tanpa saringan ini tombol Export ulang jadi pintu belakang: baris yang
          dihapus dengan sengaja muncul kembali, dan karena barisnya ada lagi jalur
          sinkron akan menyimpulkan fotonya "dipulihkan" lalu menampilkannya lagi di
          web. Penghapusannya harus bertahan sampai pemiliknya sendiri menekan
          Pulihkan.
        */
        const hiddenIds = await listHiddenScanIds(myId);
        const visibleScans = filteredScans.filter((s) => !hiddenIds.has(String(s.id)));

        // 1. Generate filenames for all scans
        const scanData = visibleScans.map(scan => {
          const scanner = userMap.get(scan.scanner_id);
          const scanned = userMap.get(scan.scanned_id);
          const cleanScanner = (scanner?.full_name || "Scanner").replace(/[^a-zA-Z0-9]/g, "_");
          const cleanScanned = (scanned?.full_name || "Scanned").replace(/[^a-zA-Z0-9]/g, "_");
          const fileName = `${cleanScanner}_dan_${cleanScanned}.jpg`;
          return { ...scan, fileName };
        });

        // 2. Fetch Drive files on the fly
        const driveFileMap = new Map<string, string>();
        const chunkSize = 15;
        for (let i = 0; i < scanData.length; i += chunkSize) {
          const chunk = scanData.slice(i, i + chunkSize);
          const query = "trashed=false and (" + chunk.map(s => `name='${s.fileName.replace(/'/g, "\\'")}'`).join(" or ") + ")";
          try {
            const res = await drive.files.list({
              q: query,
              fields: "files(id, name)",
              spaces: "drive",
              supportsAllDrives: true,
              includeItemsFromAllDrives: true,
            });
            
            if (res.data.files) {
              // Make all found files public in parallel so IMAGE() works
              await Promise.all(res.data.files.map(async (f) => {
                if (f.id && f.name) {
                  try {
                    await drive.permissions.create({
                      fileId: f.id,
                      requestBody: { role: "reader", type: "anyone" },
                      supportsAllDrives: true,
                    });
                  } catch (permErr) {
                    console.error("Failed to make file public", f.name);
                  }
                  driveFileMap.set(f.name, f.id);
                }
              }));
            }
          } catch (err) {
            console.error("Drive search error:", err);
          }
        }

        const rows = scanData.map((scan, i) => {
          const friendId = scan.scanner_id === myId ? scan.scanned_id : scan.scanner_id;
          const friend = userMap.get(friendId);
          const friendName = friend?.full_name || friendId;
          const ig = friend?.instagram ? `@${friend.instagram}` : "";

          // Use Google Drive URL if found, otherwise fallback to Cloudinary
          const driveId = driveFileMap.get(scan.fileName);
          const finalUrl = driveId ? `https://drive.google.com/uc?export=view&id=${driveId}` : scan.photo_url;

          return [
            i + 1,
            photoCell(finalUrl || ""),
            friendName,
            ig,
            // Pengenal baris. Ini yang dibaca /api/ospek/sheets/sync untuk tahu baris
            // mana yang hilang, dan /api/ospek/scan untuk memperbarui baris yang sama
            // saat fotonya diambil ulang.
            String(scan.id),
          ];
        });

        if (rows.length > 0) {
          await sheets.spreadsheets.values.append({
            spreadsheetId,
            range: `${TAB}!A2`,
            valueInputOption: "USER_ENTERED",
            requestBody: { values: rows },
          });
        }
      }

    return NextResponse.json({ success: true, spreadsheetUrl: spreadsheetUrlValue });
  } catch (error) {
    console.error("Sheets POST error:", error);
    return NextResponse.json({ success: false, error: "Gagal membuat spreadsheet. Pastikan Google API sudah diaktifkan." }, { status: 500 });
  }
}
