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

/**
 * Tambahkan satu baris mutualan ke spreadsheet pribadi.
 *
 * Bentuk barisnya mengikuti header yang ditulis saat spreadsheet dibuat
 * (`NO | FOTO | NAMA LENGKAP | USN IG`) — bukan bentuk enam kolom milik
 * `appendToSheet()` lama untuk sheet kelas, yang skemanya memang berbeda.
 *
 * Nomornya dihitung dari isi kolom A, bukan dari jumlah scan di database: kalau
 * pemiliknya pernah menghapus baris manual, penomoran harus ikut spreadsheet-nya,
 * bukan menciptakan lompatan.
 */
export async function appendMutualanRow(args: {
  spreadsheetId: string;
  friendName: string;
  friendIg?: string | null;
  photoUrl: string;
}): Promise<boolean> {
  try {
    const sheets = google.sheets({ version: "v4", auth: getSheetsAuthClient() });

    const existing = await sheets.spreadsheets.values.get({
      spreadsheetId: args.spreadsheetId,
      range: "Data Mutualan!A2:A",
    });
    const nextNo = (existing.data.values?.length ?? 0) + 1;

    await sheets.spreadsheets.values.append({
      spreadsheetId: args.spreadsheetId,
      range: "Data Mutualan!A2",
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [
          [
            nextNo,
            args.photoUrl ? `=IMAGE("${args.photoUrl}")` : "",
            args.friendName,
            args.friendIg ? `@${args.friendIg}` : "",
          ],
        ],
      },
    });
    return true;
  } catch (err) {
    console.error(
      `[ospekSheets] gagal append ke ${args.spreadsheetId} (non-fatal):`,
      err instanceof Error ? err.message : err
    );
    return false;
  }
}
