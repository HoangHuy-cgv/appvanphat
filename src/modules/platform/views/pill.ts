export type PillTone = "danger" | "muted" | "warning" | "info" | "success";

const TONE_BY_STATUS: Record<string, PillTone> = Object.fromEntries([
  ["cancel", "danger"],
  ["expired", "danger"],
  ["rejected", "danger"],
  ["draft", "muted"],
  ["inactive", "muted"],
  ["job_draft", "muted"],
  ["unit", "muted"],
  ["pending_price", "warning"],
  ["pending_deposit", "warning"],
  ["pending_route", "warning"],
  ["unapproved", "warning"],
  ["locked", "warning"],
  ["ordered", "warning"],
  ["partial_receipt", "warning"],
  ["partial", "warning"],
  ["low_stock", "warning"],
  ["active", "info"],
  ["sent", "info"],
  ["purchase", "info"],
  ["in_progress", "info"],
  ["sale", "success"],
  ["delivered", "success"],
  ["done", "success"],
  ["priced", "success"],
  ["converted", "success"],
  ["posted", "success"],
  ["approved", "success"],
  ["received", "success"],
  ["closed", "success"],
  ["in_stock", "success"],
] as Array<[string, PillTone]>);

export function pillClassName(status: string): string {
  return `pill pill--${TONE_BY_STATUS[status] ?? "muted"}`;
}
