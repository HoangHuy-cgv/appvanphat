import type { SalesTab } from "./frame.ts";
import { isOneOf } from "../../platform/public.ts";

export const SALES_TAB_IDS: readonly SalesTab[] = [
  "pending",
  "active",
  "collect",
  "done",
  "cancel",
];

export const DEFAULT_SALES_TAB: SalesTab = "active";

function isSalesTab(value: string | null): value is SalesTab {
  return isOneOf(SALES_TAB_IDS, value);
}

export function readSalesTab(params: URLSearchParams): SalesTab {
  const raw = params.get("tab");
  return isSalesTab(raw) ? raw : DEFAULT_SALES_TAB;
}

export function readSalesQuery(params: URLSearchParams): string {
  return params.get("q") ?? "";
}

export function readSalesPage(params: URLSearchParams): number {
  const raw = params.get("page");
  if (raw === null) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function nextSalesParams(
  params: URLSearchParams,
  patch: { tab?: SalesTab; query?: string; page?: number },
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (patch.tab !== undefined) {
    if (patch.tab === DEFAULT_SALES_TAB) next.delete("tab");
    else next.set("tab", patch.tab);
    next.delete("page");
  }
  if (patch.query !== undefined) {
    if (patch.query === "") next.delete("q");
    else next.set("q", patch.query);
    next.delete("page");
  }
  if (patch.page !== undefined) {
    if (patch.page <= 1) next.delete("page");
    else next.set("page", String(patch.page));
  }
  return next;
}
