import { requireAdmin } from "@/lib/dal";
import { navGroups } from "@/lib/resources";
import Sidebar, { type NavGroup } from "@/components/Sidebar";

/**
 * Gerbang untuk seluruh halaman di grup (dashboard).
 *
 * requireAdmin() di sini menahan navigasi halaman. Ia TIDAK menahan Server
 * Action — itu POST ke route-nya sendiri dan tidak melewati layout — jadi setiap
 * action tetap harus memanggil requireAdmin() sendiri.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();

  // Menu resource datang dari registry, jadi menambah satu file config sudah
  // cukup untuk memunculkan menunya — tidak ada daftar kedua yang bisa basi.
  const groups: NavGroup[] = [
    { title: "Ringkasan", items: [{ href: "/", label: "Dashboard" }] },
    ...navGroups(),
  ];

  return (
    <div className="flex min-h-screen">
      <Sidebar groups={groups} admin={{ email: admin.email, role: admin.role }} />
      <main className="min-w-0 flex-1 px-6 py-6">{children}</main>
    </div>
  );
}
