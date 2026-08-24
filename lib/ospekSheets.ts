import "server-only";
import { google } from "googleapis";
import { supabase } from "@/lib/supabase";

/**
 * Registry spreadsheet ekspor pribadi ospek.
 *
 * Sebelum berkas ini ada, satu-satunya jejak spreadsheet hasil "Export ke Sheets"
 * adalah berkasnya sendiri di Google Drive, dikenali dari NAMA-nya. Dua hal yang
 * dijanjikan tombol itu karena itu tidak pernah terjadi:
 *
 *   1. `GET /api/ospek/sheets` cuma stub yang selalu menjawab `url: null`, jadi
 *      tombolnya tidak pernah berubah jadi "Buka Sheet" — dan menekannya lagi
 *      menjalankan ulang seluruh alur tulis-ulang isi spreadsheet.
 *   2. `appendToSheet()` di /api/ospek/scan mencari tabel `ospek_sheets`
 *      (kelas → ID spreadsheet). Tidak ada satu pun kode di repo ini yang MENULIS
 *      tabel itu, jadi foto baru tidak pernah otomatis masuk ke spreadsheet siapa
 *      pun; jalur append-nya efektif kode mati.
 *
 * Sekarang setiap ekspor mencatat dirinya di `ospek_user_sheets`, dan setiap scan
 * baru menambahkan barisnya sendiri ke tiap spreadsheet terdaftar milik kedua
 * pihak.
 *
 * Kegagalan di sini SELALU non-fatal: spreadsheet adalah cerminan dari
 * `ospek_scans`, bukan sumber kebenarannya. Scan yang sudah masuk database tidak
 * boleh dibatalkan hanya karena Google menolak satu append.
 */

export type SheetType = "gabungan" | "kelas" | "prodi";

export type RegisteredSheet = {
  type: SheetType;
  /** "" untuk tipe gabungan — lihat catatan NOT NULL DEFAULT '' di SQL-nya. */
  value: string;
  spreadsheetId: string;
};

export function getSheetsAuthClient() {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    "https://developers.google.com/oauthplayground"
  );
  oauth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  return oauth2Client;
}

/**
 * Folder induk SEMUA berkas ospek di Drive — foto maupun spreadsheet ekspor.
 *
 * `GOOGLE_DRIVE_ROOT_FOLDER_ID` ("Tell Me U Jkt WEB") dipakai bersama tiga fitur,
 * dan masing-masing punya folder bernama sendiri di dalamnya: "Karya"
 * (/api/posts), "Dokumentasi" (/api/dokumentasi), dan folder ini.
 *
 * Nilainya ada di sini, bukan di masing-masing route, karena dua penulisnya
 * (/api/ospek/scan untuk foto, /api/ospek/sheets untuk spreadsheet) harus
 * bersarang di folder yang SAMA. Dua literal yang berbeda satu huruf akan
 * membuat dua folder bersaudara — getOrCreateFolder mencocokkan nama tepat.
 * Namanya juga harus sama persis dengan folder yang sudah ada di Drive
 * (huruf besar semua).
 */
export const OSPEK_DRIVE_FOLDER = "FOTBAR OSPEK";

/**
 * Nama folder & berkas di sini datang dari data pengguna (prodi, kelas, nama
 * lengkap) dan ditempelkan ke dalam string query Drive, jadi kutip satunya HARUS
 * di-escape. Tanpa itu satu nama seperti "Ma'ruf" membuat query-nya tidak sah:
 * pencariannya gagal, folder barunya dibuat lagi setiap kali, dan berkasnya
 * tersebar di folder kembar.
 */
export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/**
 * Tabel ini ditambahkan lewat sql/ospek_user_sheets.sql yang dijalankan manual di
 * Supabase SQL Editor, jadi bisa saja belum ada di database yang sedang jalan.
 * `42P01` = undefined_table: itu bukan bug, itu migrasi yang belum dijalankan, dan
 * pesan lognya harus mengatakan begitu supaya tidak diburu sebagai error lain.
 */
function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === "42P01";
}

function warnMissingTable(where: string) {
  console.warn(
    `[ospekSheets] ${where}: tabel ospek_user_sheets belum ada — jalankan ` +
      "sql/ospek_user_sheets.sql di Supabase SQL Editor. Fitur ini diam saja sampai itu dilakukan."
  );
}

/** Catat (atau perbarui) spreadsheet milik satu orang untuk satu tipe ekspor. */
export async function rememberSheet(args: {
  discordId: string;
  type: SheetType;
  value: string;
  spreadsheetId: string;
  spreadsheetName: string;
}): Promise<void> {
  const { error } = await supabase.from("ospek_user_sheets").upsert(
    {
      discord_id: args.discordId,
      type: args.type,
      value: args.value || "",
      spreadsheet_id: args.spreadsheetId,
      spreadsheet_name: args.spreadsheetName,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "discord_id,type,value" }
  );

  if (error) {
    if (isMissingTable(error)) warnMissingTable("rememberSheet");
    else console.error("[ospekSheets] gagal mencatat spreadsheet:", error.message);
  }
}

/** ID spreadsheet yang sudah pernah dibuat orang ini untuk satu tipe ekspor. */
export async function findRegisteredSheet(
  discordId: string,
  type: SheetType,
  value: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from("ospek_user_sheets")
    .select("spreadsheet_id")
    .eq("discord_id", discordId)
    .eq("type", type)
    .eq("value", value || "")
    .maybeSingle();

  if (error) {
    if (isMissingTable(error)) warnMissingTable("findRegisteredSheet");
    else console.error("[ospekSheets] gagal membaca registry:", error.message);
    return null;
  }
  return data?.spreadsheet_id ?? null;
}

/** Semua spreadsheet terdaftar milik beberapa orang sekaligus. */
export async function listRegisteredSheets(
  discordIds: string[]
): Promise<Map<string, RegisteredSheet[]>> {
  const byOwner = new Map<string, RegisteredSheet[]>();
  if (discordIds.length === 0) return byOwner;

  const { data, error } = await supabase
    .from("ospek_user_sheets")
    .select("discord_id, type, value, spreadsheet_id")
    .in("discord_id", discordIds);

  if (error) {
    if (isMissingTable(error)) warnMissingTable("listRegisteredSheets");
    else console.error("[ospekSheets] gagal membaca registry:", error.message);
    return byOwner;
  }

  for (const row of data ?? []) {
    const list = byOwner.get(row.discord_id) ?? [];
    list.push({
      type: row.type as SheetType,
      value: row.value ?? "",
      spreadsheetId: row.spreadsheet_id,
    });
    byOwner.set(row.discord_id, list);
  }
  return byOwner;
}

export function spreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
}

/**
 * Apakah satu mutualan baru pantas masuk ke spreadsheet ini?
 *
 * Aturannya harus SAMA dengan penyaring di POST /api/ospek/sheets, kalau tidak
 * spreadsheet yang sama akan berisi baris berbeda tergantung ia diisi oleh ekspor
 * atau oleh append otomatis — dan yang kelihatan cuma "kadang barisnya hilang
 * setelah export ulang".
 */
export function sheetIncludesFriend(
  sheet: RegisteredSheet,
  friend: { kelas?: string | null; prodi?: string | null }
): boolean {
  if (sheet.type === "gabungan") return true;
  if (sheet.type === "kelas") return friend.kelas === sheet.value;
  return friend.prodi === sheet.value || Boolean(friend.kelas?.startsWith(sheet.value));
}

/** Nama tab data di setiap spreadsheet ekspor. */
export const TAB = "Data Mutualan";

/**
 * Header spreadsheet ekspor.
 *
 * Kolom E ("ID SCAN") disembunyikan saat spreadsheet dibuat, tapi justru itu yang
 * membuat sinkronisasi dua arah mungkin: tanpa ID di barisnya, satu-satunya
 * pengenal adalah nama teman di kolom C — dan begitu pemiliknya mengedit nama itu
 * (atau menyusun ulang barisnya), tidak ada lagi cara mengenali baris mana milik
 * scan mana. Baris dari spreadsheet lama yang kolom E-nya kosong masih dikenali
 * lewat nama, lalu ID-nya diisi belakangan oleh /api/ospek/sheets/sync.
 */
export const SHEET_HEADER = ["NO", "FOTO", "NAMA LENGKAP", "USN IG", "ID SCAN"];

/** Sel foto: rumus IMAGE supaya gambarnya tampil DI DALAM sel, bukan jadi tautan. */
export function photoCell(photoUrl: string): string {
  return photoUrl ? `=IMAGE("${photoUrl}")` : "";
}

export type MutualanRow = {
  /** Nomor baris di spreadsheet, 1-based — baris pertama data adalah 2. */
  row: number;
  photo: string;
  name: string;
  ig: string;
  scanId: string;
};

/**
 * Isi tab data apa adanya.
 *
 * `null` (bukan array kosong) kalau Google-nya gagal dijawab, dan pembedaan itu
 * bukan gaya-gayaan: pemanggilnya menyimpulkan "foto ini sudah dihapus dari
 * spreadsheet" dari baris yang TIDAK ada. Kalau kegagalan jaringan dikembalikan
 * sebagai daftar kosong, satu galat Google akan menyembunyikan seluruh foto orang
 * itu sekaligus.
 */
export async function readMutualanRows(spreadsheetId: string): Promise<MutualanRow[] | null> {
  try {
    const sheets = google.sheets({ version: "v4", auth: getSheetsAuthClient() });
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${TAB}!A2:E`,
      /*
        WAJIB FORMULA. Sel foto isinya rumus =IMAGE(...), dan dengan render bawaan
        (FORMATTED_VALUE) Google menjawab string kosong untuk sel gambar — jadi
        setiap baris akan terbaca seolah fotonya baru saja dihapus orangnya.
      */
      valueRenderOption: "FORMULA",
    });
    return (res.data.values ?? []).map((r, i) => ({
      row: i + 2,
      photo: String(r?.[1] ?? "").trim(),
      name: String(r?.[2] ?? "").trim(),
      ig: String(r?.[3] ?? "").trim(),
      scanId: String(r?.[4] ?? "").trim(),
    }));
  } catch (err) {
    console.error(
      `[ospekSheets] gagal membaca ${spreadsheetId} (non-fatal):`,
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

/**
 * Baris mana di spreadsheet yang mewakili satu scan.
 *
 * ID dulu, nama sebagai cadangan — dan cadangannya hanya berlaku untuk baris yang
 * kolom E-nya masih kosong. Baris yang sudah punya ID LAIN tidak boleh dicocokkan
 * lewat nama, walau namanya sama persis: dua orang bernama sama akan saling
 * menimpa fotonya.
 */
export function findMutualanRow(
  rows: MutualanRow[],
  scanId: string,
  friendName: string
): MutualanRow | null {
  const byId = rows.find((r) => r.scanId && r.scanId === scanId);
  if (byId) return byId;
  const target = friendName.trim().toLowerCase();
  if (!target) return null;
  return rows.find((r) => !r.scanId && r.name.toLowerCase() === target) ?? null;
}

/**
 * Tulis satu mutualan ke spreadsheet: perbarui barisnya kalau sudah ada, tambahkan
 * kalau belum.
 *
 * Sengaja upsert, bukan append murni. Satu pasang orang hanya boleh punya satu
 * mutualan (keunikan `ospek_scans`), jadi satu teman hanya boleh punya satu baris
 * di spreadsheet pemiliknya. Append murni akan menggandakan barisnya setiap kali
 * jalur ini dijalankan ulang — foto ulang, pemulihan, atau sekadar percobaan
 * kedua setelah gagal separuh jalan.
 */
export async function upsertMutualanRow(args: {
  spreadsheetId: string;
  scanId: string;
  friendName: string;
  friendIg?: string | null;
  photoUrl: string;
}): Promise<"appended" | "updated" | "failed"> {
  try {
    const sheets = google.sheets({ version: "v4", auth: getSheetsAuthClient() });
    const rows = await readMutualanRows(args.spreadsheetId);
    if (rows === null) return "failed";

    const ig = args.friendIg ? `@${args.friendIg}` : "";
    const existing = findMutualanRow(rows, args.scanId, args.friendName);

    if (existing) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: args.spreadsheetId,
        range: `${TAB}!B${existing.row}:E${existing.row}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [[photoCell(args.photoUrl), args.friendName, ig, args.scanId]],
        },
      });
      return "updated";
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId: args.spreadsheetId,
      range: `${TAB}!A2`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[rows.length + 1, photoCell(args.photoUrl), args.friendName, ig, args.scanId]],
      },
    });
    return "appended";
  } catch (err) {
    console.error(
      `[ospekSheets] gagal menulis baris ke ${args.spreadsheetId} (non-fatal):`,
      err instanceof Error ? err.message : err
    );
    return "failed";
  }
}

/** `sheetId` numerik tab data — dibutuhkan batchUpdate, yang tidak mengenal nama tab. */
async function getTabId(spreadsheetId: string): Promise<number | null> {
  const sheets = google.sheets({ version: "v4", auth: getSheetsAuthClient() });
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  });
  const tab = meta.data.sheets?.find((s) => s.properties?.title === TAB);
  return tab?.properties?.sheetId ?? null;
}

/**
 * Buang baris satu scan dari spreadsheet — dipakai saat fotonya dihapus dari web.
 *
 * Barisnya benar-benar dihapus, bukan dikosongkan: baris kosong di tengah tabel
 * merusak penomoran DAN membuat `values.append` berikutnya mendarat di tempat yang
 * tidak terduga. Kolom NO ditulis ulang setelahnya supaya tidak ada lompatan angka.
 *
 * `true` juga kalau barisnya memang sudah tidak ada — yang diminta pemanggil adalah
 * keadaan akhir "baris ini tidak ada di spreadsheet", bukan bukti bahwa ada yang
 * dihapus.
 */
export async function deleteMutualanRow(args: {
  spreadsheetId: string;
  scanId: string;
  friendName: string;
}): Promise<boolean> {
  try {
    const sheets = google.sheets({ version: "v4", auth: getSheetsAuthClient() });
    const rows = await readMutualanRows(args.spreadsheetId);
    if (rows === null) return false;

    const target = findMutualanRow(rows, args.scanId, args.friendName);
    if (!target) return true;

    const tabId = await getTabId(args.spreadsheetId);
    if (tabId === null) return false;

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: args.spreadsheetId,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: tabId,
                dimension: "ROWS",
                startIndex: target.row - 1,
                endIndex: target.row,
              },
            },
          },
        ],
      },
    });

    const remaining = rows.filter((r) => r.row !== target.row);
    if (remaining.length > 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: args.spreadsheetId,
        range: `${TAB}!A2:A${remaining.length + 1}`,
        valueInputOption: "RAW",
        requestBody: { values: remaining.map((_, i) => [i + 1]) },
      });
    }
    return true;
  } catch (err) {
    console.error(
      `[ospekSheets] gagal menghapus baris di ${args.spreadsheetId} (non-fatal):`,
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

/**
 * Isi kolom ID SCAN untuk baris-baris lama yang masih kosong.
 *
 * Spreadsheet yang dibuat sebelum kolom E ada hanya bisa dicocokkan lewat nama, dan
 * pencocokan nama akan hilang begitu pemiliknya mengedit nama itu. Sekali ID-nya
 * tertulis, baris itu aman selamanya — jadi jalur sinkron memperbaiki datanya
 * sendiri sambil jalan, sekali per baris, dalam satu panggilan.
 */
export async function backfillScanIds(
  spreadsheetId: string,
  entries: { row: number; scanId: string }[]
): Promise<void> {
  if (entries.length === 0) return;
  try {
    const sheets = google.sheets({ version: "v4", auth: getSheetsAuthClient() });
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data: entries.map((e) => ({
          range: `${TAB}!E${e.row}`,
          values: [[e.scanId]],
        })),
      },
    });
  } catch (err) {
    console.error(
      `[ospekSheets] gagal menulis ID scan ke ${spreadsheetId} (non-fatal):`,
      err instanceof Error ? err.message : err
    );
  }
}

/*
  ── Foto yang dihapus DARI SPREADSHEET ──────────────────────────────────────────

  Menghapus baris (atau sel fotonya) di spreadsheet berarti "aku tidak mau foto ini
  tampil", dan itu ditandai di `ospek_photo_hidden`, BUKAN dengan menghapus
  `ospek_scans.photo_url`. Alasannya satu: harus ada tombol "Pulihkan". Begitu
  URL-nya dibuang, pemulihan hanya bisa berarti foto ulang, dan mutualannya sendiri
  ikut hilang padahal kejadiannya nyata.

  Penandanya per-orang. Dua orang berbagi satu scan tapi punya spreadsheet
  masing-masing, jadi A menghapus barisnya di sheet A tidak boleh menghilangkan
  foto itu dari galeri B.
*/

export async function markPhotoHidden(args: {
  scanId: string;
  discordId: string;
  spreadsheetId?: string | null;
}): Promise<void> {
  const { error } = await supabase.from("ospek_photo_hidden").upsert(
    {
      scan_id: args.scanId,
      discord_id: args.discordId,
      spreadsheet_id: args.spreadsheetId ?? null,
      hidden_at: new Date().toISOString(),
    },
    { onConflict: "scan_id,discord_id" }
  );
  if (error) {
    if (isMissingTable(error)) warnMissingTable("markPhotoHidden");
    else console.error("[ospekSheets] gagal menandai foto tersembunyi:", error.message);
  }
}

/** Tanpa `discordId` = untuk semua pihak — dipakai saat fotonya diganti yang baru. */
export async function clearPhotoHidden(scanId: string, discordId?: string): Promise<void> {
  let q = supabase.from("ospek_photo_hidden").delete().eq("scan_id", scanId);
  if (discordId) q = q.eq("discord_id", discordId);
  const { error } = await q;
  if (error) {
    if (isMissingTable(error)) warnMissingTable("clearPhotoHidden");
    else console.error("[ospekSheets] gagal memulihkan foto:", error.message);
  }
}

/** Scan mana saja yang fotonya disembunyikan untuk orang ini. */
export async function listHiddenScanIds(discordId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("ospek_photo_hidden")
    .select("scan_id")
    .eq("discord_id", discordId);

  if (error) {
    if (isMissingTable(error)) warnMissingTable("listHiddenScanIds");
    else console.error("[ospekSheets] gagal membaca daftar foto tersembunyi:", error.message);
    return new Set();
  }
  return new Set((data ?? []).map((r) => String(r.scan_id)));
}
