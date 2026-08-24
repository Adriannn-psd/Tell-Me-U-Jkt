-- Registry spreadsheet ekspor pribadi ospek.
--
-- Jalankan sekali di Supabase SQL Editor.
--
-- Kenapa perlu: sebelum tabel ini ada, satu-satunya jejak spreadsheet hasil
-- "Export ke Sheets" adalah berkasnya di Google Drive, dikenali dari NAMA-nya.
-- Akibatnya dua janji tombol itu tidak pernah ditepati:
--
--   1. GET /api/ospek/sheets cuma stub yang selalu menjawab url: null, jadi
--      tombolnya tidak pernah berubah jadi "Buka Sheet" — menekannya lagi
--      menulis ulang seluruh isi spreadsheet, bukan membukanya.
--   2. appendToSheet() di /api/ospek/scan mencari tabel ospek_sheets
--      (kelas -> spreadsheet_id). Tidak ada satu pun kode yang MENULIS tabel itu,
--      jadi foto baru tidak pernah otomatis masuk ke spreadsheet siapa pun.
--
-- value sengaja NOT NULL DEFAULT '' dan bukan NULL untuk tipe "gabungan": di
-- Postgres NULL tidak sama dengan NULL, jadi UNIQUE biasa akan membiarkan
-- (discord_id, 'gabungan', NULL) masuk berkali-kali.
create table if not exists public.ospek_user_sheets (
  id uuid primary key default gen_random_uuid(),
  discord_id text not null,
  type text not null check (type in ('gabungan', 'kelas', 'prodi')),
  value text not null default '',
  spreadsheet_id text not null,
  spreadsheet_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (discord_id, type, value)
);

create index if not exists ospek_user_sheets_discord_id_idx
  on public.ospek_user_sheets (discord_id);

-- Web utama memakai service role key (lib/supabase.ts) yang melewati RLS. RLS
-- dinyalakan tanpa satu pun policy supaya anon key di browser tidak bisa membaca
-- daftar spreadsheet orang lain.
alter table public.ospek_user_sheets enable row level security;
