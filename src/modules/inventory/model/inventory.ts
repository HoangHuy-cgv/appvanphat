import { isOneOf } from "../../platform/model/record.ts";

export const INVENTORY_PERIODS = ["month", "week", "today", "all"] as const;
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
  const value = params.get("period");
  return value !== null && isOneOf(INVENTORY_PERIODS, value) ? value : "month";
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

export const STOCK_STATUSES = [
  "in_stock",
  "low_stock",
  "out_of_stock",
] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

const PERIOD_ZONE = "Asia/Ho_Chi_Minh";
const PERIOD_ZONE_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_DAYS = 7;
const MONDAY_OFFSET = 6;

const LOCAL_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: PERIOD_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function localDay(at: Date): { year: number; month: number; day: number } {
  if (Number.isNaN(at.getTime()))
    throw new Error("a period window needs a real instant");
  const parts = LOCAL_DAY.formatToParts(at);
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

function localMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - PERIOD_ZONE_OFFSET_MS);
}

export function periodWindow(
  period: InventoryPeriod,
  at: Date,
): { from: Date | null; to: Date } {
  if (period === "all") return { from: null, to: at };
  const { year, month, day } = localDay(at);
  const midnight = localMidnight(year, month, day);
  if (period === "today") return { from: midnight, to: at };
  if (period === "month")
    return { from: localMidnight(year, month, 1), to: at };
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const back = (weekday + MONDAY_OFFSET) % WEEK_DAYS;
  return { from: new Date(midnight.getTime() - back * DAY_MS), to: at };
}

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
