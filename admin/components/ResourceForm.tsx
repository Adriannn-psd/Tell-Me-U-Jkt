"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createRow, updateRow, type CrudState } from "@/actions/crud";
import { FieldInput } from "./FieldInput";
import type { ResourceConfig } from "@/lib/resources/types";

type Props = {
  config: ResourceConfig;
  mode: "create" | "update";
  /** Baris yang sedang disunting. `{}` saat create. */
  row: Record<string, unknown>;
  recordId?: string;
};

/**
 * Form create/edit generik.
 *
 * `config` aman dilewatkan dari Server Component ke sini karena ia data murni —
 * tidak ada satu pun fungsi di dalam `ResourceConfig` (itu sebabnya efek samping
 * seperti pembersihan Cloudinary tinggal di server, bukan di config).
 */
export function ResourceForm({ config, mode, row, recordId }: Props) {
  const action = mode === "create" ? createRow : updateRow;
  const [state, formAction, pending] = useActionState<CrudState, FormData>(action, {});

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="resourceKey" value={config.key} />
      {mode === "update" && <input type="hidden" name="recordId" value={recordId ?? ""} />}

      <div className="space-y-4 rounded-xl border border-line bg-surface p-5">
        {config.fields.map((field) => (
          <FieldInput key={field.name} field={field} value={row[field.name]} mode={mode} />
        ))}
      </div>

      {state.error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          {state.error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Menyimpan…" : mode === "create" ? "Simpan" : "Simpan perubahan"}
        </button>
        <Link href={`/${config.key}`} className="text-sm text-ink-soft hover:text-ink">
          Batal
        </Link>
      </div>
    </form>
  );
}
