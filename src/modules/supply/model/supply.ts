import { MICROS, parseMicrosQuantity } from "../../platform/model/micros.ts";
import { isOneOf, isRecord } from "../../platform/model/record.ts";

export { MICROS };
export { isOneOf, isRecord };

export const PURCHASE_ORIGINS = ["order", "stock"] as const;
export type PurchaseOrigin = (typeof PURCHASE_ORIGINS)[number];

export const PURCHASE_UNITS = ["van_phat", "blowing_machine"] as const;
export type PurchaseUnit = (typeof PURCHASE_UNITS)[number];

export const PURCHASE_LINE_KINDS = [
  "printed_film",
  "plain_film",
  "pouch",
  "accessory",
] as const;
export type PurchaseLineKind = (typeof PURCHASE_LINE_KINDS)[number];

export const ORIGIN_LINE_KINDS: Record<
  PurchaseOrigin,
  readonly PurchaseLineKind[]
> = {
  order: ["printed_film", "pouch"],
  stock: ["printed_film", "plain_film", "accessory"],
};

export const STOCK_UNITS = ["meter", "kg", "piece", "roll"] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

export const STOCK_WAREHOUSES = ["van_phat", "blowing_machine"] as const;
export type StockWarehouse = (typeof STOCK_WAREHOUSES)[number];

const PURCHASE_ORDER_STATES = [
  "ordered",
  "partial_receipt",
  "received",
  "cancel",
] as const;
export type PurchaseOrderState = (typeof PURCHASE_ORDER_STATES)[number];

const RECEIPT_STATES = ["receipt_draft", "receipt_done", "cancel"] as const;
export type ReceiptState = (typeof RECEIPT_STATES)[number];

export const RETURN_REASONS = ["wrong_spec", "damaged", "print_error"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

const PRINT_JOB_STATES = [
  "job_draft",
  "sent",
  "partial",
  "closed",
  "cancel",
] as const;
export type PrintJobState = (typeof PRINT_JOB_STATES)[number];

const PRINT_UNITS = ["piece", "kg"] as const;
export type PrintUnit = (typeof PRINT_UNITS)[number];

const STOCK_MOVES = [
  "receipt",
  "production_in",
  "issue",
  "issue_return",
  "scrap_in",
  "delivery",
  "supplier_return",
  "adjustment",
  "print_writeoff",
  "film_purchase_cancel",
] as const;
export type StockMove = (typeof STOCK_MOVES)[number];

const SUPPLY_ERROR_CODES = [
  "purchase_order_not_found",
  "receipt_not_found",
  "print_job_not_found",
  "order_not_found",
  "line_not_found",
  "invalid_origin",
  "invalid_unit",
  "invalid_partner",
  "invalid_purchase_line",
  "invalid_quantity",
  "invalid_unit_price",
  "invalid_order_state",
  "missing_route",
  "missing_reason",
  "purchase_order_locked",
  "invalid_purchase_order_state",
  "po_has_posted_receipts",
  "po_has_payments",
  "invalid_receipt_state",
  "invalid_return_qty",
  "invalid_return_reason",
  "missing_proof_photo",
  "negative_stock",
  "invalid_print_job_state",
  "print_qty_exceeds_order",
  "missing_print_price",
  "silk_supplier_missing",
  "print_job_has_returns",
  "invalid_photo",
  "photo_too_large",
] as const;
export type SupplyErrorCode = (typeof SUPPLY_ERROR_CODES)[number];

const NOT_FOUND: ReadonlySet<SupplyErrorCode> = new Set([
  "purchase_order_not_found",
  "receipt_not_found",
  "print_job_not_found",
  "order_not_found",
  "line_not_found",
]);

export class SupplyError extends Error {
  readonly code: SupplyErrorCode;

  constructor(code: SupplyErrorCode, message: string) {
    super(message);
    this.name = "SupplyError";
    this.code = code;
  }

  get status(): 400 | 404 | 413 {
    if (NOT_FOUND.has(this.code)) return 404;
    if (this.code === "photo_too_large") return 413;
    return 400;
  }
}

export function member<T extends string>(
  values: readonly T[],
  value: unknown,
): value is T {
  return typeof value === "string" && values.some((entry) => entry === value);
}

function checkEnum<T extends string>(
  values: readonly T[],
  code: SupplyErrorCode,
  value: unknown,
): T {
  if (!member(values, value)) {
    throw new SupplyError(code, `${String(value)} is not a known value`);
  }
  return value;
}

export function parsePurchaseOrigin(value: unknown): PurchaseOrigin {
  return checkEnum(PURCHASE_ORIGINS, "invalid_origin", value);
}

export function parsePurchaseUnit(value: unknown): PurchaseUnit {
  return checkEnum(PURCHASE_UNITS, "invalid_unit", value);
}

export function parsePurchaseLineKind(value: unknown): PurchaseLineKind {
  return checkEnum(PURCHASE_LINE_KINDS, "invalid_purchase_line", value);
}

export function parseStockUnit(value: unknown): StockUnit {
  return checkEnum(STOCK_UNITS, "invalid_unit", value);
}

export function parseReceiptState(value: unknown): ReceiptState {
  return checkEnum(RECEIPT_STATES, "invalid_receipt_state", value);
}

export function parseReturnReason(value: unknown): ReturnReason | null {
  if (value === null) return null;
  return checkEnum(RETURN_REASONS, "invalid_return_reason", value);
}

export function parsePrintJobState(value: unknown): PrintJobState {
  return checkEnum(PRINT_JOB_STATES, "invalid_print_job_state", value);
}

export function parsePrintUnit(value: unknown): PrintUnit {
  return checkEnum(PRINT_UNITS, "invalid_unit", value);
}

function wholeUnit(unit: StockUnit): boolean {
  return unit === "piece" || unit === "roll";
}

export function parseMicros(
  value: unknown,
  unit: StockUnit,
  allowZero = false,
): number {
  return parseMicrosQuantity(value, {
    allowZero,
    wholeOnly: wholeUnit(unit),
    fail: (message) => {
      throw new SupplyError("invalid_quantity", message);
    },
  });
}

export function parsePrice(value: unknown): number {
  const num = typeof value === "string" ? Number(value.trim()) : value;
  if (typeof num !== "number" || !Number.isInteger(num) || num <= 0) {
    throw new SupplyError(
      "invalid_unit_price",
      "unit price is a whole number above zero",
    );
  }
  if (!Number.isSafeInteger(num)) {
    throw new SupplyError(
      "invalid_unit_price",
      "Đơn giá vượt quá giới hạn số nguyên an toàn",
    );
  }
  return num;
}

export function toQuantity(micros: number): number {
  return micros / MICROS;
}

export function lineAmount(micros: number, unitPrice: number): number {
  return Math.round((micros * unitPrice) / MICROS);
}

export function withVatRate(exVat: number, vatRate: number): number {
  return Math.round((exVat * (100 + vatRate)) / 100);
}

type PurchaseLineProgress = {
  orderedMicros: number;
  netReceivedMicros: number;
};

type PurchaseOrderFlags = { closed: boolean; cancelled: boolean };

export function purchaseOrderState(
  flags: PurchaseOrderFlags,
  lines: readonly PurchaseLineProgress[],
): PurchaseOrderState {
  if (flags.cancelled) return "cancel";
  if (flags.closed) return "received";
  if (
    lines.length > 0 &&
    lines.every((line) => line.netReceivedMicros >= line.orderedMicros)
  ) {
    return "received";
  }
  if (lines.some((line) => line.netReceivedMicros > 0))
    return "partial_receipt";
  return "ordered";
}

export function purchaseLineBasis(
  state: PurchaseOrderState,
  line: PurchaseLineProgress,
): number {
  if (state === "cancel") return 0;
  if (state === "received") return line.netReceivedMicros;
  return Math.max(line.orderedMicros, line.netReceivedMicros);
}

export function purchaseOrderAmount(
  state: PurchaseOrderState,
  vatRate: number,
  lines: readonly (PurchaseLineProgress & { unitPrice: number })[],
): number {
  const exVat = lines.reduce(
    (sum, line) =>
      sum + lineAmount(purchaseLineBasis(state, line), line.unitPrice),
    0,
  );
  return withVatRate(exVat, vatRate);
}

type PrintLineProgress = {
  sentMicros: number;
  returnedMicros: number;
  damagedMicros: number;
};

export function printJobStateAfterReturns(
  lines: readonly PrintLineProgress[],
): PrintJobState {
  const done = lines.every(
    (line) => line.returnedMicros + line.damagedMicros >= line.sentMicros,
  );
  if (done) return "closed";
  return lines.some((line) => line.returnedMicros + line.damagedMicros > 0)
    ? "partial"
    : "sent";
}

export function printJobAmount(
  state: PrintJobState,
  lines: readonly (PrintLineProgress & { unitPrice: number | null })[],
): number {
  if (state === "cancel") return 0;
  return lines.reduce(
    (sum, line) => sum + lineAmount(line.returnedMicros, line.unitPrice ?? 0),
    0,
  );
}

export function printOutstandingMicros(line: PrintLineProgress): number {
  return line.sentMicros - line.returnedMicros - line.damagedMicros;
}

export const ACTIVE_PURCHASE_STATES: readonly PurchaseOrderState[] = [
  "ordered",
  "partial_receipt",
];
export const ACTIVE_PRINT_JOB_STATES: readonly PrintJobState[] = [
  "job_draft",
  "sent",
  "partial",
];
