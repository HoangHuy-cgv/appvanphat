import { jsonResponse } from "../route.ts";

export const CONCURRENT_EDIT_CODE = "concurrent_edit";

export function parseVersionToken(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

export function isStaleVersion(
  token: unknown,
  currentUpdatedAt: Date | null,
): boolean {
  const supplied = parseVersionToken(token);
  if (supplied === null || currentUpdatedAt === null) return false;
  return supplied !== currentUpdatedAt.getTime();
}

export function staleEditResponse(
  token: unknown,
  currentUpdatedAt: Date | null,
): Response | null {
  if (!isStaleVersion(token, currentUpdatedAt)) return null;
  return jsonResponse({ error: CONCURRENT_EDIT_CODE }, 409);
}
