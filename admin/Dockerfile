# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Panel admin — app Next.js sendiri, image sendiri.
#
# Sengaja tidak memakai stage `base` dari Dockerfile web utama: di sana ada
# Python + venv karena route ig-profile-pic memanggil script Python saat runtime.
# Panel ini tidak memanggil apa pun di luar Node, jadi node:20-slim saja.
#
# Build context-nya ./admin (lihat docker-compose.yml), jadi `.dockerignore` di
# root repo TIDAK berlaku di sini — yang dipakai adalah admin/.dockerignore.
# ---------------------------------------------------------------------------
FROM node:20-bookworm-slim

WORKDIR /app

# Lapisan dependensi dipisah dari kode supaya `docker compose build` berikutnya
# tidak mengunduh ulang npm setiap kali ada satu baris TSX yang berubah.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Variabel NEXT_PUBLIC_* DITANAM PERMANEN ke hasil build, bukan dibaca saat
# runtime — jadi `env_file` di docker-compose TIDAK berpengaruh untuk dua ini.
# Kalau kosong, lib/supabase-auth.ts jatuh ke placeholder dan login SELALU gagal
# tanpa pesan yang jelas.
#
# Anon key memang dirancang publik (ditahan RLS) sehingga wajar tertanam di layer
# image. SUPABASE_SERVICE_ROLE_KEY sebaliknya TIDAK BOLEH jadi build arg: ia
# melewati RLS sepenuhnya dan hanya dibaca saat runtime lewat env_file, supaya
# tidak pernah masuk layer image yang bisa dibaca `docker history`.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY

RUN npm run build

# `next start` default-nya 3000. Tidak bentrok dengan tellmeu-web karena ini
# container terpisah; keduanya hanya ditemukan Caddy lewat nama container.
EXPOSE 3000

CMD ["npm", "run", "start"]
