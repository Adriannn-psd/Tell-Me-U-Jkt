import { requireAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getResource } from "@/lib/resources";
import { countRows } from "@/lib/counts";
import { nf, share, rest, joinNotes, fmtDateTime } from "@/lib/format";
import { StatSection, type Stat } from "@/components/StatCard";

export const dynamic = "force-dynamic";

/** Nama aksi di audit log ditulis untuk mesin; ini versi bacanya. */
const ACTION_LABEL: Record<string, string> = {
  create: "Tambah",
  update: "Sunting",
  delete: "Hapus",
};


export default async function DashboardPage() {
  await requireAdmin();


  const [
    users,
    verified,
    tanpaKelas,
    siapOspek,
    posts,
    albums,
    media,
    scans,
    radar,
    uploadPending,
    followPending,
  ] = await Promise.all([
    countRows("users"),
    countRows("users", (q) => q.eq("is_verified", true)),
    countRows("users", (q) => q.is("kelas", null)),
    // Gerbang ospek di web utama: `isVerified && hasKelas && hasInstagram`,
    // ketiganya dicek falsy — jadi `instagram` string kosong pun ditolak, dan
    // hitungan ini harus menolaknya juga supaya angkanya tidak lebih optimistis
    // dari kenyataan yang dilihat mahasiswa.
    countRows("users", (q) =>
      q
        .eq("is_verified", true)
        .not("kelas", "is", null)
        .not("instagram", "is", null)
        .neq("instagram", "")
    ),
    countRows("posts"),
    countRows("dokumentasi_events"),
    countRows("dokumentasi_media"),
    countRows("ospek_scans"),
    countRows("radar_kampus_posts"),
    countRows("dokumentasi_upload_requests", (q) => q.eq("status", "pending")),
    countRows("user_follows", (q) => q.eq("status", "pending")),
  ]);

  /*
    Tiga kelompok, bukan satu deret sebelas kartu. Sederet begitu membuat
    "Permintaan upload: 0" — satu-satunya kartu yang artinya *kerjakan
    sesuatu* — terlihat sama pentingnya dengan "Post radar kampus: 21" yang
    cuma volume. Yang perlu ditindak naik ke atas dan disorot kalau > 0.
  */
  const perluTindakan: Stat[] = [
    {
      label: "Permintaan upload album",
      value: uploadPending,
      note:
        uploadPending === 0
          ? "Tidak ada yang menunggu"
          : "Menunggu disetujui pemilik album atau admin",
      alertWhenPositive: true,
    },
    {
      label: "Permintaan follow",
      value: followPending,
      note:
        followPending === 0
          ? "Tidak ada yang menunggu"
          : "Menunggu dikonfirmasi akun tujuan",
      alertWhenPositive: true,
    },
  ];

  const pengguna: Stat[] = [
    {
      label: "Pengguna terdaftar",
      value: users,
      note: "Semua akun yang pernah login",
      href: "/users",
    },
    {
      label: "Terverifikasi",
      value: verified,
      note: joinNotes(share(verified, users), rest(verified, users, "belum")),
      href: "/users?verified=1",
    },
    {
      label: "Belum punya kelas",
      value: tanpaKelas,
      note: joinNotes(share(tanpaKelas, users), "fitur ospek terkunci untuk mereka"),
      href: "/users?kelas=_kosong",
    },
    {
      label: "Siap ikut ospek",
      value: siapOspek,
      note: joinNotes(share(siapOspek, users), "verified + kelas + Instagram"),
      href: "/users?ospek=1",
    },
  ];

  const konten: Stat[] = [
    { label: "Karya", value: posts, note: "Unggahan di galeri karya" },
    { label: "Album dokumentasi", value: albums, note: "Acara yang punya galeri" },
    {
      label: "Foto & video dokumentasi",
      value: media,
      note:
        albums === null
          ? undefined
          : albums === 0
            ? "Belum ada album"
            : `Tersebar di ${nf(albums)} album`,
    },
    { label: "Scan ospek", value: scans, note: "Pasangan mutualan yang tercatat" },
    { label: "Post radar kampus", value: radar, note: "Hasil scraper Instagram" },
  ];

  const { data: auditRows } = await supabaseAdmin
    .from("admin_audit_log")
    .select("id, admin_email, action, resource, record_id, created_at")
    .order("created_at", { ascending: false })
    .limit(10);

  /*
    Servernya kemungkinan besar UTC (container / Vercel), jadi `toLocaleString`
    tanpa `timeZone` akan menulis jam yang bukan jam siapa pun di sini. Dipaksa
    ke Asia/Jakarta dan diberi label WIB supaya angkanya bisa dipercaya.
  */
  const waktuMuat = new Date().toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-ink">Dashboard</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Semua angka dihitung ulang dari Supabase setiap kali halaman ini dibuka —
          tidak ada cache. Terakhir dimuat {waktuMuat} WIB.
        </p>
      </div>

      <StatSection
        title="Perlu ditindak"
        description="Antrean yang menunggu keputusan. Nol berarti tidak ada pekerjaan."
        stats={perluTindakan}
      />

      <StatSection
        title="Pengguna"
        description="Siapa yang sudah bisa memakai fitur yang butuh verifikasi dan kelas."
        stats={pengguna}
      />

      <StatSection
        title="Konten"
        description="Volume isi web. Angkanya untuk dilihat tren, bukan untuk ditindak."
        stats={konten}
      />

      <div>
        <h2 className="text-sm font-semibold text-ink">Aktivitas admin terakhir</h2>
        <p className="mt-0.5 text-xs text-ink-soft">
          Sepuluh perubahan terbaru yang dilakukan dari panel ini.
        </p>
        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-surface">
          {!auditRows || auditRows.length === 0 ? (
            <p className="px-4 py-6 text-sm text-ink-faint">
              Belum ada aktivitas tercatat. Setiap kali admin menambah, menyunting, atau
              menghapus baris dari panel ini, kejadiannya muncul di sini — lengkap dengan
              isi baris sebelum dan sesudahnya.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-4 py-2 font-medium">Waktu</th>
                  <th className="px-4 py-2 font-medium">Admin</th>
                  <th className="px-4 py-2 font-medium">Aksi</th>
                  <th className="px-4 py-2 font-medium">Resource</th>
                  <th className="px-4 py-2 font-medium">Baris</th>
                </tr>
              </thead>
              <tbody>
                {auditRows.map((row) => (
                  <tr key={row.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2 whitespace-nowrap text-ink-soft">
                      {fmtDateTime(row.created_at)}
                    </td>
                    <td className="px-4 py-2 text-ink-soft">{row.admin_email ?? "—"}</td>
                    <td className="px-4 py-2 text-ink">
                      {ACTION_LABEL[row.action] ?? row.action}
                    </td>
                    {/*
                      Nama tabel Supabase mentah (`dokumentasi_upload_requests`)
                      dipetakan ke label yang sama dengan yang ada di sidebar,
                      supaya barisnya bisa dicocokkan dengan menunya. Resource
                      yang sudah dicabut dari registry jatuh ke nama aslinya.
                    */}
                    <td className="px-4 py-2 text-ink-soft">
                      {getResource(row.resource)?.label ?? row.resource}
                    </td>
                    <td className="max-w-[16rem] truncate px-4 py-2 font-mono text-xs text-ink-faint">
                      {row.record_id ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
