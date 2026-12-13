import type { PurchaseTab } from "./types.ts";
import { isOneOf } from "../../platform/public.ts";

export const PURCHASE_TAB_IDS: readonly PurchaseTab[] = [
  "order",
  "silk",
  "stock",
];

export const DEFAULT_PURCHASE_TAB: PurchaseTab = "order";

function isPurchaseTab(value: string | null): value is PurchaseTab {
  return isOneOf(PURCHASE_TAB_IDS, value);
}

export function readPurchaseTab(params: URLSearchParams): PurchaseTab {
  const raw = params.get("tab");
  return isPurchaseTab(raw) ? raw : DEFAULT_PURCHASE_TAB;
}

export function readPurchaseQuery(params: URLSearchParams): string {
  return params.get("q") ?? "";
}

export function nextPurchaseParams(
  params: URLSearchParams,
  patch: { tab?: PurchaseTab; query?: string },
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (patch.tab !== undefined) {
    if (patch.tab === DEFAULT_PURCHASE_TAB) next.delete("tab");
    else next.set("tab", patch.tab);
  }
  if (patch.query !== undefined) {
    if (patch.query === "") next.delete("q");
    else next.set("q", patch.query);
  }
  if (patch.tab !== undefined || patch.query !== undefined) {
    next.delete("page");
  }
  return next;
}
