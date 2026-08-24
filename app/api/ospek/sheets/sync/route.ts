import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { supabase } from "@/lib/supabase";
import {
  backfillScanIds,
  clearPhotoHidden,
  findMutualanRow,
  listHiddenScanIds,
  listRegisteredSheets,
  markPhotoHidden,
  readMutualanRows,
  sheetIncludesFriend,
} from "@/lib/ospekSheets";

/**
 * Arah balik dari sinkronisasi ospek: spreadsheet → web.
 *
 * Arah maju (foto baru → spreadsheet) dikerjakan /api/ospek/scan. Yang di sini
 * kebalikannya: kalau pemilik spreadsheet menghapus satu baris — atau hanya
 * mengosongkan sel fotonya — maka foto itu berhenti tampil di galeri web-nya, dan
 * ubinnya berganti jadi penanda "dihapus dari spreadsheet" dengan pilihan pulihkan
 * atau foto ulang.
 *
 * Yang TIDAK dilakukan di sini, sengaja: nama dan Instagram di kolom C/D tidak
 * ditulis balik ke tabel `users`. Keduanya salinan tampilan dari profil masing-masing
 * orang, dan profil orang lain bukan milik pemegang spreadsheet — kalau kolom itu
 * ikut disinkronkan, satu orang bisa mengubah nama & Instagram temannya di seluruh
 * situs hanya dengan mengetik di sheet-nya sendiri.
 *
 * Penandaannya per-orang, jadi menghapus baris di spreadsheet sendiri tidak
 * menghilangkan foto itu dari galeri pihak lain.
 */

/**
 * Scan sebaru ini tidak dinilai.
 *
 * Barisnya ditulis /api/ospek/scan beberapa saat setelah scan-nya tersimpan, dan
 * papan kelas memanggil sinkron ini segera setelah dimuat. Tanpa jeda, foto yang
 * barisnya masih dalam perjalanan (atau yang append-nya baru saja gagal karena
 * Google sedang rewel) akan dilaporkan sebagai "dihapus dari spreadsheet" — padahal
 * belum pernah ada di sana.
 */
const GRACE_MS = 2 * 60 * 1000;

export async function POST() {
  try {
    const session = await auth();
    if (!session?.user?.discordId) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const myId = session.user.discordId;
    const empty = { success: true, hidden: [] as string[], restored: [] as string[], checked: 0 };

    if (!process.env.GOOGLE_REFRESH_TOKEN) return NextResponse.json(empty);

    const mySheets = (await listRegisteredSheets([myId])).get(myId) ?? [];
    if (mySheets.length === 0) return NextResponse.json(empty);

    const { data: scans } = await supabase
      .from("ospek_scans")
      .select("id, scanner_id, scanned_id, created_at")
      .or(`scanner_id.eq.${myId},scanned_id.eq.${myId}`);

    if (!scans || scans.length === 0) return NextResponse.json(empty);

    const friendIds = [...new Set(scans.map((s) => (s.scanner_id === myId ? s.scanned_id : s.scanner_id)))];
    const { data: users } = await supabase
      .from("users")
      .select("discord_id, full_name, instagram, kelas, prodi")
      .in("discord_id", friendIds);
    const userMap = new Map((users ?? []).map((u) => [u.discord_id, u]));

    const cutoff = Date.now() - GRACE_MS;
    const mine = scans
      .map((s) => ({
        id: String(s.id),
        friend: userMap.get(s.scanner_id === myId ? s.scanned_id : s.scanner_id),
        createdAt: new Date(s.created_at).getTime(),
      }))
      .filter((s) => s.friend && s.createdAt < cutoff);

    /*
      Satu scan bisa muncul di beberapa spreadsheet sekaligus (gabungan + prodi +
      kelas). Aturannya: hilang dari SALAH SATU sheet yang seharusnya memuatnya =
      dihapus. Kalau syaratnya "hilang dari semuanya", menghapus baris di sheet kelas
      tidak akan berpengaruh apa pun selama sheet gabungan masih memuatnya — dan
      penghapusan yang tidak terasa itu justru yang sedang diperbaiki di sini.
    */
    const missingIn = new Map<string, string>();
    const present = new Set<string>();
    let checked = 0;

    for (const sheet of mySheets) {
      const rows = await readMutualanRows(sheet.spreadsheetId);
      // null = Google gagal dijawab. Jangan simpulkan apa pun dari sheet ini,
      // kalau tidak satu galat jaringan menyembunyikan seluruh foto orang ini.
      if (rows === null) continue;

      const backfill: { row: number; scanId: string }[] = [];
      for (const scan of mine) {
        if (!sheetIncludesFriend(sheet, scan.friend!)) continue;
        checked++;

        const name = scan.friend!.full_name || "";
        const row = findMutualanRow(rows, scan.id, name);
        if (row && !row.scanId) backfill.push({ row: row.row, scanId: scan.id });

        if (!row || !row.photo) missingIn.set(scan.id, sheet.spreadsheetId);
        else present.add(scan.id);
      }
      await backfillScanIds(sheet.spreadsheetId, backfill);
    }

    const alreadyHidden = await listHiddenScanIds(myId);
    const hidden: string[] = [];
    const restored: string[] = [];

    for (const [scanId, spreadsheetId] of missingIn) {
      if (alreadyHidden.has(scanId)) continue;
      await markPhotoHidden({ scanId, discordId: myId, spreadsheetId });
      hidden.push(scanId);
    }

    // Barisnya kembali (dibatalkan lewat Ctrl+Z, atau ditulis ulang tangan) →
    // fotonya tampil lagi tanpa perlu menekan Pulihkan.
    for (const scanId of alreadyHidden) {
      if (missingIn.has(scanId) || !present.has(scanId)) continue;
      await clearPhotoHidden(scanId, myId);
      restored.push(scanId);
    }

    return NextResponse.json({ success: true, hidden, restored, checked });
  } catch (error) {
    console.error("Sheets sync error:", error);
    // Galat di sini tidak boleh merusak papan kelas — galerinya tetap tampil apa
    // adanya, cuma tanpa kabar terbaru dari spreadsheet.
    return NextResponse.json({ success: false, hidden: [], restored: [], checked: 0 });
  }
}
