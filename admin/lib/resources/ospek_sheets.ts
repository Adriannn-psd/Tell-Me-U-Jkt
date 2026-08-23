import type { ResourceConfig } from "./types";

/**
 * Pemetaan kelas → spreadsheet ekspor mutualan ospek.
 *
 * `kelas` dipakai sebagai primary key karena itu yang dipakai kode web utama
 * untuk mencarinya (`.eq("kelas", kelas).single()` di
 * `app/api/ospek/scan/route.ts:60`) — satu kelas satu sheet.
 *
 * Kalau baris kelas tidak ada, `appendToSheet()` di web utama diam-diam berhenti
 * (bukan error): scan tetap tersimpan, hanya tidak ikut tercatat ke spreadsheet.
 */
export const ospekSheetsResource: ResourceConfig = {
  key: "ospek_sheets",
  label: "Spreadsheet ospek",
  group: "dokumentasi",
  table: "ospek_sheets",
  primaryKey: "kelas",
  listColumns: [
    { name: "kelas", label: "Kelas" },
    { name: "spreadsheet_id", label: "Spreadsheet ID", render: "code", truncate: 44 },
    { name: "created_at", label: "Dibuat", render: "datetime" },
  ],
  searchColumns: ["kelas", "spreadsheet_id"],
  defaultSort: { column: "kelas", ascending: true },
  fields: [
    { name: "kelas", label: "Kelas", type: "text", required: true, lockOnEdit: true },
    {
      name: "spreadsheet_id",
      label: "Spreadsheet ID",
      type: "text",
      required: true,
      help: "ID Google Sheets, bukan URL penuh. Sheet-nya harus punya tab 'Data Mutualan'.",
    },
  ],
  can: { create: true, update: true, delete: true },
};
