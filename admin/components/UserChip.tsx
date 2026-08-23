import Link from "next/link";
import { displayNameOf } from "@/lib/people";

type MiniUser = {
  id: string;
  username?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  discord_id?: string | null;
  avatar_url?: string | null;
};

/**
 * Foto profil kecil. Kalau URL-nya kosong, huruf pertama nama dipakai.
 *
 * `<img>` biasa, bukan `next/image`: avatar bisa berasal dari Discord CDN,
 * Cloudinary, atau URL yang diisi user sendiri, jadi host-nya tidak bisa
 * didaftarkan lebih dulu di `images.remotePatterns`. Server Component ini juga
 * tidak bisa menangani `onError`, jadi URL mati akan tampil sebagai gambar
 * rusak — huruf inisialnya tetap ada di belakangnya sebagai latar.
 */
export function UserAvatar({ user, size = 32 }: { user: MiniUser; size?: number }) {
  const name = displayNameOf(user);
  const initial = name.charAt(0).toUpperCase();

  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-xs font-semibold text-brand ring-1 ring-line"
      style={{ width: size, height: size }}
    >
      {initial}
      {user.avatar_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.avatar_url}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
        />
      )}
    </span>
  );
}

/**
 * Satu orang, bisa diklik ke halaman detailnya.
 *
 * Dipakai di daftar prodi, daftar kelas, dan tabel relasi di halaman detail —
 * jadi ke mana pun sebuah nama muncul di panel ini, klik-nya selalu mendarat di
 * tempat yang sama.
 */
export function UserChip({
  user,
  subtitle,
  size = 32,
}: {
  user: MiniUser;
  subtitle?: string | null;
  size?: number;
}) {
  return (
    <Link href={`/users/${user.id}`} className="group inline-flex min-w-0 items-center gap-2">
      <UserAvatar user={user} size={size} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-ink group-hover:text-brand">
          {displayNameOf(user)}
        </span>
        <span className="block truncate text-xs text-ink-faint">
          {subtitle ?? (user.username ? `@${user.username}` : "tanpa username")}
        </span>
      </span>
    </Link>
  );
}
