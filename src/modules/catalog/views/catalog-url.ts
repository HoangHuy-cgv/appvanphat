import { isOneOf } from "../../platform/public.ts";

export const CATALOG_TAB_IDS = [
  "partner",
  "material",
  "product",
  "print-tool",
  "employee",
] as const;

export type CatalogTab = (typeof CATALOG_TAB_IDS)[number];

export const DEFAULT_CATALOG_TAB: CatalogTab = "partner";

function isCatalogTab(value: string | null): value is CatalogTab {
  return isOneOf(CATALOG_TAB_IDS, value);
}

export function readCatalogTab(params: URLSearchParams): CatalogTab {
  const raw = params.get("tab");
  return isCatalogTab(raw) ? raw : DEFAULT_CATALOG_TAB;
}

export function readCatalogQuery(params: URLSearchParams): string {
  return params.get("q") ?? "";
}

export function nextCatalogParams(
  params: URLSearchParams,
  patch: { tab?: CatalogTab; query?: string },
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (patch.tab !== undefined) {
    if (patch.tab === DEFAULT_CATALOG_TAB) next.delete("tab");
    else next.set("tab", patch.tab);
  }
  if (patch.query !== undefined) {
    if (patch.query === "") next.delete("q");
    else next.set("q", patch.query);
  }
  return next;
}
