import "server-only";

import { supabaseAdmin } from "./supabase-admin";
import { prefixForProdi, canonicalProdi, prodiForKelas, isValidKelas } from "./kelas";

/**
 * Agregasi prodi & kelas.
 *
 * PostgREST tidak punya GROUP BY, jadi pengelompokan dilakukan di sini — tarik
 * kolom yang sempit, hitung di memori. Untuk skala data ini (puluhan sampai
 * beberapa ribu mahasiswa) itu satu query yang jauh lebih murah daripada satu
 * COUNT per prodi per kelas.
 *
 * Pengelompokannya memakai **nama resmi** hasil `canonicalProdi()`, bukan isi
 * kolom `prodi` apa adanya. Alasannya konkret: "Teknik Informasi" dan "Teknologi
 * Informasi" adalah prodi yang sama, dan keduanya benar-benar ada di tabel.
 * Dikelompokkan mentah, `/prodi` akan melaporkan dua baris untuk satu prodi dan
 * tidak ada satu pun angka di panel yang cocok dengan kenyataan.
 *
 * Yang TIDAK dilakukan: menebak. Ejaan yang tidak dikenali sama sekali tidak
 * dilipat ke prodi terdekat — ia tetap jadi bucket sendiri dengan `known: false`,
 * karena konsekuensinya nyata: `prefixForProdi()` mengembalikan null untuk
 * mereka, jadi mereka tidak bisa dapat kelas sama sekali. Ejaan lain yang
 * *dikenali* tetap dicatat di `variants` supaya bisa dibereskan, bukan
 * disembunyikan.
 */

export type DirectoryUser = {
  id: string;
  discord_id: string | null;
  username: string | null;
  display_name: string | null;
  full_name: string | null;
  avatar_url: string | null;
  prodi: string | null;
  kelas: string | null;
  instagram: string | null;
  is_verified: boolean | null;
  is_private: boolean | null;
  sync_discord: boolean | null;
  sync_kelas: boolean | null;
  created_at: string | null;
};

export const DIRECTORY_COLUMNS =
  "id, discord_id, username, display_name, full_name, avatar_url, prodi, kelas, instagram, is_verified, is_private, sync_discord, sync_kelas, created_at";

/** Segmen URL untuk "tidak punya nilai" — tidak bisa dipakai string kosong. */
export const NONE = "_kosong";

const PAGE = 1000;
const MAX_ROWS = 20000;

/**
 * Tarik seluruh baris, bukan hanya 1000 pertama.
 *
 * Supabase memotong hasil di 1000 baris secara default dan **tidak** memberi
 * tanda kalau terpotong. Untuk halaman yang menghitung ("berapa mahasiswa
 * prodi X"), terpotong berarti angkanya salah tanpa ada yang tahu — jadi
 * paginasinya dilakukan sampai habis, dengan batas atas keras dan penanda
 * `truncated` supaya UI bisa berterus terang kalau batas itu kena.
 */
export async function fetchAll<T>(
  table: string,
  columns: string,
  orderBy: string
): Promise<{ rows: T[]; truncated: boolean; error: string | null }> {
  const rows: T[] = [];

  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const { data, error } = await supabaseAdmin
      .from(table)
      .select(columns)
      .order(orderBy, { ascending: true })
      .range(offset, offset + PAGE - 1);

    if (error) {
      console.error(`[people] gagal memuat ${table}:`, error.message);
      return { rows, truncated: false, error: error.message };
    }

    const batch = (data ?? []) as unknown as T[];
    rows.push(...batch);
    if (batch.length < PAGE) return { rows, truncated: false, error: null };
  }

  return { rows, truncated: true, error: null };
}

export async function loadDirectory() {
  return fetchAll<DirectoryUser>("users", DIRECTORY_COLUMNS, "id");
}

/** Nama yang paling layak dipakai untuk satu orang, dengan urutan yang sama di seluruh panel. */
export function displayNameOf(u: {
  full_name?: string | null;
  display_name?: string | null;
  username?: string | null;
  discord_id?: string | null;
}) {
  return u.full_name || u.display_name || u.username || u.discord_id || "(tanpa nama)";
}

/**
 * Gerbang ospek di web utama: `isVerified && hasKelas && hasInstagram`, ketiganya
 * dicek falsy — jadi `instagram` string kosong pun ditolak. Hitungan di sini
 * harus memakai aturan yang sama, kalau tidak panel akan lebih optimistis
 * daripada yang dilihat mahasiswa.
 */
export function isOspekReady(u: DirectoryUser) {
  return Boolean(u.is_verified) && Boolean(u.kelas) && Boolean(u.instagram);
}

export type KelasBucket = {
  kelas: string;
  members: number;
  verified: number;
  ospekReady: number;
};

export type ProdiBucket = {
  /** `null` = kolom `prodi` kosong. Nama resmi kalau ejaannya dikenali. */
  prodi: string | null;
  /** Segmen URL, sudah aman dipakai di path. */
  slug: string;
  label: string;
  /** Prefix kelas yang berlaku, `null` kalau prodi tidak dikenal. */
  prefix: string | null;
  known: boolean;
  /** Ejaan lain yang masih tertulis di kolom `prodi` untuk prodi yang sama. */
  variants: string[];
  total: number;
  verified: number;
  withKelas: number;
  withInstagram: number;
  ospekReady: number;
  classes: KelasBucket[];
};

/**
 * Nama prodi yang dipakai untuk mengelompokkan satu orang.
 *
 * `null` = kolom `prodi`-nya kosong. Ejaan yang dikenali dibawa ke nama resminya;
 * yang tidak dikenali dipakai apa adanya, supaya tetap terlihat sebagai anomali.
 */
export function prodiNameOf(u: { prodi?: string | null }): string | null {
  const raw = u.prodi?.trim();
  if (!raw) return null;
  return canonicalProdi(raw) ?? raw;
}

export function groupByProdi(users: DirectoryUser[]): ProdiBucket[] {
  const map = new Map<string, ProdiBucket>();

  for (const u of users) {
    const prodi = prodiNameOf(u);
    const key = prodi ?? NONE;

    let bucket = map.get(key);
    if (!bucket) {
      const prefix = prefixForProdi(prodi);
      bucket = {
        prodi,
        slug: prodi ? encodeURIComponent(prodi) : NONE,
        label: prodi ?? "Belum punya prodi",
        prefix,
        known: prodi !== null && prefix !== null,
        variants: [],
        total: 0,
        verified: 0,
        withKelas: 0,
        withInstagram: 0,
        ospekReady: 0,
        classes: [],
      };
      map.set(key, bucket);
    }

    const raw = u.prodi?.trim();
    if (raw && prodi && raw !== prodi && !bucket.variants.includes(raw)) {
      bucket.variants.push(raw);
    }

    bucket.total++;
    if (u.is_verified) bucket.verified++;
    if (u.kelas) bucket.withKelas++;
    if (u.instagram) bucket.withInstagram++;
    if (isOspekReady(u)) bucket.ospekReady++;
  }

  // Kelas dihitung per prodi di lintasan kedua supaya bucket-nya sudah ada.
  const classMap = new Map<string, Map<string, KelasBucket>>();
  for (const u of users) {
    if (!u.kelas) continue;
    const key = prodiNameOf(u) ?? NONE;
    if (!classMap.has(key)) classMap.set(key, new Map());
    const inner = classMap.get(key)!;
    const b =
      inner.get(u.kelas) ?? { kelas: u.kelas, members: 0, verified: 0, ospekReady: 0 };
    b.members++;
    if (u.is_verified) b.verified++;
    if (isOspekReady(u)) b.ospekReady++;
    inner.set(u.kelas, b);
  }
  for (const [key, inner] of classMap) {
    const bucket = map.get(key);
    if (bucket) bucket.classes = [...inner.values()].sort((a, b) => a.kelas.localeCompare(b.kelas));
  }

  return [...map.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

export type KelasRow = {
  kelas: string;
  /** Prodi dari prefix kelas — sumber yang benar, karena prefix itu paten. */
  prodiFromPrefix: string | null;
  /**
   * Prodi anggotanya, sudah dibawa ke nama resmi. Beda dari atas = data tidak
   * konsisten; dibandingkan setelah dinormalkan supaya beda ejaan (mis. "Teknik
   * Informasi") tidak dilaporkan sebagai bentrok, karena itu bukan bentrok.
   */
  prodiFromMembers: string[];
  members: number;
  verified: number;
  ospekReady: number;
  validFormat: boolean;
  spreadsheetId: string | null;
};

export async function loadKelasRows(users: DirectoryUser[]): Promise<KelasRow[]> {
  const map = new Map<string, KelasRow>();

  const ensure = (kelas: string): KelasRow => {
    let row = map.get(kelas);
    if (!row) {
      row = {
        kelas,
        prodiFromPrefix: prodiForKelas(kelas),
        prodiFromMembers: [],
        members: 0,
        verified: 0,
        ospekReady: 0,
        validFormat: isValidKelas(kelas),
        spreadsheetId: null,
      };
      map.set(kelas, row);
    }
    return row;
  };

  for (const u of users) {
    if (!u.kelas) continue;
    const row = ensure(u.kelas);
    row.members++;
    if (u.is_verified) row.verified++;
    if (isOspekReady(u)) row.ospekReady++;
    const p = prodiNameOf(u);
    if (p && !row.prodiFromMembers.includes(p)) row.prodiFromMembers.push(p);
  }

  /*
    Kelas juga bisa ada di `ospek_sheets` tanpa satu pun anggota di `users` —
    spreadsheet-nya sudah didaftarkan sebelum mahasiswanya masuk. Kelas seperti
    itu tetap ditampilkan (anggota 0), karena kalau disembunyikan admin tidak
    punya cara melihat bahwa sheet-nya sudah ada.
  */
  const { data: sheets } = await supabaseAdmin.from("ospek_sheets").select("kelas, spreadsheet_id");
  for (const s of sheets ?? []) {
    if (!s.kelas) continue;
    ensure(s.kelas).spreadsheetId = s.spreadsheet_id ?? null;
  }

  return [...map.values()].sort((a, b) => a.kelas.localeCompare(b.kelas));
}
