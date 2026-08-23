import type { ResourceConfig } from "./types";

/** Tracker tugas. `tasks.user_id` menyimpan Discord ID, bukan users.id. */
export const tasksResource: ResourceConfig = {
  key: "tasks",
  label: "Tugas",
  group: "kampus",
  table: "tasks",
  primaryKey: "id",
  ownerKey: "discord",
  ownerColumn: "user_id",
  listColumns: [
    { name: "title", label: "Judul", truncate: 36 },
    { name: "course", label: "Mata kuliah", truncate: 24 },
    { name: "deadline", label: "Deadline", render: "date" },
    { name: "category", label: "Kategori" },
    { name: "status", label: "Status" },
    { name: "is_urgent", label: "Urgen", render: "boolean" },
    { name: "created_at", label: "Dibuat", render: "datetime" },
  ],
  searchColumns: ["title", "course", "notes"],
  defaultSort: { column: "deadline", ascending: false },
  fields: [
    {
      name: "user_id",
      label: "Discord ID pemilik",
      type: "text",
      required: true,
      help: "Discord ID, bukan users.id — tracker memfilter dengan kolom ini.",
    },
    { name: "title", label: "Judul", type: "text", required: true },
    { name: "course", label: "Mata kuliah", type: "text", required: true },
    { name: "deadline", label: "Deadline", type: "date", required: true },
    { name: "category", label: "Kategori", type: "text", required: true },
    { name: "notes", label: "Catatan", type: "textarea" },
    {
      name: "status",
      label: "Status",
      type: "select",
      defaultValue: "todo",
      options: [
        { value: "todo", label: "todo" },
        { value: "completed", label: "completed" },
      ],
    },
    { name: "is_urgent", label: "Urgen", type: "boolean" },
  ],
  can: { create: true, update: true, delete: true },
};
