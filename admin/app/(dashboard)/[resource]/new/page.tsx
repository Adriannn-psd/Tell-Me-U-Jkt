import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { getResource } from "@/lib/resources";
import { ResourceForm } from "@/components/ResourceForm";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ resource: string }> };

export default async function ResourceCreatePage({ params }: Props) {
  const { resource } = await params;
  const config = getResource(resource);
  if (!config) notFound();

  await requireAdmin(config.minRole);
  // Bukan cuma menyembunyikan tombol: resource yang read-only tidak boleh punya
  // form create sama sekali, walau URL-nya diketik langsung.
  if (!config.can.create) notFound();

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href={`/${config.key}`} className="text-sm text-ink-soft hover:text-ink">
          ← {config.label}
        </Link>
        <h1 className="mt-1 text-xl font-semibold text-ink">Tambah {config.label.toLowerCase()}</h1>
      </div>

      {config.warning && (
        <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          {config.warning}
        </p>
      )}

      <ResourceForm config={config} mode="create" row={{}} />
    </div>
  );
}
