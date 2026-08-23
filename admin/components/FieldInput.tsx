import type { Field } from "@/lib/resources/types";

const inputClass =
  "w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink placeholder:text-ink-faint disabled:bg-canvas disabled:text-ink-faint";

/** `2026-08-23T14:05:00+07:00` → `2026-08-23T14:05`, format yang diminta datetime-local. */
function toDatetimeLocal(value: unknown): string {
  if (!value) return "";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function toDateInput(value: unknown): string {
  if (!value) return "";
  const text = String(value);
  // Kolom `date` Postgres sudah "YYYY-MM-DD"; yang timestamptz dipotong di T.
  return text.slice(0, 10);
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

/**
 * Satu field form, dirender dari `Field.type`.
 *
 * `disabled` dipakai untuk field `lockOnEdit`: nilainya tetap terlihat tapi tidak
 * ikut terkirim — dan `buildPayload()` di server juga melewatinya, jadi kolomnya
 * tidak mungkin tertimpa walau seseorang menambahkan input-nya sendiri.
 */
export function FieldInput({
  field,
  value,
  mode,
}: {
  field: Field;
  value: unknown;
  mode: "create" | "update";
}) {
  const locked = mode === "update" && field.lockOnEdit === true;
  const id = `field-${field.name}`;

  const label = (
    <label htmlFor={id} className="block text-sm font-medium text-ink">
      {field.label}
      {field.required && <span className="ml-0.5 text-danger">*</span>}
      {locked && <span className="ml-2 text-xs font-normal text-ink-faint">terkunci</span>}
    </label>
  );

  const help = field.help && <p className="mt-1 text-xs text-ink-faint">{field.help}</p>;

  if (field.type === "readonly") {
    return (
      <div>
        {label}
        <p className="mt-1 rounded-lg border border-line bg-canvas px-3 py-1.5 font-mono text-xs break-all text-ink-soft">
          {toText(value) || "—"}
        </p>
        {help}
      </div>
    );
  }

  if (field.type === "boolean") {
    const checked = value === undefined ? field.defaultValue === true : Boolean(value);
    return (
      <div>
        <div className="flex items-center gap-2">
          <input
            id={id}
            name={field.name}
            type="checkbox"
            defaultChecked={checked}
            disabled={locked}
            className="size-4 rounded border-line accent-brand"
          />
          <label htmlFor={id} className="text-sm font-medium text-ink">
            {field.label}
          </label>
        </div>
        {help}
      </div>
    );
  }

  let control;

  switch (field.type) {
    case "textarea":
      control = (
        <textarea
          id={id}
          name={field.name}
          rows={4}
          defaultValue={toText(value)}
          disabled={locked}
          className={inputClass}
        />
      );
      break;

    case "tags":
      control = (
        <textarea
          id={id}
          name={field.name}
          rows={4}
          defaultValue={Array.isArray(value) ? value.join("\n") : toText(value)}
          disabled={locked}
          placeholder="Satu per baris"
          className={`${inputClass} font-mono text-xs`}
        />
      );
      break;

    case "json":
      control = (
        <textarea
          id={id}
          name={field.name}
          rows={6}
          defaultValue={
            value === null || value === undefined ? "" : JSON.stringify(value, null, 2)
          }
          disabled={locked}
          className={`${inputClass} font-mono text-xs`}
        />
      );
      break;

    case "select":
      control = (
        <select
          id={id}
          name={field.name}
          defaultValue={toText(value) || toText(field.defaultValue)}
          disabled={locked}
          className={inputClass}
        >
          <option value="">— kosong —</option>
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
      break;

    case "number":
      control = (
        <input
          id={id}
          name={field.name}
          type="number"
          defaultValue={toText(value) || toText(field.defaultValue)}
          disabled={locked}
          className={inputClass}
        />
      );
      break;

    case "date":
      control = (
        <input
          id={id}
          name={field.name}
          type="date"
          defaultValue={toDateInput(value)}
          disabled={locked}
          className={inputClass}
        />
      );
      break;

    case "datetime":
      control = (
        <input
          id={id}
          name={field.name}
          type="datetime-local"
          defaultValue={toDatetimeLocal(value)}
          disabled={locked}
          className={inputClass}
        />
      );
      break;

    case "image-url": {
      const src = toText(value);
      control = (
        <div className="space-y-2">
          <input
            id={id}
            name={field.name}
            type="url"
            defaultValue={src}
            disabled={locked}
            placeholder="https://…"
            className={inputClass}
          />
          {src && (
            // <img>, bukan next/image — host-nya tidak terdaftar di remotePatterns
            // karena URL-nya bebas diisi admin.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              className="h-24 w-24 rounded-lg object-cover ring-1 ring-line"
            />
          )}
        </div>
      );
      break;
    }

    default:
      control = (
        <input
          id={id}
          name={field.name}
          type="text"
          defaultValue={toText(value) || toText(field.defaultValue)}
          disabled={locked}
          className={inputClass}
        />
      );
  }

  return (
    <div>
      {label}
      <div className="mt-1">{control}</div>
      {help}
    </div>
  );
}
