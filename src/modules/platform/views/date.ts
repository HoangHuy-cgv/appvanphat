import { CODE_TIME_ZONE } from "../model/code.ts";

const DATE_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: CODE_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function part(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  return parts.find((entry) => entry.type === type)?.value ?? "";
}

function dateParts(
  iso: string,
): { day: string; month: string; year: string } | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const parts = DATE_PARTS.formatToParts(at);
  return {
    day: part(parts, "day"),
    month: part(parts, "month"),
    year: part(parts, "year"),
  };
}

export function formatDocumentDate(iso: string): string {
  const parts = dateParts(iso);
  if (parts === null) return iso;
  return `${parts.day}/${parts.month}/${parts.year}`;
}

export function formatSmartDate(iso: string, now: Date = new Date()): string {
  const parts = dateParts(iso);
  if (parts === null) return iso;
  if (parts.year === part(DATE_PARTS.formatToParts(now), "year"))
    return `${parts.day}/${parts.month}`;
  return formatDocumentDate(iso);
}
