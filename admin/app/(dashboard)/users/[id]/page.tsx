import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { countRows } from "@/lib/counts";
import { displayNameOf, loadDirectory } from "@/lib/people";
import { prefixForProdi, prefixOfKelas, prodiForKelas, isValidKelas, canonicalProdi, BOT_ROLE_TO_PRODI } from "@/lib/kelas";
import { nf, fmtDateTime } from "@/lib/format";
import { StatRow } from "@/components/StatCard";
import { Badge, Card, DetailRow, Empty, Mono, Value, ExternalLink } from "@/components/ui";
import { UserAvatar, UserChip } from "@/components/UserChip";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

type FullUser = {
  id: string;
  discord_id: string | null;
  username: string | null;
  display_name: string | null;
  full_name: string | null;
  avatar_url: string | null;
  prodi: string | null;
  kelas: string | null;
  instagram: string | null;
  bio: string | null;
  skills: string[] | null;
  role_ids: string[] | null;
  is_verified: boolean | null;
  is_private: boolean | null;
  sync_discord: boolean | null;
  sync_kelas: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export default async function UserDetailPage({ params }: Props) {
  await requireAdmin();

  const { id } = await params;

  const { data: user, error } = await supabaseAdmin
    .from("users")
    .select(
      "id, discord_id, username, display_name, full_name, avatar_url, prodi, kelas, instagram, bio, skills, role_ids, is_verified, is_private, sync_discord, sync_kelas, created_at, updated_at"
    )
    .eq("id", id)
    .maybeSingle();

  if (error) console.error("[users] gagal memuat akun:", error.message);
  if (!user) notFound();

  const u = user as FullUser;
  const discord = u.discord_id;
  const username = u.username;

  /*
    Semua relasi ditarik sekali, paralel.

    Yang harus diperhatikan di sini: kunci pemiliknya tidak seragam. `posts`,
    `user_follows`, `notifications`, dan tabel dokumentasi memakai UUID
    `users.id`; `post_comments`, `post_likes`, `ospek_scans`, `tasks`, dan
    `events` memakai Discord ID. Salah pilih kunci tidak menghasilkan error —
    hanya angka nol yang terlihat masuk akal, dan itu jauh lebih berbahaya.
  */
  const [
    sklRow,
    mabaRow,
    profileRow,
    posts,
    scans,
    followers,
    following,
    followPending,
    notifs,
    unread,
    comments,
    likes,
    albums,
    media,
    tasks,
    events,
  ] = await Promise.all([
    discord || username
      ? supabaseAdmin
          .from("skl_registry")
          .select("no_reg, username, discord_id")
          .or(
            [
              discord ? `discord_id.eq.${discord}` : null,
              username ? `username.eq.${username}` : null,
            ]
              .filter(Boolean)
              .join(",")
          )
          .maybeSingle()
      : Promise.resolve({ data: null }),
    username
      ? supabaseAdmin
          .from("maba_roles")
          .select("username, role_name, full_name")
          .eq("username", username)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabaseAdmin.from("profiles").select("id, username, avatar_url, prodi").eq("id", u.id).maybeSingle(),
    supabaseAdmin
      .from("posts")
      .select("id, title, media_url, collab_status, created_at")
      .eq("user_id", u.id)
      .order("created_at", { ascending: false })
      .limit(10),
    discord
      ? supabaseAdmin
          .from("ospek_scans")
          .select("id, scanner_id, scanned_id, photo_url, created_at")
          .or(`scanner_id.eq.${discord},scanned_id.eq.${discord}`)
          .order("created_at", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
    supabaseAdmin.from("user_follows").select("follower_id, status").eq("following_id", u.id),
    supabaseAdmin.from("user_follows").select("following_id, status").eq("follower_id", u.id),
    countRows("user_follows", (q) => q.eq("following_id", u.id).eq("status", "pending")),
    supabaseAdmin
      .from("notifications")
      .select("id, type, actor_id, is_read, created_at")
      .eq("recipient_id", u.id)
      .order("created_at", { ascending: false })
      .limit(10),
    countRows("notifications", (q) => q.eq("recipient_id", u.id).eq("is_read", false)),
    discord ? countRows("post_comments", (q) => q.eq("user_id", discord)) : null,
    discord ? countRows("post_likes", (q) => q.eq("user_id", discord)) : null,
    countRows("dokumentasi_events", (q) => q.eq("user_id", u.id)),
    countRows("dokumentasi_media", (q) => q.eq("user_id", u.id)),
    discord ? countRows("tasks", (q) => q.eq("user_id", discord)) : null,
    discord
      ? supabaseAdmin
          .from("events")
          .select("id, title, date, visibility")
          .eq("user_discord_id", discord)
          .order("date", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] }),
  ]);

  /*
    Direktori lengkap dipakai untuk menerjemahkan kunci jadi nama: pengikut
    disimpan sebagai UUID, pasangan scan sebagai Discord ID, aktor notifikasi
    sebagai UUID. Satu tarikan sempit lebih murah daripada belasan `.in()`
    terpisah, dan hasilnya bisa dipakai ketiga bagian sekaligus.
  */
  const [{ rows: dir }, postCount] = await Promise.all([
    loadDirectory(),
    countRows("posts", (q) => q.eq("user_id", u.id)),
  ]);
  const byId = new Map(dir.map((x) => [x.id, x]));
  const byDiscord = new Map(dir.filter((x) => x.discord_id).map((x) => [x.discord_id!, x]));

  const skl = sklRow.data as { no_reg: string; username: string | null; discord_id: string | null } | null;
  const maba = mabaRow.data as { username: string; role_name: string | null; full_name: string | null } | null;
  const profile = profileRow.data as { id: string; username: string | null; avatar_url: string | null; prodi: string | null } | null;

  const postRows = (posts.data ?? []) as {
    id: string;
    title: string | null;
    media_url: string | null;
    collab_status: string | null;
    created_at: string | null;
  }[];
  const scanRows = (scans.data ?? []) as {
    id: string;
    scanner_id: string | null;
    scanned_id: string | null;
    photo_url: string | null;
    created_at: string | null;
  }[];
  const followerRows = (followers.data ?? []) as { follower_id: string; status: string | null }[];
  const followingRows = (following.data ?? []) as { following_id: string; status: string | null }[];
  const notifRows = (notifs.data ?? []) as {
    id: string;
    type: string | null;
    actor_id: string | null;
    is_read: boolean | null;
    created_at: string | null;
  }[];
  const eventRows = (events.data ?? []) as {
    id: string;
    title: string | null;
    date: string | null;
    visibility: string | null;
  }[];

  /*
    `status` bernilai `null` di baris warisan dan web utama menghitungnya sebagai
    diterima (`.or("status.eq.accepted,status.is.null")` di
    `app/api/profile/[username]/route.ts:74-79`). Kalau di sini hanya
    `status === "accepted"` yang dihitung, jumlah pengikut di panel akan lebih
    kecil daripada yang dilihat mahasiswa sendiri.
  */
  const isAccepted = (s: string | null) => s === "accepted" || s === null;
  const followerAccepted = followerRows.filter((f) => isAccepted(f.status));
  const followingAccepted = followingRows.filter((f) => isAccepted(f.status));

  const nama = displayNameOf(u);
  const prefixDiharapkan = prefixForProdi(u.prodi);
  /** Terisi hanya kalau kolom `prodi` memakai ejaan lain dari nama resminya. */
  const resmi = canonicalProdi(u.prodi);
  const prodiResmi = resmi && resmi !== u.prodi?.trim() ? resmi : null;
  const prefixKelas = prefixOfKelas(u.kelas);
  const prodiDariKelas = prodiForKelas(u.kelas);
  const kelasBentrok = Boolean(u.kelas && prefixDiharapkan && prefixKelas !== prefixDiharapkan);

  const igHandle = u.instagram?.replace(/^@/, "") ?? "";
  const ospekLolos = Boolean(u.is_verified) && Boolean(u.kelas) && Boolean(u.instagram);

  return (
    <div className="space-y-5">
      <div>
        <Link href="/users" className="text-sm text-ink-soft hover:text-ink">
          ← Pengguna
        </Link>
        <div className="mt-2 flex items-start gap-3">
          <UserAvatar user={u} size={56} />
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold text-ink">{nama}</h1>
            <p className="mt-0.5 text-sm text-ink-soft">
              {username ? `@${username}` : "tanpa username"}
              {u.display_name && u.display_name !== nama ? ` · ${u.display_name}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {u.is_verified ? (
                <Badge tone="ok">terverifikasi</Badge>
              ) : (
                <Badge tone="warn">belum terverifikasi</Badge>
              )}
              {ospekLolos ? (
                <Badge tone="brand">siap ikut ospek</Badge>
              ) : (
                <Badge tone="neutral">ospek terkunci</Badge>
              )}
              {u.is_private && <Badge tone="neutral">akun privat</Badge>}
              {u.sync_discord === false && <Badge tone="warn">menunggu sync bot</Badge>}
              {u.sync_kelas === false && <Badge tone="warn">menunggu sync kelas</Badge>}
            </div>
          </div>
        </div>
      </div>

      <StatRow
        stats={[
          {
            label: "Karya",
            value: postCount,
            note: postCount && postCount > postRows.length ? `${nf(postRows.length)} terbaru di bawah` : "Unggahan di galeri karya",
          },
          { label: "Pengikut", value: followerAccepted.length, note: `${nf(followPending ?? 0)} menunggu disetujui` },
          { label: "Mengikuti", value: followingAccepted.length, note: "Akun yang dia ikuti" },
          { label: "Mutualan ospek", value: scanRows.length, note: "Pasangan scan yang melibatkan dia" },
        ]}
      />

      {kelasBentrok && (
        <div className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn">
          <p className="font-semibold">Kelas tidak cocok dengan prodinya</p>
          <p className="mt-1">
            Prodinya <strong>{u.prodi}</strong> seharusnya berprefiks{" "}
            <code className="font-mono text-xs">{prefixDiharapkan}</code>, tapi kelasnya{" "}
            <code className="font-mono text-xs">{u.kelas}</code>
            {prodiDariKelas ? ` — prefiks itu milik ${prodiDariKelas}.` : "."} Kelas tidak bisa
            diubah mahasiswa sendiri, jadi salah satu dari keduanya harus dibetulkan dari sini.
          </p>
        </div>
      )}

      <Card
        title="Identitas"
        description="Kolom mentah baris users. full_name diisi dari OCR SKL atau dari bot, bukan diketik sendiri."
      >
        <DetailRow label="users.id" hint="Kunci yang dipakai posts, follows, notifikasi, dan dokumentasi.">
          <Mono>{u.id}</Mono>
        </DetailRow>
        <DetailRow
          label="discord_id"
          hint="Kunci yang dipakai komentar, suka, scan ospek, tugas, dan acara."
        >
          {discord ? <Mono>{discord}</Mono> : <Value />}
        </DetailRow>
        <DetailRow label="username">
          <Value>{username}</Value>
        </DetailRow>
        <DetailRow label="display_name">
          <Value>{u.display_name}</Value>
        </DetailRow>
        <DetailRow label="full_name" hint="Nama di SKL. Terisi berarti verifikasi otomatis pernah lolos.">
          <Value>{u.full_name}</Value>
        </DetailRow>
        <DetailRow label="Instagram">
          {igHandle ? (
            <ExternalLink href={`https://instagram.com/${igHandle}`}>@{igHandle}</ExternalLink>
          ) : (
            <Value />
          )}
        </DetailRow>
        <DetailRow label="bio">
          <Value>{u.bio}</Value>
        </DetailRow>
        <DetailRow label="skills">
          {u.skills && u.skills.length > 0 ? (
            <span className="flex flex-wrap gap-1">
              {u.skills.map((s) => (
                <Badge key={s}>{s}</Badge>
              ))}
            </span>
          ) : (
            <Value />
          )}
        </DetailRow>
        <DetailRow label="role_ids" hint="Role Discord yang tersimpan saat login terakhir.">
          {u.role_ids && u.role_ids.length > 0 ? `${nf(u.role_ids.length)} role` : <Value />}
        </DetailRow>
        <DetailRow label="Avatar">
          {u.avatar_url ? <ExternalLink href={u.avatar_url}>buka URL avatar</ExternalLink> : <Value />}
        </DetailRow>
        <DetailRow label="Bergabung">{fmtDateTime(u.created_at)}</DetailRow>
        <DetailRow label="Terakhir diubah">{fmtDateTime(u.updated_at)}</DetailRow>
      </Card>

      <Card
        title="Prodi, kelas, dan sinkronisasi bot"
        description="Kelas paten sekali terisi: mahasiswa tidak bisa menggantinya sendiri."
      >
        <DetailRow
          label="Prodi"
          hint={
            prodiResmi
              ? `Kolomnya berbunyi begitu; nama resminya "${prodiResmi}", dan itu yang dipakai panel ini untuk mengelompokkan.`
              : undefined
          }
        >
          {u.prodi ? (
            <Link href={`/prodi/${encodeURIComponent(u.prodi.trim())}`} className="text-brand hover:underline">
              {u.prodi}
            </Link>
          ) : (
            <Link href="/prodi/_kosong" className="text-ink-faint hover:text-brand">
              belum ada
            </Link>
          )}
        </DetailRow>
        <DetailRow
          label="Prefiks kelas yang berlaku"
          hint={
            prefixDiharapkan
              ? "Diturunkan dari prodi oleh prefixForProdi()."
              : "prefixForProdi() mengembalikan null: selama prodinya begini, dia tidak bisa diberi kelas sama sekali."
          }
        >
          {prefixDiharapkan ? <Mono>{prefixDiharapkan}</Mono> : <Badge tone="warn">tidak ada</Badge>}
        </DetailRow>
        <DetailRow
          label="Kelas"
          hint={u.kelas && !isValidKelas(u.kelas) ? "Format ini tidak lolos isValidKelas()." : undefined}
        >
          {u.kelas ? (
            <span className="flex flex-wrap items-center gap-2">
              <Link
                href={`/kelas/${encodeURIComponent(u.kelas)}`}
                className="font-mono text-xs text-brand hover:underline"
              >
                {u.kelas}
              </Link>
              {!isValidKelas(u.kelas) && <Badge tone="warn">format aneh</Badge>}
            </span>
          ) : (
            <Value />
          )}
        </DetailRow>
        <DetailRow
          label="sync_discord"
          hint="false = bot Discord masih punya pekerjaan (memberi role) untuk akun ini."
        >
          {u.sync_discord === false ? <Badge tone="warn">false</Badge> : <Badge tone="ok">true</Badge>}
        </DetailRow>
        <DetailRow label="sync_kelas" hint="false = role kelas di Discord belum diselaraskan.">
          {u.sync_kelas === false ? <Badge tone="warn">false</Badge> : <Badge tone="ok">true</Badge>}
        </DetailRow>
      </Card>

      <Card
        title="Gerbang ospek"
        description="Web utama membuka fitur ospek hanya kalau ketiganya terisi — dicek falsy, jadi string kosong pun gagal."
      >
        <ul className="space-y-2 text-sm">
          {[
            { ok: Boolean(u.is_verified), label: "Terverifikasi", how: "Lewat SKL atau role bot" },
            { ok: Boolean(u.kelas), label: "Punya kelas", how: "Kolom users.kelas terisi" },
            { ok: Boolean(u.instagram), label: "Punya Instagram", how: "Dipakai untuk saling follow setelah scan" },
          ].map((c) => (
            <li key={c.label} className="flex items-center gap-2">
              {c.ok ? <Badge tone="ok">✓</Badge> : <Badge tone="danger">✕</Badge>}
              <span className="text-ink">{c.label}</span>
              <span className="text-xs text-ink-faint">{c.how}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-ink-soft">
          {ospekLolos
            ? "Semua syarat terpenuhi — papan kelasnya sudah bisa dibuka."
            : "Selama masih ada tanda silang, papan ospek menolaknya sekalipun kelasnya sudah punya spreadsheet."}
        </p>
      </Card>

      <Card
        title="Registrasi SKL & role bot"
        description="skl_registry membuktikan kepemilikan no_reg; maba_roles ditulis bot Discord."
      >
        <DetailRow
          label="no_reg"
          hint="Menghapus barisnya membebaskan nomor ini untuk diklaim akun lain — itu sebabnya tabelnya superadmin saja."
        >
          {skl ? <Mono>{skl.no_reg}</Mono> : <Value />}
        </DetailRow>
        <DetailRow label="Terdaftar atas nama" hint="Kalau beda dengan username di atas, salah satunya berpindah.">
          <Value>{skl?.username}</Value>
        </DetailRow>
        <DetailRow label="maba_roles.role_name" hint="Role prodi yang diberi bot saat mahasiswa masuk server.">
          {maba?.role_name ? (
            <span className="flex flex-wrap items-center gap-2">
              <Mono>{maba.role_name}</Mono>
              {BOT_ROLE_TO_PRODI[maba.role_name] && (
                <span className="text-xs text-ink-faint">→ {BOT_ROLE_TO_PRODI[maba.role_name]}</span>
              )}
            </span>
          ) : (
            <Value />
          )}
        </DetailRow>
        <DetailRow
          label="maba_roles.full_name"
          hint="Terisi = login berikutnya memverifikasi akun ini otomatis."
        >
          <Value>{maba?.full_name}</Value>
        </DetailRow>
      </Card>

      <Card
        title="Baris profiles"
        description="Tabel kembar yang jadi tujuan foreign key posts. Isinya harus sama dengan users."
      >
        {profile ? (
          <>
            <DetailRow label="profiles.username">
              <span className="flex flex-wrap items-center gap-2">
                <Value>{profile.username}</Value>
                {profile.username !== username && <Badge tone="warn">beda dengan users</Badge>}
              </span>
            </DetailRow>
            <DetailRow label="profiles.prodi">
              <span className="flex flex-wrap items-center gap-2">
                <Value>{profile.prodi}</Value>
                {(profile.prodi ?? null) !== (u.prodi ?? null) && (
                  <Badge tone="warn">beda dengan users</Badge>
                )}
              </span>
            </DetailRow>
          </>
        ) : (
          <p className="text-sm text-ink-soft">
            Tidak ada baris <code className="font-mono text-xs">profiles</code> untuk akun ini.
            Karena <code className="font-mono text-xs">posts.user_id</code> ber-foreign key ke
            tabel itu, akun ini tidak akan bisa mengunggah karya sampai barisnya dibuat.
          </p>
        )}
      </Card>

      <Card
        title="Aktivitas lain"
        description="Angka yang kuncinya berbeda-beda: sebagian dihitung dari UUID, sebagian dari Discord ID."
      >
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {[
            { label: "Komentar ditulis", value: comments, key: "discord_id" },
            { label: "Karya disukai", value: likes, key: "discord_id" },
            { label: "Album dokumentasi dibuat", value: albums, key: "users.id" },
            { label: "Foto & video diunggah", value: media, key: "users.id" },
            { label: "Tugas dicatat", value: tasks, key: "discord_id" },
            { label: "Notifikasi belum dibaca", value: unread, key: "users.id" },
          ].map((c) => (
            <div key={c.label} className="flex items-baseline justify-between gap-3 border-b border-line py-2">
              <span className="text-sm text-ink-soft">
                {c.label}
                <span className="ml-2 text-xs text-ink-faint">via {c.key}</span>
              </span>
              <span className="text-sm font-semibold text-ink">
                {c.value === null || c.value === undefined ? "—" : nf(c.value)}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Pengikut (${nf(followerAccepted.length)})`} description="Termasuk baris warisan yang status-nya null.">
          {followerAccepted.length === 0 ? (
            <Empty>Belum ada pengikut.</Empty>
          ) : (
            <ul className="space-y-2">
              {followerAccepted.slice(0, 24).map((f) => {
                const other = byId.get(f.follower_id);
                return (
                  <li key={f.follower_id}>
                    {other ? (
                      <UserChip user={other} size={28} subtitle={f.status ?? "status lama (null)"} />
                    ) : (
                      <Mono>{f.follower_id}</Mono>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={`Mengikuti (${nf(followingAccepted.length)})`} description="Akun yang dia ikuti.">
          {followingAccepted.length === 0 ? (
            <Empty>Belum mengikuti siapa pun.</Empty>
          ) : (
            <ul className="space-y-2">
              {followingAccepted.slice(0, 24).map((f) => {
                const other = byId.get(f.following_id);
                return (
                  <li key={f.following_id}>
                    {other ? (
                      <UserChip user={other} size={28} subtitle={f.status ?? "status lama (null)"} />
                    ) : (
                      <Mono>{f.following_id}</Mono>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card title={`Karya terbaru (${nf(postRows.length)})`} description="Sepuluh unggahan terakhir di galeri karya.">
        {postRows.length === 0 ? (
          <Empty>Belum pernah mengunggah karya.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {postRows.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">{p.title ?? "(tanpa judul)"}</span>
                  <span className="text-xs text-ink-faint">{fmtDateTime(p.created_at)}</span>
                </span>
                <span className="flex items-center gap-2">
                  {p.collab_status && <Badge tone="neutral">kolab: {p.collab_status}</Badge>}
                  {p.media_url && <ExternalLink href={p.media_url}>media</ExternalLink>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={`Mutualan ospek (${nf(scanRows.length)})`}
        description="Setiap baris satu pasangan. Nama lawan diambil balik dari Discord ID."
      >
        {scanRows.length === 0 ? (
          <Empty>Belum pernah scan dan belum pernah di-scan.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {scanRows.map((s) => {
              const iScanner = s.scanner_id === discord;
              const partnerId = iScanner ? s.scanned_id : s.scanner_id;
              const partner = partnerId ? byDiscord.get(partnerId) : undefined;
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    {partner ? (
                      <UserChip user={partner} size={28} subtitle={iScanner ? "dia yang dipindai" : "dia yang memindai"} />
                    ) : (
                      <Mono>{partnerId ?? "—"}</Mono>
                    )}
                  </span>
                  <span className="flex items-center gap-3">
                    {s.photo_url ? (
                      <ExternalLink href={s.photo_url}>foto</ExternalLink>
                    ) : (
                      <span className="text-xs text-ink-faint">tanpa foto</span>
                    )}
                    <span className="text-xs text-ink-faint">{fmtDateTime(s.created_at)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card
        title={`Notifikasi terbaru (${nf(notifRows.length)})`}
        description="Sepuluh terakhir yang masuk ke lonceng akun ini."
      >
        {notifRows.length === 0 ? (
          <Empty>Belum ada notifikasi.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {notifRows.map((n) => {
              const actor = n.actor_id ? byId.get(n.actor_id) : undefined;
              return (
                <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex items-center gap-2">
                    <Badge tone={n.is_read ? "neutral" : "brand"}>{n.type ?? "?"}</Badge>
                    <span className="text-sm text-ink-soft">
                      {actor ? (
                        <Link href={`/users/${actor.id}`} className="hover:text-brand">
                          dari {displayNameOf(actor)}
                        </Link>
                      ) : n.actor_id ? (
                        <span className="text-ink-faint">aktor tidak ditemukan</span>
                      ) : (
                        <span className="text-ink-faint">tanpa aktor</span>
                      )}
                    </span>
                  </span>
                  <span className="text-xs text-ink-faint">{fmtDateTime(n.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {eventRows.length > 0 && (
        <Card
          title={`Acara yang dia buat (${nf(eventRows.length)})`}
          description="events dimiliki lewat user_discord_id, dan visibilitasnya memakai prodi/kelas yang disalin saat dibuat."
          action={
            <Link href="/events" className="text-sm text-brand hover:underline">
              Kelola acara →
            </Link>
          }
        >
          <ul className="divide-y divide-line">
            {eventRows.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/events/${e.id}`} className="min-w-0 text-sm text-ink hover:text-brand">
                  {e.title ?? "(tanpa judul)"}
                </Link>
                <span className="flex items-center gap-3">
                  {e.visibility && <Badge tone="neutral">{e.visibility}</Badge>}
                  <span className="text-xs text-ink-faint">{e.date ?? "—"}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
