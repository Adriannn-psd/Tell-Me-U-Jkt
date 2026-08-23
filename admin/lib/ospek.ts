import "server-only";

import { fetchAll, loadDirectory, displayNameOf, NONE } from "./people";
import type { DirectoryUser } from "./people";
import { prodiForKelas } from "./kelas";

/**
 * Foto mutualan ospek dari sudut pandang admin.
 *
 * Bedanya dengan papan di web utama cuma satu, tapi menentukan: di sana
 * `app/api/ospek/board/[kelas]/route.ts` hanya mengembalikan scan yang pemirsanya
 * ikut terlibat, jadi tidak ada satu pun halaman di web utama yang bisa
 * memperlihatkan seluruh foto satu kelas. Di sini seluruh baris `ospek_scans`
 * ditarik sekali, lalu dikelompokkan di memori.
 *
 * Satu foto bisa muncul di DUA folder — kelas pemindai dan kelas yang dipindai —
 * dan itu memang yang diinginkan. Mutualan selalu melibatkan dua orang; kalau
 * foto hanya dimasukkan ke salah satu kelas, folder kelas yang lain berbohong
 * tentang jumlah mutualan anggotanya. Web utama pun mengelompokkan dari kedua
 * arah: papan yang dilihat mahasiswa berisi kelas *lawan*-nya, jadi satu scan
 * memang sudah tampil di dua papan berbeda tergantung siapa yang membuka.
 *
 * Foto yang kedua pihaknya belum punya kelas jatuh ke bucket `NONE` — bukan
 * dibuang. Dibuang berarti jumlah foto seluruh folder tidak akan pernah sama
 * dengan jumlah baris di tabel, dan tidak ada yang bisa menemukan foto itu lagi.
 */

export type ScanRow = {
  id: string;
  scanner_id: string | null;
  scanned_id: string | null;
  photo_url: string | null;
  created_at: string | null;
};

export type ScanParty = {
  /** Discord ID apa adanya — satu-satunya kolom yang pasti ada di `ospek_scans`. */
  discordId: string | null;
  /** `users.id`, `null` kalau akunnya sudah dihapus tapi scan-nya tertinggal. */
  userId: string | null;
  name: string;
  username: string | null;
  instagram: string | null;
  avatarUrl: string | null;
  kelas: string | null;
  prodi: string | null;
  /** `false` = orangnya tidak ada di tabel `users` lagi. */
  known: boolean;
};

export type OspekPhoto = {
  id: string;
  photoUrl: string | null;
  createdAt: string | null;
  scanner: ScanParty;
  scanned: ScanParty;
  /** Kunci folder tempat foto ini muncul; `NONE` kalau dua-duanya tanpa kelas. */
  folders: string[];
};

function partyOf(
  discordId: string | null,
  byDiscord: Map<string, DirectoryUser>
): ScanParty {
  const u = discordId ? byDiscord.get(discordId) : undefined;

  if (!u) {
    return {
      discordId,
      userId: null,
      // Discord ID mentah, bukan "—": tanpa itu baris ini jadi tidak bisa
      // ditelusuri sama sekali kalau akunnya sudah hilang.
      name: discordId ?? "(tanpa data)",
      username: null,
      instagram: null,
      avatarUrl: null,
      kelas: null,
      prodi: null,
      known: false,
    };
  }

  return {
    discordId,
    userId: u.id,
    name: displayNameOf(u),
    username: u.username,
    instagram: u.instagram,
    avatarUrl: u.avatar_url,
    kelas: u.kelas,
    prodi: u.prodi,
    known: true,
  };
}

export async function loadOspekPhotos(): Promise<{
  photos: OspekPhoto[];
  truncated: boolean;
  error: string | null;
}> {
  const [dir, scans] = await Promise.all([
    loadDirectory(),
    // Diurutkan `id` untuk paginasinya (kunci unik, jadi tidak ada baris yang
    // terlewat atau terhitung dua kali antar halaman); urutan tampilnya diatur
    // di bawah pakai `created_at`.
    fetchAll<ScanRow>("ospek_scans", "id, scanner_id, scanned_id, photo_url, created_at", "id"),
  ]);

  const byDiscord = new Map<string, DirectoryUser>();
  for (const u of dir.rows) {
    if (u.discord_id) byDiscord.set(u.discord_id, u);
  }

  const photos: OspekPhoto[] = scans.rows.map((s) => {
    const scanner = partyOf(s.scanner_id, byDiscord);
    const scanned = partyOf(s.scanned_id, byDiscord);

    const folders = [...new Set([scanner.kelas, scanned.kelas].filter(Boolean) as string[])];

    return {
      id: s.id,
      photoUrl: s.photo_url,
      createdAt: s.created_at,
      scanner,
      scanned,
      folders: folders.length > 0 ? folders : [NONE],
    };
  });

  photos.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return {
    photos,
    truncated: dir.truncated || scans.truncated,
    error: dir.error ?? scans.error,
  };
}

export type OspekFolder = {
  /** Nama kelas, atau `NONE` untuk bucket tanpa kelas. */
  key: string;
  /** Segmen URL — sudah aman dipakai di path. */
  slug: string;
  label: string;
  prodi: string | null;
  photos: number;
  /** Foto yang tidak punya `photo_url`; barisnya ada, gambarnya tidak. */
  withoutImage: number;
  /** Orang unik yang muncul di folder ini, dari kedua sisi. */
  people: number;
  /** Foto yang kedua pihaknya anggota kelas ini. */
  internal: number;
  /** Foto terbaru — dipakai mengurutkan folder dan sebagai keterangan. */
  latest: string | null;
  /** URL foto pertama yang ada, untuk sampul kartu folder. */
  cover: string | null;
};

export function groupPhotosByKelas(photos: OspekPhoto[]): OspekFolder[] {
  const map = new Map<string, OspekFolder>();
  const peopleOf = new Map<string, Set<string>>();

  for (const p of photos) {
    for (const key of p.folders) {
      let folder = map.get(key);
      if (!folder) {
        folder = {
          key,
          slug: key === NONE ? NONE : encodeURIComponent(key),
          label: key === NONE ? "Tanpa kelas" : key,
          prodi: key === NONE ? null : prodiForKelas(key),
          photos: 0,
          withoutImage: 0,
          people: 0,
          internal: 0,
          latest: null,
          cover: null,
        };
        map.set(key, folder);
        peopleOf.set(key, new Set());
      }

      folder.photos++;
      if (!p.photoUrl) folder.withoutImage++;
      if (p.photoUrl && !folder.cover) folder.cover = p.photoUrl;
      if (p.createdAt && (!folder.latest || p.createdAt > folder.latest)) {
        folder.latest = p.createdAt;
      }
      if (key !== NONE && p.scanner.kelas === key && p.scanned.kelas === key) {
        folder.internal++;
      }

      const set = peopleOf.get(key)!;
      for (const party of [p.scanner, p.scanned]) {
        if (party.discordId) set.add(party.discordId);
      }
    }
  }

  for (const [key, set] of peopleOf) {
    const folder = map.get(key);
    if (folder) folder.people = set.size;
  }

  /*
    Bucket "Tanpa kelas" selalu terakhir walau fotonya banyak: ia bukan kelas,
    jadi menaruhnya di antara kelas-kelas asli membuat urutannya terbaca seperti
    ada kelas bernama begitu.
  */
  return [...map.values()].sort((a, b) => {
    if ((a.key === NONE) !== (b.key === NONE)) return a.key === NONE ? 1 : -1;
    return b.photos - a.photos || a.label.localeCompare(b.label);
  });
}

/** Foto satu folder, urutannya sama dengan `loadOspekPhotos()` (terbaru dulu). */
export function photosInFolder(photos: OspekPhoto[], key: string): OspekPhoto[] {
  return photos.filter((p) => p.folders.includes(key));
}
