import {
  parsePrintType,
  parseProductGroup,
  parseQuantityMicros,
  parseUnitPrice,
  type PaymentMode,
  type PrintType,
  type ProductGroup,
} from "./order.ts";

export const QUOTATION_STATES = [
  "pending_price",
  "priced",
  "converted",
  "rejected",
  "expired",
  "cancel",
] as const;
export type QuotationState = (typeof QUOTATION_STATES)[number];

export const QUOTATION_PRODUCT_GROUPS: readonly ProductGroup[] = [
  "single_film_pouch",
  "laminated_pouch",
  "laminated_roll",
] as const;

const QUOTATION_VALIDITY_DAYS = 15;

export type QuotationErrorCode =
  | "quotation_not_found"
  | "invalid_quotation_state"
  | "quotation_not_convertible"
  | "invalid_moq"
  | "below_moq"
  | "invalid_customer"
  | "empty_order"
  | "line_missing_price"
  | "invalid_quantity"
  | "invalid_unit_price"
  | "invalid_tool_charge"
  | "mixed_product_group"
  | "mixed_print_type"
  | "mixed_spec"
  | "duplicate_name"
  | "missing_brand"
  | "missing_reason"
  | "invalid_color_count"
  | "invalid_spec"
  | "invalid_design_file";

export class QuotationError extends Error {
  readonly code: QuotationErrorCode;

  constructor(code: QuotationErrorCode, message: string) {
    super(message);
    this.name = "QuotationError";
    this.code = code;
  }
}

export function parseQuotationState(value: unknown): QuotationState {
  for (const state of QUOTATION_STATES) {
    if (value === state) return state;
  }
  throw new QuotationError(
    "invalid_quotation_state",
    `${String(value)} is not a quotation state`,
  );
}

export function parseQuoteProductGroup(value: unknown): ProductGroup {
  try {
    const group = parseProductGroup(value);
    if (!QUOTATION_PRODUCT_GROUPS.includes(group)) {
      throw new Error("tui_ngcs is not allowed on a quotation");
    }
    return group;
  } catch {
    throw new QuotationError(
      "mixed_product_group",
      `${String(value)} is not allowed on a quotation`,
    );
  }
}

export function parseQuotePrintType(value: unknown): PrintType {
  try {
    return parsePrintType(value);
  } catch {
    throw new QuotationError(
      "mixed_print_type",
      `${String(value)} is not a print type`,
    );
  }
}

export function parseQuoteQuantityMicros(
  value: unknown,
  productGroup: ProductGroup,
): number {
  try {
    return parseQuantityMicros(value, productGroup);
  } catch {
    throw new QuotationError(
      "invalid_quantity",
      "invalid quotation quantity for group UOM",
    );
  }
}

export function parseQuoteMoqMicros(
  value: unknown,
  productGroup: ProductGroup,
): number {
  try {
    return parseQuantityMicros(value, productGroup);
  } catch {
    throw new QuotationError(
      "invalid_moq",
      "MOQ must be positive and follow group UOM rules",
    );
  }
}

export function parseQuoteUnitPrice(value: unknown): number {
  try {
    const parsed = parseUnitPrice(value);
    if (parsed === null) throw new Error("required");
    return parsed;
  } catch {
    throw new QuotationError(
      "invalid_unit_price",
      "quoted unit price must be a positive integer",
    );
  }
}

export function parseNonNegIntTool(value: unknown, label: string): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed: unknown = typeof value === "string" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isInteger(parsed) || parsed < 0) {
    throw new QuotationError(
      "invalid_tool_charge",
      `${label} must be a non-negative integer`,
    );
  }
  return parsed;
}

export function parseColorCount(
  printType: PrintType,
  hasCylinder: boolean | null,
  rawColorCount: unknown,
): number | null {
  if (printType !== "rotogravure") return null;
  if (hasCylinder === true) {
    if (
      rawColorCount === null ||
      rawColorCount === undefined ||
      rawColorCount === ""
    )
      return null;
    const count: unknown =
      typeof rawColorCount === "string" ? Number(rawColorCount) : rawColorCount;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
      throw new QuotationError(
        "invalid_color_count",
        "color count must be >= 1 when supplied",
      );
    }
    return count;
  }
  const count: unknown =
    typeof rawColorCount === "string" ? Number(rawColorCount) : rawColorCount;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
    throw new QuotationError(
      "invalid_color_count",
      "rotogravure quote without cylinder requires >= 1 colors",
    );
  }
  return count;
}

const VN_DATE_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function expiresAtFromPriced(pricedAt: Date): Date {
  const vnDate = VN_DATE_PARTS.format(pricedAt);
  const [y, m, d] = vnDate.split("-").map(Number);
  if (!y || !m || !d) {
    return new Date(pricedAt.getTime() + QUOTATION_VALIDITY_DAYS * 86_400_000);
  }
  const endUtcMs =
    Date.UTC(y, m - 1, d + QUOTATION_VALIDITY_DAYS, 23, 59, 59, 999) -
    7 * 3_600_000;
  return new Date(endUtcMs);
}

export function isQuotationExpired(
  state: QuotationState,
  expiresAt: Date | null,
  now = new Date(),
): boolean {
  return (
    state === "priced" &&
    expiresAt !== null &&
    now.getTime() > expiresAt.getTime()
  );
}

export type QuotationLineView = {
  id: string;
  productId: string | null;
  productName: string;
  productFullName: string | null;
  quantityMicros: number;
  quantity: number;
  moqMicros: number | null;
  moq: number | null;
  unitPrice: number | null;
  spec: Record<string, unknown>;
  convertedProductId: string | null;
};

export type QuotationView = {
  id: string;
  code: string;
  customer: {
    id: string;
    code: string;
    name: string;
    fullName?: string | null;
    paymentMode: PaymentMode;
  };
  salesperson: string | null;
  brand: string | null;
  productGroup: ProductGroup;
  printType: PrintType;
  hasCylinder: boolean | null;
  colorCount: number | null;
  cylinderQuantity: number;
  cylinderUnitPrice: number;
  plateFee: number;
  toolAmount: number;
  designFileKey: string | null;
  note: string | null;
  state: QuotationState;
  effectiveState: QuotationState;
  rejectionReason: string | null;
  pricedAt: string | null;
  expiresAt: string | null;
  convertedOrderId: string | null;
  convertedOrderCode: string | null;
  createdAt: string;
  updatedAt: string;
  lines: QuotationLineView[];
};

export function stockSteeringLines(
  quote: Pick<QuotationView, "printType" | "lines">,
) {
  return quote.printType === "rotogravure"
    ? quote.lines.filter((line) => line.spec.strictSize !== true)
    : [];
}

/** Estimates a single-lane pouch web across the two faces and side folds. */
export function quotationFilmWidthMm(
  group: ProductGroup,
  spec: QuotationLineView["spec"],
): number {
  const width = spec[group === "laminated_roll" ? "webWidthMm" : "widthMm"];
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) {
    return 0;
  }
  if (group === "laminated_roll") return width;
  const sideGusset = spec.sideGussetMm;
  return 2 * (width + (typeof sideGusset === "number" ? sideGusset : 0));
}
