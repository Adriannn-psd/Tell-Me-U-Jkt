import Link from "next/link";
import { nf } from "@/lib/format";

export type Stat = {
  label: string;
  value: number | null;
  /**
   * Kalimat di bawah angkanya. Sengaja bukan nama kolom (`is_verified = true`
   * tidak memberi tahu apa pun yang belum terbaca dari labelnya) — isinya
   * pembanding: berapa dari total, atau apa akibatnya.
   */
  note?: string;
  /** Sorot kuning kalau > 0: kartu yang artinya "ada yang menunggu dikerjakan". */
  alertWhenPositive?: boolean;
  /** Kalau diisi, seluruh kartunya jadi tautan ke daftar yang isinya angka itu. */
  href?: string;
};

export function StatCard({ stat }: { stat: Stat }) {
  const failed = stat.value === null;
  const alert = stat.alertWhenPositive === true && (stat.value ?? 0) > 0;

  const body = (
    <>
      <p className="text-sm text-ink-soft">{stat.label}</p>
      <p
        className={`mt-1 text-2xl font-semibold ${
          failed ? "text-danger" : alert ? "text-warn" : "text-ink"
        }`}
      >
        {failed ? "—" : nf(stat.value as number)}
      </p>
      {/*
        Baris ketiga selalu ada dan selalu setinggi satu baris (`min-h-4`), walau
        catatannya kosong. Kartu tanpa catatan kalau tidak begitu jadi lebih
        pendek dari tetangganya dan barisnya terlihat rusak. Tingginya dipatok
        lewat CSS, bukan lewat karakter kosong — karakter tak-terlihat di JSX
        gampang hilang saat diformat ulang.
      */}
      <p className={`mt-1 min-h-4 text-xs ${failed ? "text-danger" : "text-ink-faint"}`}>
        {failed ? "Gagal dihitung — lihat log server" : stat.note}
      </p>
    </>
  );

  const shell = `block rounded-xl border p-4 ${
    alert ? "border-warn/40 bg-warn-soft" : "border-line bg-surface"
  }`;

  if (stat.href) {
    return (
      <Link href={stat.href} className={`${shell} transition hover:border-brand hover:shadow-sm`}>
        {body}
        <p className="mt-2 text-xs font-medium text-brand">Lihat daftarnya →</p>
      </Link>
    );
  }

  return <div className={shell}>{body}</div>;
}

export function StatSection({
  title,
  description,
  stats,
}: {
  title: string;
  description: string;
  stats: Stat[];
}) {
  return (
    <section>
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <p className="mt-0.5 text-xs text-ink-soft">{description}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {stats.map((s) => (
          <StatCard key={s.label} stat={s} />
        ))}
      </div>
    </section>
  );
}

/** Versi tanpa judul, untuk header halaman detail yang sudah punya judul sendiri. */
export function StatRow({ stats }: { stats: Stat[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((s) => (
        <StatCard key={s.label} stat={s} />
      ))}
    </div>
  );
}
