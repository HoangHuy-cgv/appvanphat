export type CodecFail = (message: string) => never;

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  return typeof value;
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const text = value.trim();
    if (text === "") return null;
    return Number(text);
  }
  return null;
}

export function asRecord(
  value: unknown,
  fail: CodecFail,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(`expected a JSON object, not ${describe(value)}`);
  }
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) out[key] = entry;
  return out;
}

export function asArray(value: unknown, fail: CodecFail): unknown[] {
  if (!Array.isArray(value)) {
    return fail(`expected a JSON array, not ${describe(value)}`);
  }
  return [...value];
}

export function asInteger(value: unknown, fail: CodecFail): number {
  const num = toNumber(value);
  if (num === null || !Number.isSafeInteger(num)) {
    return fail(`expected an integer number, not ${describe(value)}`);
  }
  return num;
}
