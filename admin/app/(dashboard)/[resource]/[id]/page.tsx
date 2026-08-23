import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getResource } from "@/lib/resources";
import { ResourceForm } from "@/components/ResourceForm";
import { DeleteButton } from "@/components/DeleteButton";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ resource: string; id: string }> };

export default async function ResourceEditPage({ params }: Props) {
  const { resource, id } = await params;
  const config = getResource(resource);
  if (!config) notFound();

  await requireAdmin(config.minRole);

  const { data: row, error } = await supabaseAdmin
    .from(config.table)
    .select("*")
    .eq(config.primaryKey, id)
    .maybeSingle();

  if (error) {
    return (
      <p
        role="alert"
        className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
      >
        Gagal memuat baris: {error.message}
      </p>
    );
  }
  if (!row) notFound();

  const canEdit = config.can.update && config.fields.length > 0;

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href={`/${config.key}`} className="text-sm text-ink-soft hover:text-ink">
          ← {config.label}
        </Link>
        <h1 className="mt-1 text-xl font-semibold text-ink">
          {canEdit ? "Sunting" : "Detail"} {config.label.toLowerCase()}
        </h1>
        <p className="mt-1 font-mono text-xs break-all text-ink-faint">
          {config.primaryKey}: {id}
        </p>
      </div>

      {config.warning && (
        <p className="rounded-lg border border-warn/30 bg-warn-soft px-3 py-2 text-sm text-warn">
          {config.warning}
        </p>
      )}

      {canEdit ? (
        <ResourceForm config={config} mode="update" row={row} recordId={id} />
      ) : (
        // Resource tanpa `fields` (atau yang read-only) tetap butuh halaman
        // ini: di sinilah tombol hapusnya, dan seluruh barisnya ditampilkan
        // mentah supaya ada yang bisa dibaca sebelum memutuskan menghapus.
        <pre className="overflow-x-auto rounded-xl border border-line bg-surface p-4 font-mono text-xs text-ink-soft">
          {JSON.stringify(row, null, 2)}
        </pre>
      )}

      {config.can.delete && (
        <div className="rounded-xl border border-danger/20 bg-danger-soft/40 p-4">
          <h2 className="text-sm font-semibold text-ink">Hapus baris ini</h2>
          <p className="mt-1 mb-3 text-sm text-ink-soft">
            Tidak bisa dibatalkan. Isi barisnya tersimpan di riwayat audit, tapi tidak
            dikembalikan otomatis.
          </p>
          <DeleteButton
            resourceKey={config.key}
            recordId={id}
            backToList
            confirmText={`Hapus baris ${config.primaryKey} = ${id} dari ${config.table}? Tindakan ini tidak bisa dibatalkan.`}
          />
        </div>
      )}
    </div>
  );
}
