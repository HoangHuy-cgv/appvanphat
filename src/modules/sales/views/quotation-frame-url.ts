import type { QuotationTab } from "./quotation-frame.ts";
import { isOneOf } from "../../platform/public.ts";

export const QUOTATION_TAB_IDS: readonly QuotationTab[] = [
  "pending_price",
  "priced",
  "history",
];

export const DEFAULT_QUOTATION_TAB: QuotationTab = "pending_price";

function isQuotationTab(value: string | null): value is QuotationTab {
  return isOneOf(QUOTATION_TAB_IDS, value);
}

export function readQuotationTab(params: URLSearchParams): QuotationTab {
  const raw = params.get("tab");
  return isQuotationTab(raw) ? raw : DEFAULT_QUOTATION_TAB;
}

export function readQuotationQuery(params: URLSearchParams): string {
  return params.get("q") ?? "";
}

export function readQuotationPage(params: URLSearchParams): number {
  const raw = params.get("page");
  if (raw === null) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function nextQuotationParams(
  params: URLSearchParams,
  patch: { tab?: QuotationTab; query?: string; page?: number },
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (patch.tab !== undefined) {
    if (patch.tab === DEFAULT_QUOTATION_TAB) next.delete("tab");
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
