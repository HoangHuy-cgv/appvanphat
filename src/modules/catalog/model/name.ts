export function displayName(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

export function nameKey(value: string): string {
  return displayName(value).toLowerCase();
}

const THANH_TUNG_KEYS = ["thanh tung", "anh tung"] as const;

function foldedNameKey(value: string): string {
  return nameKey(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

/** True for the sole external silk shop, Cơ sở in Thanh Tùng / ANH TÙNG (supply.md §3). */
export function isThanhTung(value: string): boolean {
  const folded = foldedNameKey(value);
  return THANH_TUNG_KEYS.some((key) => folded.includes(key));
}

export function legalName(value: string): string {
  return displayName(value).toUpperCase();
}

export function isNameKeyConflict(error: unknown): boolean {
  const parts: string[] = [];
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 4 && current !== null && current !== undefined;
    depth += 1
  ) {
    if (current instanceof Error) {
      parts.push(current.message);
      current = current.cause;
    } else {
      parts.push(String(current));
      break;
    }
  }
  const text = parts.join(" | ");
  return (
    /UNIQUE constraint failed:\s*\w+\.name_key/i.test(text) ||
    /name_key_unique/i.test(text)
  );
}
