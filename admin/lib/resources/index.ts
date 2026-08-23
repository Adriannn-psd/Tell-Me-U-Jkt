import type { ResourceConfig, ResourceGroup } from "./types";
import { eventsResource } from "./events";
import { tasksResource } from "./tasks";

/**
 * Registry resource generik.
 *
 * Ini juga daftar putih nama tabel. Server Action TIDAK pernah menerima nama
 * tabel dari FormData — ia menerima `resourceKey`, lalu tabelnya diambil dari
 * sini. Tanpa aturan itu, satu POST langsung ke endpoint action bisa menghapus
 * baris di tabel mana pun, termasuk `admin_users`.
 *
 * Konsekuensi kedua: tabel yang tidak terdaftar di sini tidak punya halaman.
 * `post_likes` sengaja tidak masuk — like karya tidak perlu diurus dari panel,
 * dan menghitung/menghapusnya satu-satu bukan pekerjaan admin.
 *
 * `ospek_sheets` juga sengaja tidak masuk. Barisnya cuma "kelas → ID spreadsheet"
 * yang ditulis sendiri oleh web utama saat sheet-nya dibuat; menyuntingnya dari
 * panel tidak pernah dibutuhkan, dan salah menulis ID justru membuat mutualan satu
 * kelas berhenti tercatat tanpa error. ID-nya tetap terlihat (read-only) di
 * halaman kelas, dan foto ospeknya diurus di `/foto-ospek`.
 */
const list: ResourceConfig[] = [
  eventsResource,
  tasksResource,
];

export const resources: Record<string, ResourceConfig> = Object.fromEntries(
  list.map((r) => [r.key, r])
);

export function getResource(key: string): ResourceConfig | null {
  return Object.prototype.hasOwnProperty.call(resources, key) ? resources[key] : null;
}

export const GROUP_LABEL: Record<ResourceGroup, string> = {
  pengguna: "Pengguna",
  konten: "Konten",
  dokumentasi: "Dokumentasi & Ospek",
  kampus: "Kampus",
};

const GROUP_ORDER: ResourceGroup[] = ["pengguna", "konten", "dokumentasi", "kampus"];

/**
 * Halaman yang ditulis tangan, bukan hasil mesin generik.
 *
 * Bentuknya tidak muat di `ResourceConfig` — `/prodi` dan `/kelas` bahkan bukan
 * tabel, keduanya hasil pengelompokan `users` di memori — tapi menunya harus
 * tetap muncul di grup yang sama supaya sidebar tidak bercerita separuh. Item
 * bespoke ditaruh di depan item generik grupnya karena inilah pintu masuk yang
 * dipakai sehari-hari.
 */
const BESPOKE: Partial<Record<ResourceGroup, { href: string; label: string }[]>> = {
  pengguna: [
    { href: "/users", label: "Pengguna" },
    { href: "/prodi", label: "Program studi" },
    { href: "/kelas", label: "Kelas" },
  ],
  dokumentasi: [{ href: "/foto-ospek", label: "Foto ospek" }],
};

/** Menu sidebar, dikelompokkan sama dengan grup skema. */
export function navGroups() {
  return GROUP_ORDER.map((group) => ({
    title: GROUP_LABEL[group],
    items: [
      ...(BESPOKE[group] ?? []),
      ...list
        .filter((r) => r.group === group)
        .map((r) => ({ href: `/${r.key}`, label: r.label })),
    ],
  })).filter((g) => g.items.length > 0);
}
