# Deploy VPS

Dua compose project terpisah di VPS ini:

| Project | Lokasi | Isi |
| --- | --- | --- |
| `tellmeu` | root repo | `tellmeu-web` (Next.js) + `tellmeu-admin` (panel admin) + `radar-scraper-daemon` |
| `proxy` | `deploy/proxy` | `caddy-proxy` — terminasi TLS untuk semua domain |

Keduanya bertemu di network Docker eksternal bernama `edge`. Caddy menemukan
upstream lewat **nama container** (`tellmeu-web`, `9router`), jadi app bisa
di-rebuild kapan saja tanpa menyentuh sertifikat, dan sebaliknya.

## Kenapa dipisah

Sebelumnya `caddy` ikut di compose repo ini. Efeknya: setiap
`docker compose up -d --build` untuk memperbarui web ikut merestart proxy, yang
berarti domain lain di VPS (mis. 9router) ikut down. Port 80/443 juga jadi milik
project app, sehingga app tidak bisa dimatikan tanpa mematikan TLS semua domain.

## Domain yang dilayani

Lihat [proxy/Caddyfile](proxy/Caddyfile):

- `tellmeujkt.web.id` → `tellmeu-web:3000`
- `imin.tellmeujkt.web.id` → `tellmeu-admin:3000` (di balik `basic_auth`, lihat bawah)
- `adptr.my.id` → `9router:20128`

Menambah domain baru = tambah blok di `Caddyfile`, pastikan container tujuan ada
di network `edge`, lalu reload (lihat bawah). Tidak perlu restart apa pun.

## Perintah operasional

Perintah proxy memakai path absolut ke compose file-nya, jadi bisa dijalankan
dari direktori mana pun. Compose menentukan project directory dari lokasi file
`-f` (bukan cwd), dan nama project sudah dipatok `proxy` di dalam file itu.

Update aplikasi — harus dari root repo karena build context-nya relatif
(proxy tidak tersentuh):

```bash
cd /opt/tellmeu && docker compose up -d --build
```

Reload konfigurasi Caddy setelah mengubah `Caddyfile` (tanpa downtime). Cukup
`reload` walau file-nya baru datang dari `git pull`, karena yang di-mount adalah
direktorinya — lihat komentar di [proxy/docker-compose.yml](proxy/docker-compose.yml):

```bash
docker compose -f /opt/tellmeu/deploy/proxy/docker-compose.yml exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Restart proxy (hanya kalau compose file proxy-nya berubah):

```bash
docker compose -f /opt/tellmeu/deploy/proxy/docker-compose.yml up -d
```

Log proxy, termasuk error penerbitan sertifikat:

```bash
docker compose -f /opt/tellmeu/deploy/proxy/docker-compose.yml logs --tail=80 caddy
```

## Panel admin (`imin.tellmeujkt.web.id`)

Dua kunci berlapis, dan urutan ini penting: `basic_auth` di Caddy adalah kunci
**luar** — tanpa lolos, permintaan tidak pernah sampai ke Next.js, jadi halaman
login tidak terlihat, Server Action tidak bisa di-POST langsung, dan rate limit
Supabase Auth tidak terkuras percobaan orang lain. Kunci **dalam** adalah
Supabase Auth + allowlist tabel `admin_users` di
[admin/lib/dal.ts](../admin/lib/dal.ts).

Nama subdomain-nya **bukan** pengaman. Setiap sertifikat yang diterbitkan Caddy
diumumkan ke Certificate Transparency log, jadi `imin.` bisa ditemukan siapa pun
di crt.sh beberapa menit setelah dipakai. Yang menahan hanya dua kunci di atas.

Prasyarat sekali saja:

1. Record DNS **A** `imin.tellmeujkt.web.id` → IP VPS. Caddy tidak bisa
   menerbitkan sertifikat sebelum ini resolve; `caddy reload` akan gagal
   berulang di log.

2. Dua key tambahan di `/opt/tellmeu/.env`. `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   wajib ada **sebelum** build karena ditanam permanen ke hasil build Next.js —
   `env_file` tidak akan pernah mengisinya (lihat komentar di
   [admin/Dockerfile](../admin/Dockerfile)). `SUPABASE_SERVICE_ROLE_KEY` dan
   `CLOUDINARY_*` sudah dipakai web utama, jadi biasanya sudah ada.

3. Hash password `basic_auth` di `/opt/tellmeu/deploy/proxy/.env` (tidak masuk
   git — repo ini publik dan bcrypt yang terbit bisa di-brute-force offline):

   ```bash
   docker run --rm caddy:2-alpine caddy hash-password --plaintext 'PASSWORD-ANDA'
   ```

   Simpan hasilnya sebagai `ADMIN_BASIC_AUTH_HASH=...`, tanpa tanda kutip.
   Compose membacanya dengan `format: raw` supaya `$` di dalam hash tidak
   diperlakukan sebagai nama variabel — tanpa itu hash-nya terpotong diam-diam
   dan password yang benar selalu ditolak. Kalau file ini tidak ada, Caddy tetap
   start dan domain lain tetap hidup — Caddyfile memakai hash buangan sebagai
   default, jadi panelnya cuma terkunci total.

Deploy:

```bash
cd /opt/tellmeu && git pull && docker compose up -d --build tellmeu-admin
```

Cek dari dalam network `edge` dulu, sebelum menyentuh DNS/TLS:

```bash
docker compose -f /opt/tellmeu/deploy/proxy/docker-compose.yml exec caddy wget -qO- http://tellmeu-admin:3000/login
```

Baru reload Caddy (butuh `up -d` sekali kalau `env_file` proxy baru dibuat —
`reload` tidak membaca ulang env container):

```bash
docker compose -f /opt/tellmeu/deploy/proxy/docker-compose.yml up -d
```

## Migrasi dari susunan lama (sekali saja)

Kondisi awal: `caddy-proxy` masih milik project `tellmeu`, container `9router`
masih di network `bridge` default.

1. Buat network bersama:

   ```bash
   docker network create edge
   ```

2. Ambil perubahan repo:

   ```bash
   cd /opt/tellmeu && git pull
   ```

3. Turunkan Caddy lama supaya port 80/443 bebas:

   ```bash
   docker compose stop caddy && docker compose rm -f caddy
   ```

4. Sambungkan `tellmeu-web` dan `9router` ke `edge`:

   ```bash
   docker compose up -d
   ```

   ```bash
   docker network connect edge 9router
   ```

5. Nyalakan proxy baru:

   ```bash
   docker compose -f deploy/proxy/docker-compose.yml up -d
   ```

6. Verifikasi kedua domain:

   ```bash
   curl -I https://tellmeujkt.web.id && curl -I https://adptr.my.id
   ```

Sertifikat lama tersimpan di volume `tellmeu_caddy_data` dan **tidak** dipakai
project baru — Caddy menerbitkan ulang otomatis saat start pertama. Untuk dua
domain ini rate limit Let's Encrypt tidak jadi masalah. Volume lama boleh dibuang
setelah HTTPS terbukti jalan:

```bash
docker volume rm tellmeu_caddy_data tellmeu_caddy_config
```

## Catatan 9router

Container `9router` dijalankan di luar repo ini (`docker run`, bukan compose),
sehingga `docker network connect edge 9router` **hilang setiap container itu
di-recreate** (mis. update image). Selama belum punya compose file sendiri,
ulangi perintah tersebut setiap habis recreate.

Port `20128` masih dipublikasikan ke `0.0.0.0`, artinya API-nya bisa diakses
langsung lewat IP tanpa HTTPS. Setelah `adptr.my.id` jalan, jalankan ulang
container dengan `-p 127.0.0.1:20128:20128`; akses via Caddy tetap hidup karena
lewat network `edge`, bukan port host. Perlu dicatat: `ufw deny 20128` tidak
memblokir port publikasi Docker — Docker menulis aturannya sendiri di chain
`DOCKER-USER`.
