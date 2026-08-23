import type { AdminRole } from "@/lib/dal";

/** Kolom yang tampil di tabel list. */
export type Column = {
  name: string;
  label: string;
  /** Cara merender nilainya. Default "text". */
  render?: "text" | "boolean" | "datetime" | "date" | "tags" | "image" | "url" | "code";
  /** Kolom ini bisa diklik untuk mengurutkan. Default true. */
  sortable?: boolean;
  /** Potong teks panjang di sekian karakter. */
  truncate?: number;
};

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "boolean"
  | "date"
  | "datetime"
  | "select"
  | "tags"
  | "image-url"
  | "readonly"
  | "json";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  required?: boolean;
  help?: string;
  /** Hanya bisa diisi saat create, terkunci saat edit (mis. original_link radar). */
  lockOnEdit?: boolean;
  /** Nilai default saat form create. */
  defaultValue?: string | number | boolean;
};

export type ResourceGroup = "pengguna" | "konten" | "dokumentasi" | "kampus";

export type ResourceConfig = {
  /** Segmen URL, mis. "posts" → /posts. */
  key: string;
  label: string;
  group: ResourceGroup;
  /** Nama tabel Supabase. TIDAK pernah datang dari input pengguna. */
  table: string;
  /** "id" untuk sebagian besar tabel, tapi ada yang "no_reg"/"username"/"kelas". */
  primaryKey: string;
  /**
   * Kolom pemilik + kunci apa yang dipakainya.
   *
   * Ini bukan detail kosmetik: kolom bernama `user_id` di repo ini bisa berisi
   * Discord ID (tasks, post_likes, post_comments, ospek_scans) atau UUID
   * `users.id` (posts, dokumentasi_*, notifications). Tanpa penanda eksplisit,
   * layer tampilan akan resolve nama pemilik ke tabel yang salah dan diam-diam
   * menampilkan "—" atau, lebih buruk, orang lain.
   */
  ownerKey?: "uuid" | "discord";
  ownerColumn?: string;
  listColumns: Column[];
  /** Kolom untuk pencarian .ilike. Kosong = kotak cari disembunyikan. */
  searchColumns: string[];
  defaultSort: { column: string; ascending: boolean };
  fields: Field[];
  can: { create: boolean; update: boolean; delete: boolean };
  /** Hak minimum untuk membuka & mengubah resource ini. Default "moderator". */
  minRole?: AdminRole;
  /** Banner peringatan merah di atas list & form. */
  warning?: string;
  /** Penjelasan singkat di bawah judul halaman. */
  description?: string;
};
