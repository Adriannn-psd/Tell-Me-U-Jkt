"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/actions/auth";

export type NavItem = { href: string; label: string };
export type NavGroup = { title: string; items: NavItem[] };

export default function Sidebar({
  groups,
  admin,
}: {
  groups: NavGroup[];
  admin: { email: string; role: string };
}) {
  const pathname = usePathname();

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-surface">
      <div className="border-b border-line px-4 py-4">
        <p className="text-sm font-semibold text-ink">Tell Me U Jkt</p>
        <p className="text-xs text-ink-faint">Panel admin</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {groups.map((group) => (
          <div key={group.title} className="mb-4">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
              {group.title}
            </p>
            <ul>
              {group.items.map((item) => {
                // Pencocokan tepat, bukan startsWith: "/posts" tidak boleh ikut
                // menyala saat pathname "/post_comments".
                const active =
                  pathname === item.href ||
                  (item.href !== "/" && pathname.startsWith(item.href + "/"));
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`block rounded-lg px-2 py-1.5 text-sm ${
                        active
                          ? "bg-brand-soft font-medium text-brand"
                          : "text-ink-soft hover:bg-canvas"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line px-4 py-3">
        <p className="truncate text-xs font-medium text-ink">{admin.email}</p>
        <p className="text-xs text-ink-faint">{admin.role}</p>
        <form action={signOut}>
          <button
            type="submit"
            className="mt-2 w-full rounded-lg border border-line px-2 py-1.5 text-xs text-ink-soft hover:bg-canvas"
          >
            Keluar
          </button>
        </form>
      </div>
    </aside>
  );
}
