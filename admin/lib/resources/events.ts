import type { ResourceConfig } from "./types";

/**
 * Acara kalender.
 *
 * `user_prodi` dan `user_kelas` di-denormalisasi saat acara dibuat, dan itulah
 * yang dipakai filter visibility di `app/api/events/route.ts` (`and(visibility.
 * eq.Seprodi,user_prodi.eq.…)`). Mengubah `visibility` tanpa memperbaiki dua
 * kolom itu membuat acara hilang dari kalender orang, bukan sekadar berubah
 * jangkauannya — makanya ketiganya berurutan di form dengan `help` yang jelas.
 */
export const eventsResource: ResourceConfig = {
  key: "events",
  label: "Acara kalender",
  group: "kampus",
  table: "events",
  primaryKey: "id",
  ownerKey: "discord",
  ownerColumn: "user_discord_id",
  listColumns: [
    { name: "title", label: "Judul", truncate: 40 },
    { name: "date", label: "Tanggal", render: "date" },
    { name: "time", label: "Jam" },
    { name: "location", label: "Lokasi", truncate: 28 },
    { name: "visibility", label: "Jangkauan" },
    { name: "user_prodi", label: "Prodi" },
    { name: "user_kelas", label: "Kelas" },
    { name: "created_at", label: "Dibuat", render: "datetime" },
  ],
  searchColumns: ["title", "location"],
  defaultSort: { column: "date", ascending: false },
  fields: [
    { name: "title", label: "Judul", type: "text", required: true },
    { name: "date", label: "Tanggal", type: "date", required: true },
    { name: "time", label: "Jam", type: "text", required: true, help: "Format bebas, mis. 13:00" },
    { name: "location", label: "Lokasi", type: "text", required: true },
    {
      name: "visibility",
      label: "Jangkauan",
      type: "select",
      required: true,
      options: [
        { value: "Semua", label: "Semua" },
        { value: "Seprodi", label: "Seprodi" },
        { value: "Sekelas", label: "Sekelas" },
      ],
      help: "Seprodi & Sekelas dicocokkan ke dua kolom di bawah, bukan ke data user terkini.",
    },
    {
      name: "user_discord_id",
      label: "Discord ID pembuat",
      type: "text",
      help: "Pemilik acara. Selalu Discord ID, bukan users.id.",
    },
    {
      name: "user_prodi",
      label: "Prodi pembuat",
      type: "text",
      help: "Wajib terisi kalau jangkauannya Seprodi — filternya membandingkan kolom ini.",
    },
    {
      name: "user_kelas",
      label: "Kelas pembuat",
      type: "text",
      help: "Wajib terisi kalau jangkauannya Sekelas.",
    },
  ],
  can: { create: true, update: true, delete: true },
};
