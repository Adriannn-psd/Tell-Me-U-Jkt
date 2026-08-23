-- Migrasi web admin Tell Me U Jkt — jalankan sekali di SQL Editor Supabase.
--
-- Dua tabel ini satu-satunya perubahan skema yang dibutuhkan web admin. Tabel
-- aplikasi (users, posts, dokumentasi_*, …) tidak disentuh.

-- ---------------------------------------------------------------------------
-- 1. Allowlist: siapa yang boleh masuk web admin.
--
-- id-nya = auth.users.id dari Supabase Auth. Punya akun Supabase Auth SAJA tidak
-- cukup — harus ada barisnya di sini dengan is_active = true.
-- ---------------------------------------------------------------------------
create table if not exists public.admin_users (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  name       text,
  role       text not null default 'moderator'
             check (role in ('superadmin','admin','moderator')),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- Lapis kedua. Gerbang sebenarnya adalah requireAdmin() di admin/lib/dal.ts,
-- tapi tanpa RLS ini siapa pun yang login dengan anon key bisa membaca (atau
-- menulis) daftar allowlist langsung dari browser. Service role tetap lewat.
alter table public.admin_users enable row level security;

drop policy if exists "admin_users_self_read" on public.admin_users;
create policy "admin_users_self_read" on public.admin_users
  for select using (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- 2. Jejak audit.
--
-- Semua tulisan admin memakai service role, jadi di sisi Postgres tidak ada
-- identitas user sama sekali. Tabel ini satu-satunya cara menelusuri siapa
-- mengubah/menghapus apa.
-- ---------------------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id          bigserial primary key,
  admin_id    uuid references public.admin_users(id) on delete set null,
  admin_email text,
  action      text not null,   -- 'create' | 'update' | 'delete' | nama aksi khusus
  resource    text not null,   -- key resource, mis. 'posts'
  record_id   text,            -- primary key baris (text: ada yang bukan uuid)
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists admin_audit_log_created_idx
  on public.admin_audit_log (created_at desc);

-- Tanpa policy = tertutup untuk anon/authenticated. Hanya service role yang
-- boleh menulis dan membacanya.
alter table public.admin_audit_log enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Admin pertama — dibuat manual, TIDAK ada halaman signup.
--
--   a. Supabase Dashboard → Authentication → Users → Add user
--      (email + password, centang "Auto Confirm User")
--   b. Salin UUID user itu, lalu jalankan:
--
--      insert into public.admin_users (id, email, name, role)
--      values ('<uuid-dari-langkah-a>', '<email>', '<nama>', 'superadmin');
--
-- Admin berikutnya diundang dari halaman /admin-users (superadmin saja).
-- ---------------------------------------------------------------------------
