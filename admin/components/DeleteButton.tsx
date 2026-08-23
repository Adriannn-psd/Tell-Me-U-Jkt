"use client";

import { useActionState } from "react";
import { deleteRow, type CrudState } from "@/actions/crud";

type Props = {
  resourceKey: string;
  recordId: string;
  /** Teks konfirmasi. Sebut apa yang hilang, jangan cuma "Yakin?". */
  confirmText: string;
  /** Setelah sukses, pindah ke halaman list (dipakai dari halaman detail). */
  backToList?: boolean;
  label?: string;
};

/**
 * Tombol hapus dengan konfirmasi bawaan browser.
 *
 * `confirm()` sengaja dipakai daripada modal sendiri: ia memblokir, tidak bisa
 * di-klik-tembus, dan tidak menambah state yang bisa salah. Konfirmasi ini juga
 * bukan pengaman — `deleteRow` tetap memeriksa hak akses di server.
 */
export function DeleteButton({
  resourceKey,
  recordId,
  confirmText,
  backToList,
  label = "Hapus",
}: Props) {
  const [state, formAction, pending] = useActionState<CrudState, FormData>(deleteRow, {});

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(confirmText)) event.preventDefault();
      }}
    >
      <input type="hidden" name="resourceKey" value={resourceKey} />
      <input type="hidden" name="recordId" value={recordId} />
      {backToList && <input type="hidden" name="backToList" value="1" />}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
      >
        {pending ? "Menghapus…" : label}
      </button>

      {state.error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
