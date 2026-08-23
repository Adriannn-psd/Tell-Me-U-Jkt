/**
 * Salinan `lib/kelas.ts` web utama.
 *
 * Sengaja disalin, bukan diimpor: `admin/` adalah app Next.js sendiri dengan
 * `node_modules` dan `tsconfig` sendiri, jadi `@/lib/kelas` di sini menunjuk ke
 * berkas ini — bukan ke web utama. Kalau format kelas berubah di sana, berkas ini
 * harus ikut diubah; itu harga yang dibayar supaya kedua app bisa di-build dan
 * di-deploy terpisah.
 *
 * Yang ditambahkan di salinan ini: BOT_ROLE_TO_PRODI, karena panel admin membaca
 * `maba_roles.role_name` (ditulis bot Discord) yang web utama cuma pakai sekali
 * saat login.
 */

/** Nama prodi resmi → prefix kelas. */
export const PRODI_CLASS_PREFIX: Record<string, string> = {
  "Desain Komunikasi Visual": "JS1DKV",
  "Sistem Informasi": "JS1SI",
  "Teknologi Informasi": "JS1TI",
  Informatika: "JS1IF",
  "Teknik Telekomunikasi": "JS1TT",
};

export const PREFIX_TO_PRODI: Record<string, string> = Object.fromEntries(
  Object.entries(PRODI_CLASS_PREFIX).map(([prodi, prefix]) => [prefix, prodi])
);

/** Nama role yang benar-benar ditulis bot ke `maba_roles.role_name`. */
export const BOT_ROLE_TO_PRODI: Record<string, string> = {
  DKV: "Desain Komunikasi Visual",
  TI: "Teknologi Informasi",
  TEKINFO: "Teknologi Informasi",
  INFOR: "Informatika",
  SISFOR: "Sistem Informasi",
  TEKTEL: "Teknik Telekomunikasi",
};

export const KELAS_YEARS = ["23", "24", "25", "26"] as const;
export const KELAS_MIDDLE = "REG";
export const KELAS_TAIL_MAX_LENGTH = 10;

const PREFIX_ALTERNATION = Object.values(PRODI_CLASS_PREFIX)
  .map((p) => p.replace(/^JS1/, ""))
  .join("|");

export const KELAS_PATTERN = new RegExp(
  `^JS1(?:${PREFIX_ALTERNATION})-(?:${KELAS_YEARS.join("|")})-${KELAS_MIDDLE}-[A-Z0-9]{1,${KELAS_TAIL_MAX_LENGTH}}$`
);

/**
 * Prodi → prefix kelas. `null` kalau prodi tidak dikenal.
 *
 * Nilai `null` bukan sekadar detail: user dengan prodi yang tidak dikenal tidak
 * bisa mendapat kelas sama sekali, jadi panel admin menandainya sebagai anomali,
 * bukan menyembunyikannya.
 */
export function prefixForProdi(prodi?: string | null): string | null {
  if (!prodi) return null;

  const exact = PRODI_CLASS_PREFIX[prodi];
  if (exact) return exact;

  const p = prodi.toLowerCase();
  if (p.includes("sistem informasi")) return "JS1SI";
  if (p.includes("teknologi informasi")) return "JS1TI";
  /*
    "Teknik Informasi" adalah nama lain untuk Teknologi Informasi, bukan prodi
    keenam — dan ada baris `users` yang benar-benar memakainya. Tanpa baris ini
    `prefixForProdi()` mengembalikan null untuk mereka, dan `POST /api/user/kelas`
    di web utama menjawab "Prodi kamu belum terdeteksi, verifikasi SKL dulu"
    kepada orang yang sudah terverifikasi — jalan buntu yang tidak bisa dia
    keluar sendiri.

    Ditaruh sebelum pemeriksaan "informatika" bukan karena bentrok (kata
    "informatika" tidak mengandung "informasi"), tapi supaya kedua ejaan
    Teknologi Informasi terbaca berdampingan.
  */
  if (p.includes("teknik informasi")) return "JS1TI";
  if (p.includes("informatika")) return "JS1IF";
  if (p.includes("komunikasi visual") || p.includes("dkv")) return "JS1DKV";
  if (p.includes("telekomunikasi")) return "JS1TT";
  return null;
}

/**
 * Ejaan apa pun → nama prodi resmi. `null` kalau tidak dikenali sama sekali.
 *
 * Dibangun di atas `prefixForProdi()` supaya cuma ada satu daftar aturan: kalau
 * sebuah ejaan cukup dikenal untuk menentukan prefix kelas, ia juga cukup
 * dikenal untuk dinamai. "Teknik Informasi" → "Teknologi Informasi".
 *
 * Panel admin memakai ini untuk mengelompokkan: dua ejaan prodi yang sama harus
 * jatuh ke satu bucket, kalau tidak `/prodi` melaporkan 5 mahasiswa sementara
 * kenyataannya 7, dan kelas JS1TI akan terlihat "bentrok prodi" padahal tidak.
 */
export function canonicalProdi(prodi?: string | null): string | null {
  const prefix = prefixForProdi(prodi);
  return prefix ? PREFIX_TO_PRODI[prefix] : null;
}

/** "JS1DKV-26-REG-01" → "JS1DKV". `null` kalau formatnya bukan kelas. */
export function prefixOfKelas(kelas?: string | null): string | null {
  if (!kelas) return null;
  const prefix = kelas.split("-")[0];
  return prefix && PREFIX_TO_PRODI[prefix] ? prefix : null;
}

/** "JS1DKV-26-REG-01" → "Desain Komunikasi Visual". */
export function prodiForKelas(kelas?: string | null): string | null {
  const prefix = prefixOfKelas(kelas);
  return prefix ? PREFIX_TO_PRODI[prefix] : null;
}

export function isValidKelas(kelas?: string | null): boolean {
  return !!kelas && KELAS_PATTERN.test(kelas);
}

/** "JS1DKV-26-REG-01" → { prefix, tahun, tengah, nomor }. */
export function partsOfKelas(kelas: string) {
  const [prefix, tahun, tengah, nomor] = kelas.split("-");
  return {
    prefix: prefix ?? "",
    tahun: tahun ?? "",
    tengah: tengah ?? "",
    nomor: nomor ?? "",
  };
}
