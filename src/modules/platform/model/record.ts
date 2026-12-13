export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isOneOf<T extends string | number>(
  list: readonly T[],
  value: unknown,
): value is T {
  if (typeof value !== "string" && typeof value !== "number") return false;
  return list.some((entry) => entry === value);
}
