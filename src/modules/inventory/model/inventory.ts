import { isOneOf } from "../../platform/model/record.ts";

import {
  INVENTORY_PERIODS,
  resolvePeriod,
} from "../../platform/model/period.ts";

export {
  INVENTORY_PERIODS,
  periodWindow,
} from "../../platform/model/period.ts";
export type InventoryPeriod = (typeof INVENTORY_PERIODS)[number];

export const STOCK_GROUPS = [
  "printed_film",
  "plain_film",
  "supplies",
  "scrap",
  "pouch_ngcs",
  "blowing_machine",
] as const;
export type StockGroup = (typeof STOCK_GROUPS)[number];

/** Stock tabs on Kho Van Phat: the four Van Phat/pouch groups. */
export const VAN_PHAT_STOCK_TABS: readonly StockGroup[] = [
  "printed_film",
  "plain_film",
  "supplies",
  "pouch_ngcs",
];

export type InventoryView = "stock" | "scrap";

export type InventoryScope = "van_phat" | "blowing_machine";

export function resolveInventoryView(params: URLSearchParams): InventoryView {
  return params.get("view") === "scrap" ? "scrap" : "stock";
}

export function resolveInventoryPeriod(
  params: URLSearchParams,
): InventoryPeriod {
  return resolvePeriod(params, INVENTORY_PERIODS);
}

export function resolveInventoryGroup(
  params: URLSearchParams,
  scope: InventoryScope,
  view: InventoryView,
): StockGroup {
  if (scope === "blowing_machine") return "blowing_machine";
  if (view === "scrap") return "scrap";
  const value = params.get("group");
  return value !== null && isOneOf(VAN_PHAT_STOCK_TABS, value)
    ? value
    : "printed_film";
}

export function readOffcutFilter(params: URLSearchParams) {
  if (params.get("offcut") !== "1" && params.get("offcuts") !== "1")
    return null;
  const targetWidth = Number(params.get("targetWidth"));
  const materials = (params.get("materials") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return {
    targetWidth:
      Number.isFinite(targetWidth) && targetWidth > 0 ? targetWidth : null,
    materials,
  };
}

export function clearOffcutFilter(params: URLSearchParams) {
  for (const key of ["offcut", "offcuts", "targetWidth", "materials", "page"]) {
    params.delete(key);
  }
}

export const STOCK_STATUSES = [
  "in_stock",
  "low_stock",
  "out_of_stock",
] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export function stockGroupOf(
  warehouse: string,
  ref: {
    productGroup: string | null;
    materialGroup: string | null;
    isPair: boolean;
  },
): StockGroup {
  if (warehouse === "blowing_machine") return "blowing_machine";
  if (!ref.isPair && ref.productGroup === "tui_ngcs") return "pouch_ngcs";
  if (ref.isPair) return "printed_film";
  // Finished film-based products with no material link (laminated/single-film
  // pouches and rolls) are converted film stock in van_phat, so they read as
  // printed_film. pouch_ngcs stays reserved for tui_ngcs; the removed
  // group=material catch-all is never restored.
  if (ref.productGroup !== null) return "printed_film";
  switch (ref.materialGroup) {
    case "film":
      return "plain_film";
    case "chemical":
    case "accessory":
    case "packaging":
      return "supplies";
    case "scrap":
      return "scrap";
    default:
      throw new InventoryError(
        "invalid_group",
        `unknown material group ${ref.materialGroup ?? "null"}`,
      );
  }
}

export function groupMatchesFilter(
  rowGroup: StockGroup,
  filter: StockGroup,
): boolean {
  return rowGroup === filter;
}

export type StockSearchableRow = {
  name: string;
  fullName?: string;
  code: string;
  widthMm?: number | null;
  thicknessMic?: number | null;
  isOffcut?: boolean;
};

const NEARBY_WIDTH_NARROWER_MM = 20;
const NEARBY_WIDTH_WIDER_MM = 30;

function foldSearchText(value: string): string {
  return value
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function matchesStockToken(
  row: StockSearchableRow,
  haystack: string,
  token: string,
): boolean {
  const width = row.widthMm ?? null;
  const thickness = row.thicknessMic ?? null;

  const mmMatch = /^(\d+)mm$/.exec(token);
  if (mmMatch !== null) {
    const target = Number(mmMatch[1]);
    return width === target || haystack.includes(token);
  }

  const micMatch = /^(\d+)(?:mic|um|µm)$/.exec(token);
  if (micMatch !== null) {
    const target = Number(micMatch[1]);
    return thickness === target || haystack.includes(token);
  }

  const rangeMatch = /^(\d+)-(\d+)(?:mm)?$/.exec(token);
  if (rangeMatch !== null) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    return (
      (width !== null && width >= low && width <= high) ||
      haystack.includes(token)
    );
  }

  const nearMatch = /^~(\d+)(?:mm)?$/.exec(token);
  if (nearMatch !== null) {
    const target = Number(nearMatch[1]);
    return (
      (width !== null &&
        width >= target - NEARBY_WIDTH_NARROWER_MM &&
        width <= target + NEARBY_WIDTH_WIDER_MM) ||
      haystack.includes(token)
    );
  }

  if (/^\d+$/.test(token)) {
    const target = Number(token);
    return width === target || thickness === target || haystack.includes(token);
  }

  return haystack.includes(token);
}

/**
 * Matches an inventory row against a space-separated query across material name,
 * code, offcut flag, width (mm), and thickness (mic). Supports multi-token AND
 * queries (e.g. "PET 300", "PE 285 12mic", "PET 280-330", "PET ~300").
 */
export function matchesStockSearch(
  row: StockSearchableRow,
  search: string,
): boolean {
  const normalized = foldSearchText(search)
    .trim()
    .replace(/(\d+)\s+(mm|mic|um|µm)\b/g, "$1$2");
  if (normalized === "") return true;
  const tokens = normalized.split(/\s+/).filter((token) => token !== "");
  const haystack = foldSearchText(
    [
      row.name,
      row.fullName ?? "",
      row.code,
      row.isOffcut ? "cuộn dư" : "",
    ].join(" "),
  );
  return tokens.every((token) => matchesStockToken(row, haystack, token));
}

export function stockStatus(
  closingMicros: number,
  minStockMicros: number | null,
): StockStatus {
  if (closingMicros <= 0) return "out_of_stock";
  if (minStockMicros !== null && closingMicros <= minStockMicros)
    return "low_stock";
  return "in_stock";
}

export function averageCost(
  costMicros: number,
  quantityMicros: number,
): number | null {
  if (quantityMicros <= 0) return null;
  return Math.round(costMicros / quantityMicros);
}

export function closingValue(
  closingMicros: number,
  unitPrice: number | null,
  microsPerUnit: number,
): number | null {
  if (unitPrice === null) return null;
  return Math.round((closingMicros * unitPrice) / microsPerUnit);
}

export function sortStockRows<
  T extends { name: string; closingQuantity: number },
>(rows: readonly T[]): T[] {
  return [...rows].sort((left, right) => {
    const leftTier = left.closingQuantity > 0 ? 0 : 1;
    const rightTier = right.closingQuantity > 0 ? 0 : 1;
    if (leftTier !== rightTier) return leftTier - rightTier;
    return left.name.localeCompare(right.name, "vi");
  });
}

export function formatItemId(
  materialId: string | null,
  productId: string | null,
): string {
  if (materialId !== null && productId !== null)
    return `${materialId}:${productId}`;
  return materialId ?? productId ?? "";
}

export function itemIdParts(itemId: string): string[] {
  return itemId
    .split(":")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

const INVENTORY_ERROR_CODES = [
  "item_not_found",
  "invalid_warehouse",
  "invalid_group",
  "invalid_quantity",
  "no_change",
  "item_unit_missing",
  "invalid_window",
  "negative_book_balance",
  "invalid_blowing_output",
  "item_inactive",
  "not_scrap_material",
  "scrap_sale_not_found",
] as const;
export type InventoryErrorCode = (typeof INVENTORY_ERROR_CODES)[number];

const NOT_FOUND: ReadonlySet<InventoryErrorCode> = new Set<InventoryErrorCode>([
  "item_not_found",
  "scrap_sale_not_found",
]);

export class InventoryError extends Error {
  readonly code: InventoryErrorCode;

  constructor(code: InventoryErrorCode, message: string) {
    super(message);
    this.name = "InventoryError";
    this.code = code;
  }

  get status(): 400 | 404 {
    return NOT_FOUND.has(this.code) ? 404 : 400;
  }
}
