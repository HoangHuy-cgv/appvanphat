export const D1_MAX_BIND_PARAMS = 80;

export function chunked<T>(
  values: readonly T[],
  size = D1_MAX_BIND_PARAMS,
): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < values.length; start += size) {
    chunks.push(values.slice(start, start + size));
  }
  return chunks;
}

export function resultRows<T>(result: unknown): T[] {
  if (result === null || typeof result !== "object" || !("results" in result))
    return [];
  const rows = (result as { results?: unknown }).results;
  return Array.isArray(rows) ? (rows as T[]) : [];
}
