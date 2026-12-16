import {
  physicalSpecsEqual,
  readCustomer,
  readProducts,
  type CatalogProduct,
  type ProductSpec,
} from "../../catalog/public.ts";
import {
  asArray,
  asInteger,
  asRecord,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import {
  CUSTOM_OWNED_GROUPS,
  SalesError,
  needsBrand,
  orderPrintType,
  parseOrderType,
  parseQuantityMicros,
  parseUnitPrice,
  validateOrderCohesion,
  validateToolCharge,
  type OrderType,
} from "../model/order.ts";
import { ownOrder } from "./session.ts";

type ParsedLine = {
  product: CatalogProduct;
  quantityMicros: number;
  unitPrice: number;
  deliveryDate: string | null;
  designFileKey: string | null;
};

export function parseToolAmount(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const amount = asInteger(value, (message) => {
    throw new SalesError("invalid_tool_charge", message);
  });
  if (amount < 0) {
    throw new SalesError(
      "invalid_tool_charge",
      "a tool amount is a whole number at zero or above",
    );
  }
  return amount;
}

function productIdOf(line: unknown): string {
  if (typeof line !== "object" || line === null) return "";
  if (!("productId" in line)) return "";
  const productId: unknown = line.productId;
  return typeof productId === "string" ? productId : "";
}

export function assertSalesLinePrice(
  role: string,
  product: CatalogProduct,
  suppliedPrice: number | null,
): void {
  if (
    role !== "sales" ||
    suppliedPrice === null ||
    product.sellingPrice === null
  )
    return;
  if (product.productGroup === "tui_ngcs") {
    if (suppliedPrice < product.sellingPrice) {
      throw new SalesError(
        "invalid_unit_price",
        "sales cannot price a tui_ngcs line below its catalog selling price",
      );
    }
    return;
  }
  if (suppliedPrice !== product.sellingPrice) {
    throw new SalesError(
      "invalid_unit_price",
      "sales inherits catalog selling price on custom and bulk non-stock products",
    );
  }
}

export function hasMixedPhysicalSpecs(specs: readonly ProductSpec[]): boolean {
  const baseSpec = specs[0];
  if (!baseSpec) return false;
  return specs.slice(1).some((spec) => !physicalSpecsEqual(baseSpec, spec));
}

function parseLineInput(
  raw: unknown,
  products: Map<string, CatalogProduct>,
  role: string,
): ParsedLine {
  const body = asRecord(raw, (message) => {
    throw new SalesError("invalid_quantity", message);
  });
  const productId = typeof body.productId === "string" ? body.productId : "";
  const product = products.get(productId);
  if (!product)
    throw new SalesError(
      "product_not_found",
      `${productId} names no stored product`,
    );
  if (!product.active) {
    throw new SalesError(
      "product_not_saleable",
      `${product.code} left the active list`,
    );
  }
  const quantityMicros = parseQuantityMicros(
    body.quantity,
    product.productGroup,
  );
  const suppliedPrice = parseUnitPrice(body.unitPrice ?? null);
  assertSalesLinePrice(role, product, suppliedPrice);
  const price = suppliedPrice ?? product.sellingPrice;
  if (price === null || price <= 0) {
    throw new SalesError(
      "line_missing_price",
      `${product.name} has no catalog selling price yet`,
    );
  }
  return {
    product,
    quantityMicros,
    unitPrice: price,
    deliveryDate: textOrNull(body.deliveryDate),
    designFileKey:
      product.printType === "no_print" ? null : textOrNull(body.designFileKey),
  };
}

export type CreateInput = {
  customer: NonNullable<Awaited<ReturnType<typeof readCustomer>>>;
  parsed: ParsedLine[];
  brand: string | null;
  note: string | null;
  orderType: OrderType | null;
  designFileKey: string | null;
  tool: {
    cylinderQuantity: number;
    cylinderUnitPrice: number;
    plateFee: number;
  };
};

export async function parseCreateInput(
  env: Env,
  session: { role: string; employeeId: string },
  raw: Record<string, unknown>,
): Promise<CreateInput> {
  if (typeof raw.customerId !== "string") {
    throw new SalesError("invalid_customer", "an order names its customer");
  }
  const customer = await readCustomer(env, raw.customerId);
  if (!customer || !customer.active) {
    throw new SalesError(
      "invalid_customer",
      `${String(raw.customerId)} is no active customer`,
    );
  }
  if (!ownOrder(session.role, session.employeeId, customer.salespersonId)) {
    throw new SalesError(
      "invalid_customer",
      "that customer belongs to another book",
    );
  }
  const rawLines =
    raw.lines === undefined
      ? []
      : asArray(raw.lines, (message) => {
          throw new SalesError("empty_order", message);
        });
  if (rawLines.length === 0)
    throw new SalesError("empty_order", "an order carries at least one line");
  const ids = [...new Set(rawLines.map(productIdOf))];
  const products = await readProducts(env, ids);
  const parsed = rawLines.map((line) =>
    parseLineInput(line, products, session.role),
  );

  const cohesion = validateOrderCohesion(
    parsed.map((line) => ({
      productGroup: line.product.productGroup,
      printType: line.product.printType,
      route: null,
      productId: line.product.id,
    })),
    customer.id,
    products,
  );
  if (cohesion) throw new SalesError(cohesion, cohesion);
  const group = parsed[0]?.product.productGroup;
  if (
    group &&
    CUSTOM_OWNED_GROUPS.includes(group) &&
    hasMixedPhysicalSpecs(parsed.map((line) => line.product.spec))
  ) {
    throw new SalesError(
      "mixed_spec",
      "custom order lines must share one physical spec",
    );
  }

  const printType = orderPrintType(
    parsed.map((line) => ({
      productGroup: line.product.productGroup,
      printType: line.product.printType,
      route: null,
    })),
  );
  const isBulk = needsBrand(
    parsed.map((line) => ({ productGroup: line.product.productGroup })),
  );
  const brand = isBulk ? textOrNull(raw.brand) : null;
  if (isBulk && brand === null) {
    throw new SalesError("missing_brand", "bulk order needs a brand");
  }
  const note = textOrNull(raw.note);
  const orderType = parseOrderType(raw.orderType ?? null);
  const designFileKey =
    printType === "no_print" ? null : textOrNull(raw.designFileKey);
  const tool = {
    cylinderQuantity: parseToolAmount(raw.cylinderQuantity),
    cylinderUnitPrice: parseToolAmount(raw.cylinderUnitPrice),
    plateFee: parseToolAmount(raw.plateFee),
  };
  const allowOffsetPlateFee = parsed.some(
    (line) => line.product.pendingPlateFee > 0,
  );
  if (printType !== null) {
    const toolError = validateToolCharge(
      printType,
      orderType,
      tool,
      allowOffsetPlateFee,
    );
    if (toolError) throw new SalesError(toolError, toolError);
  }

  return { customer, parsed, brand, note, orderType, designFileKey, tool };
}
