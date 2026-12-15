import { MICROS, parseMicrosQuantity } from "../../platform/model/micros.ts";
import type { ToolChargeView } from "./tool-charge.ts";

const VAT_RATE = 8;

export const QUANTITY_MICROS_SCALE = MICROS;

export const ORDER_STATES = ["draft", "sale", "cancel"] as const;
export type OrderState = (typeof ORDER_STATES)[number];

export const ORDER_TYPES = ["new_print", "reprint", "reprint_edit"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const PRODUCT_GROUPS = [
  "laminated_pouch",
  "laminated_roll",
  "single_film_pouch",
  "tui_ngcs",
] as const;
export type ProductGroup = (typeof PRODUCT_GROUPS)[number];

export const PRINT_TYPES = [
  "no_print",
  "silk_screen",
  "rotogravure",
  "offset",
] as const;
export type PrintType = (typeof PRINT_TYPES)[number];

export const ROUTES = ["in_house", "combine", "trading"] as const;
export type Route = (typeof ROUTES)[number];

export const STOCK_BULK_GROUPS: readonly ProductGroup[] = [
  "tui_ngcs",
  "single_film_pouch",
];
export const CUSTOM_OWNED_GROUPS: readonly ProductGroup[] = [
  "laminated_pouch",
  "laminated_roll",
];

export function isCustomOwnedGroup(group: ProductGroup): boolean {
  return CUSTOM_OWNED_GROUPS.includes(group);
}

export type SalesErrorCode =
  | "invalid_customer"
  | "invalid_customer_product"
  | "invalid_quantity"
  | "invalid_unit_price"
  | "invalid_route"
  | "product_not_found"
  | "product_not_saleable"
  | "line_missing_price"
  | "missing_brand"
  | "mixed_product_group"
  | "mixed_print_type"
  | "mixed_spec"
  | "missing_route"
  | "missing_design_file"
  | "missing_reason"
  | "amount_below_paid"
  | "print_tool_unpaid"
  | "gate1_prepaid_unpaid"
  | "gate2_receivable_unpaid"
  | "delivery_unpaid"
  | "live_children"
  | "line_locked_by_child"
  | "price_locked_after_sale"
  | "invalid_order_type"
  | "invalid_tool_charge"
  | "self_approval"
  | "invalid_tool_charge_state"
  | "tool_charge_not_found"
  | "empty_order"
  | "order_not_found"
  | "line_not_found"
  | "voucher_not_found"
  | "invalid_order_state"
  | "design_file_too_large"
  | "invalid_design_file"
  | "photo_required"
  | "silk_job_pending"
  | "invalid_voucher_state"
  | "missing_proof_photo"
  | "no_permission";

export class SalesError extends Error {
  readonly code: SalesErrorCode;

  constructor(code: SalesErrorCode, message: string) {
    super(message);
    this.name = "SalesError";
    this.code = code;
  }

  get status(): 400 | 403 | 404 | 409 | 413 {
    if (this.code === "no_permission") return 403;
    if (
      this.code === "product_not_found" ||
      this.code === "order_not_found" ||
      this.code === "voucher_not_found" ||
      this.code === "tool_charge_not_found"
    ) {
      return 404;
    }
    if (this.code === "live_children") return 409;
    if (this.code === "design_file_too_large") return 413;
    return 400;
  }
}

type PricedLine = {
  quantity: number;
  quantityMicros?: number;
  unitPrice: number | null;
};

type ToolCharge = {
  cylinderQuantity: number;
  cylinderUnitPrice: number;
  plateFee: number;
};

type RoutedLine = {
  productGroup: ProductGroup;
  printType: PrintType;
  route: Route | null;
};

export function allowsDecimalQuantity(group: ProductGroup): boolean {
  return group === "laminated_roll" || group === "single_film_pouch";
}

export function microsToQuantity(micros: number): number {
  return micros / QUANTITY_MICROS_SCALE;
}

export function parseQuantityMicros(
  value: unknown,
  productGroup: ProductGroup,
): number {
  return parseMicrosQuantity(value, {
    wholeOnly: !allowsDecimalQuantity(productGroup),
    fail: (message) => {
      throw new SalesError("invalid_quantity", message);
    },
  });
}

export function formatMicrosQuantity(micros: number): string {
  const whole = Math.floor(micros / QUANTITY_MICROS_SCALE);
  const rem = micros % QUANTITY_MICROS_SCALE;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(6, "0").replace(/0+$/, "")}`;
}

export function parseQuantity(
  value: unknown,
  productGroup: ProductGroup = "tui_ngcs",
): number {
  return microsToQuantity(parseQuantityMicros(value, productGroup));
}

export function lineGoodsFromMicros(
  quantityMicros: number,
  unitPrice: number,
): number {
  return Math.round((quantityMicros * unitPrice) / QUANTITY_MICROS_SCALE);
}

function lineGoods(quantity: number, unitPrice: number): number {
  return Math.round(quantity * unitPrice);
}

export function toolTotal(tool: ToolCharge): number {
  return tool.cylinderQuantity * tool.cylinderUnitPrice + tool.plateFee;
}

export function withVat(exVat: number): number {
  return Math.round(exVat * (1 + VAT_RATE / 100));
}

export function orderTotal(goods: number, tool: number): number {
  return withVat(goods + tool);
}

export function linesGoodsTotal(
  lines: readonly {
    quantity: number;
    quantityMicros?: number;
    unitPrice: number;
  }[],
): number {
  return lines.reduce(
    (sum, line) =>
      sum +
      (line.quantityMicros !== undefined
        ? lineGoodsFromMicros(line.quantityMicros, line.unitPrice)
        : lineGoods(line.quantity, line.unitPrice)),
    0,
  );
}

export function settlementTotal(
  lines: readonly {
    quantity: number;
    quantityMicros?: number;
    unitPrice: number;
  }[],
  tool: number,
): number {
  return orderTotal(linesGoodsTotal(lines), tool);
}

export function requiredDeposit(
  printType: PrintType | null,
  goods: number,
  tool: number,
): number | null {
  if (printType === null) return null;
  const goodsVat = withVat(goods);
  if (printType === "rotogravure") {
    const cylVat = withVat(tool);
    return Math.round(goodsVat / 2) + cylVat;
  }
  if (printType === "offset") {
    return Math.round(withVat(goods + tool) / 2);
  }
  return Math.round(goodsVat / 2);
}

export function gate1Refusal(
  paymentMode: PaymentMode,
  printType: PrintType | null,
  goods: number,
  tool: number,
  paid: number,
): SalesErrorCode | null {
  if (paymentMode === "postpaid" || paymentMode === "credit") return null;
  const deposit = requiredDeposit(printType, goods, tool);
  if (deposit === null) return null;
  if (printType === "rotogravure" && tool > 0) {
    const cylVat = withVat(tool);
    if (paid < cylVat) return "print_tool_unpaid";
  }
  if (paid < deposit) return "gate1_prepaid_unpaid";
  return null;
}

export function gate2Refusal(
  paymentMode: PaymentMode,
  orderReceivable: number,
): SalesErrorCode | null {
  if (paymentMode === "credit") return null;
  if (orderReceivable !== 0) return "gate2_receivable_unpaid";
  return null;
}

type CanDeliverInput = {
  paymentMode: PaymentMode;
  paidMicros: number;
  totalMicros: number;
};

type CanDeliverResult = { ok: true } | { ok: false; code: "delivery_unpaid" };

export function canDeliver(input: CanDeliverInput): CanDeliverResult {
  if (input.paymentMode === "credit") return { ok: true };
  if (input.paidMicros >= input.totalMicros) return { ok: true };
  return { ok: false, code: "delivery_unpaid" };
}

export function orderProductGroup(
  lines: Pick<RoutedLine, "productGroup">[],
): ProductGroup | null {
  const groups = [...new Set(lines.map((line) => line.productGroup))];
  return groups.length === 1 ? (groups[0] ?? null) : null;
}

export function orderPrintType(
  lines: Pick<RoutedLine, "printType">[],
): PrintType | null {
  const kinds = [...new Set(lines.map((line) => line.printType))];
  return kinds.length === 1 ? (kinds[0] ?? null) : null;
}

export function resolveRoute(line: RoutedLine): string {
  return line.productGroup === "laminated_pouch"
    ? (line.route ?? "")
    : line.productGroup;
}

export function isSingleRoute(lines: RoutedLine[]): boolean {
  const resolved = lines.map(resolveRoute);
  return resolved.every((route) => route !== "" && route === resolved[0]);
}

export function needsBrand(lines: Pick<RoutedLine, "productGroup">[]): boolean {
  return lines.some((line) => STOCK_BULK_GROUPS.includes(line.productGroup));
}

export function isPrinted(lines: Pick<RoutedLine, "printType">[]): boolean {
  return lines.some((line) => line.printType !== "no_print");
}

export function validateToolCharge(
  printType: PrintType,
  orderType: OrderType | null,
  tool: ToolCharge,
  allowOffsetPlateFee: boolean,
): SalesErrorCode | null {
  if (printType === "no_print") {
    if (orderType !== null) return "invalid_order_type";
    if (
      tool.cylinderQuantity !== 0 ||
      tool.cylinderUnitPrice !== 0 ||
      tool.plateFee !== 0
    ) {
      return "invalid_tool_charge";
    }
    return null;
  }
  if (orderType === null) return "invalid_order_type";
  if (printType === "silk_screen") {
    if (
      tool.cylinderQuantity !== 0 ||
      tool.cylinderUnitPrice !== 0 ||
      tool.plateFee !== 0
    ) {
      return "invalid_tool_charge";
    }
    return null;
  }
  if (printType === "rotogravure") {
    if (tool.plateFee !== 0) return "invalid_tool_charge";
    if (orderType !== "new_print") {
      if (tool.cylinderQuantity !== 0 || tool.cylinderUnitPrice !== 0)
        return "invalid_tool_charge";
      return null;
    }
    if (tool.cylinderQuantity < 0 || tool.cylinderUnitPrice < 0)
      return "invalid_tool_charge";
    if (tool.cylinderQuantity === 0 && tool.cylinderUnitPrice > 0)
      return "invalid_tool_charge";
    return null;
  }
  if (
    tool.cylinderQuantity !== 0 ||
    tool.cylinderUnitPrice !== 0 ||
    tool.plateFee < 0
  ) {
    return "invalid_tool_charge";
  }
  if (
    tool.plateFee > 0 &&
    (!allowOffsetPlateFee || orderType !== "new_print")
  ) {
    return "invalid_tool_charge";
  }
  return null;
}

type ChildQuantities = {
  received: number[];
  produced: number[];
  delivered: number[];
};

type LineLedger = {
  ordered: number;
  received: number;
  produced: number;
  delivered: number;
  settled: number;
  remaining: number;
  openWorkOrders: number;
};

export type LineProduction = {
  producedMicros: number;
  openWorkOrders: number;
};

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function settledQuantityMicros(
  orderedMicros: number,
  producedMicros: number,
  openWorkOrders = 0,
): number {
  if (openWorkOrders > 0) return orderedMicros;
  return producedMicros > 0 ? producedMicros : orderedMicros;
}

export function lineLedger(
  ordered: number,
  children: ChildQuantities,
  openWorkOrders = 0,
): LineLedger {
  const received = sum(children.received);
  const produced = sum(children.produced);
  const delivered = sum(children.delivered);
  const settled =
    settledQuantityMicros(
      Math.round(ordered * QUANTITY_MICROS_SCALE),
      Math.round(produced * QUANTITY_MICROS_SCALE),
      openWorkOrders,
    ) / QUANTITY_MICROS_SCALE;
  return {
    ordered,
    received,
    produced,
    delivered,
    settled,
    remaining: Math.max(0, settled - delivered),
    openWorkOrders,
  };
}

export function isLineFull(
  ledger: Pick<LineLedger, "delivered" | "settled" | "openWorkOrders">,
): boolean {
  return ledger.openWorkOrders <= 0 && ledger.delivered >= ledger.settled;
}

export function isCompleted(allFull: boolean, receivable: number): boolean {
  return allFull && receivable <= 0;
}

type SaleProduct = {
  hasBom: boolean;
  active: boolean;
  hasTag: boolean;
  customerId: string | null;
  pendingPlateFee: number;
};

export type ConfirmContext = {
  customerId: string;
  paymentMode: PaymentMode;
  brand: string | null;
  designFileKey: string | null;
  orderType: OrderType | null;
  lockFileKey: string | null;
  tool: ToolCharge;
  orderPaid: number;
  products: Map<string, SaleProduct>;
};

export function validateOrderCohesion(
  lines: (RoutedLine & { productId: string })[],
  customerId: string,
  products: Map<string, Pick<SaleProduct, "active" | "customerId">>,
): SalesErrorCode | null {
  if (lines.length === 0) return "empty_order";
  if (orderProductGroup(lines) === null) return "mixed_product_group";
  if (orderPrintType(lines) === null) return "mixed_print_type";
  for (const line of lines) {
    const product = products.get(line.productId);
    if (!product || !product.active) return "product_not_saleable";
    if (
      isCustomOwnedGroup(line.productGroup) &&
      product.customerId !== null &&
      product.customerId !== customerId
    ) {
      return "invalid_customer_product";
    }
  }
  return null;
}

export function confirmGate(
  lines: (RoutedLine &
    PricedLine & { productId: string; designFileKey?: string | null })[],
  context: ConfirmContext,
): SalesErrorCode | null {
  const cohesion = validateOrderCohesion(
    lines,
    context.customerId,
    context.products,
  );
  if (cohesion) return cohesion;
  if (lines.some((line) => line.unitPrice === null || line.unitPrice <= 0))
    return "line_missing_price";
  let allowOffsetPlateFee = false;
  for (const line of lines) {
    const product = context.products.get(line.productId);
    if (product === undefined || !product.active) return "product_not_saleable";
    if (line.productGroup === "tui_ngcs" && !product.hasBom)
      return "product_not_saleable";
    if (product.pendingPlateFee > 0) allowOffsetPlateFee = true;
  }
  if (needsBrand(lines) && (context.brand ?? "").trim() === "")
    return "missing_brand";
  const printType = orderPrintType(lines);
  if (printType === null) return "mixed_print_type";
  const toolError = validateToolCharge(
    printType,
    context.orderType,
    context.tool,
    allowOffsetPlateFee,
  );
  if (toolError) return toolError;
  if (isPrinted(lines)) {
    const resolvedDesign =
      (context.designFileKey ?? "").trim() ||
      (context.lockFileKey ?? "").trim();
    const everyLineHasDesign = lines.every(
      (line) => (line.designFileKey ?? "").trim() !== "",
    );
    if (resolvedDesign === "" && !everyLineHasDesign)
      return "missing_design_file";
  }
  const goods = lines.reduce(
    (sum, line) =>
      sum +
      (line.quantityMicros !== undefined
        ? lineGoodsFromMicros(line.quantityMicros, line.unitPrice ?? 0)
        : lineGoods(line.quantity, line.unitPrice ?? 0)),
    0,
  );
  const tool = toolTotal(context.tool);
  return gate1Refusal(
    context.paymentMode,
    printType,
    goods,
    tool,
    context.orderPaid,
  );
}

export function parseUnitPrice(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const price: unknown = typeof value === "string" ? Number(value) : value;
  if (typeof price !== "number" || !Number.isInteger(price) || price <= 0) {
    throw new SalesError(
      "invalid_unit_price",
      "a unit price is empty or a whole number above zero",
    );
  }
  return price;
}

export const PAYMENT_MODES = ["prepaid", "postpaid", "credit"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export function parsePaymentMode(value: unknown): PaymentMode {
  const found = PAYMENT_MODES.find((mode) => mode === value);
  if (found === undefined)
    throw new Error(`${String(value)} is not a payment mode`);
  return found;
}

export function parseRoute(value: unknown): Route | null {
  if (value === null || value === undefined || value === "") return null;
  for (const route of ROUTES) {
    if (value === route) return route;
  }
  throw new SalesError(
    "invalid_route",
    "a route is in_house, combine, or trading",
  );
}

export function parseOrderType(value: unknown): OrderType | null {
  if (value === null || value === undefined || value === "") return null;
  for (const orderType of ORDER_TYPES) {
    if (value === orderType) return orderType;
  }
  throw new SalesError(
    "invalid_order_type",
    "an order type is new_print, reprint, or reprint_edit",
  );
}

export function parseOrderState(value: unknown): OrderState {
  for (const state of ORDER_STATES) {
    if (value === state) return state;
  }
  throw new SalesError(
    "invalid_order_state",
    `${String(value)} is not a draft, sale, or cancel state`,
  );
}

export function parseProductGroup(value: unknown): ProductGroup {
  for (const group of PRODUCT_GROUPS) {
    if (value === group) return group;
  }
  throw new SalesError(
    "product_not_found",
    `${String(value)} is no known product group`,
  );
}

export function parsePrintType(value: unknown): PrintType {
  for (const printType of PRINT_TYPES) {
    if (value === printType) return printType;
  }
  throw new SalesError(
    "product_not_found",
    `${String(value)} is no known print type`,
  );
}

export const LIVE_CHILD_KINDS = [
  "delivery",
  "print_job_line",
  "work_order",
  "purchase_order",
  "receipt",
] as const;

type LiveChildKind = (typeof LIVE_CHILD_KINDS)[number];

export type LiveChild = {
  kind: LiveChildKind;
  id: string | null;
  code: string | null;
  at: number;
};

export type OrderLineView = {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  productFullName: string | null;
  productGroup: ProductGroup;
  printType: PrintType;
  route: Route | null;
  quantity: number;
  quantityMicros: number;
  unitPrice: number | null;
  lineAmount: number;
  deliveryDate: string | null;
  designFileKey: string | null;
  bomVersion: number | null;
  ledger: {
    ordered: number;
    received: number;
    produced: number;
    delivered: number;
    settled: number;
    remaining: number;
    openWorkOrders: number;
  };
  lineFull: boolean;
};

export type OrderView = {
  id: string;
  code: string;
  quotationId: string | null;
  quotationCode: string | null;
  customer: {
    id: string;
    code: string;
    name: string;
    fullName?: string | null;
    taxCode: string | null;
    contactPhone: string | null;
    shippingAddress: string | null;
  };
  salesperson: string | null;
  brand: string | null;
  paymentMode: PaymentMode;
  vatRate: number;
  productGroup: ProductGroup | null;
  printType: PrintType | null;
  route: Route | null;
  orderType: OrderType | null;
  designFileKey: string | null;
  state: OrderState;
  createdAt: string;
  updatedAt: string;
  hasLiveChildren: boolean;
  invoiced: boolean;
  invoiceNumber: string | null;
  note: string | null;
  hasPendingPlateFee: boolean;
  tool: {
    cylinderQuantity: number;
    cylinderUnitPrice: number;
    plateFee: number;
  };
  lines: OrderLineView[];
  goods: number;
  toolAmount: number;
  toolCharges: ToolChargeView[];
  toolChargeAmount: number;
  orderTotal: number;
  settlementTotal: number;
  amountToCollect: number;
  orderPaid: number;
  orderReceivable: number;
  refundDue: number;
  requiredDeposit: number | null;
  missingPrice: boolean;
  singleRoute: boolean;
  needsBrand: boolean;
  printed: boolean;
  full: boolean;
  completed: boolean;
};

/** External (printout/export) product name: full name when present, else the short name. */
export function externalProductName(line: {
  productName: string;
  productFullName?: string | null | undefined;
}): string {
  const full = line.productFullName?.trim() ?? "";
  return full === "" ? line.productName : full;
}

export function orderSummary(
  order: Pick<OrderView, "brand" | "needsBrand" | "lines">,
): string {
  const cleanBrand = (order.brand ?? "").trim();
  if (order.needsBrand || cleanBrand !== "") {
    return cleanBrand || "—";
  }
  const primary = order.lines[0]?.productName ?? "";
  if (primary === "") return "—";
  return order.lines.length > 1
    ? `${primary} (+${order.lines.length - 1})`
    : primary;
}
