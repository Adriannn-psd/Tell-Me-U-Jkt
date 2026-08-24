-- Foto mutualan yang dihapus pemiliknya DARI SPREADSHEET.
--
-- Jalankan sekali di Supabase SQL Editor, bersama sql/ospek_user_sheets.sql.
--
-- Kenapa tabel terpisah, bukan menghapus ospek_scans.photo_url: harus ada tombol
-- "Pulihkan". Begitu URL fotonya dibuang, satu-satunya arti "pulihkan" adalah foto
-- ulang — dan mutualannya sendiri ikut hilang padahal kejadiannya nyata. Di sini
-- fotonya tetap utuh di server, cuma tidak ditampilkan.
--
-- Penandanya PER-ORANG (scan_id + discord_id), karena satu scan dimiliki dua orang
-- dengan spreadsheet masing-masing: A menghapus barisnya di sheet A tidak boleh
-- menghilangkan foto itu dari galeri B.
--
-- scan_id sengaja text, bukan uuid dengan foreign key ke ospek_scans. Tipe kolom id
-- di ospek_scans tidak dideklarasikan di mana pun di repo ini, dan §6.5 docs/FITUR.md
-- mencatat satu fitur yang pernah hilang diam-diam justru karena text dipaksa masuk
-- kolom uuid. Barisnya dibersihkan dari kode (DELETE /api/ospek/scan/[id]), bukan
-- oleh cascade.
create table if not exists public.ospek_photo_hidden (
  id uuid primary key default gen_random_uuid(),
  scan_id text not null,
  discord_id text not null,
  -- Spreadsheet yang barisnya hilang — untuk menelusuri asal penandaan ini.
  spreadsheet_id text,
  hidden_at timestamptz not null default now(),
  unique (scan_id, discord_id)
);

create index if not exists ospek_photo_hidden_discord_id_idx
  on public.ospek_photo_hidden (discord_id);

-- Sama seperti ospek_user_sheets: web memakai service role key (lib/supabase.ts)
-- yang melewati RLS, jadi RLS dinyalakan tanpa policy supaya anon key di browser
-- tidak bisa membaca apa pun dari tabel ini.
alter table public.ospek_photo_hidden enable row level security;
