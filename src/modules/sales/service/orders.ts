import { asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { listSalespeople } from "../../access/public.ts";
import {
  listCustomers,
  readCustomer,
  readProducts,
} from "../../catalog/public.ts";
import { readPaidAmountsForOrders } from "../../cash/public.ts";
import {
  InputError,
  isInputError,
  allocateCode,
  readBody,
  type Env,
} from "../../platform/public.ts";
import {
  quotation,
  quotationLine,
  salesOrder,
  salesOrderLine,
} from "../schema.ts";
import {
  SalesError,
  isSingleRoute,
  microsToQuantity,
  orderProductGroup,
  parseOrderState,
  parseOrderType,
  parsePaymentMode,
  parsePrintType,
  parseProductGroup,
  parseRoute,
  type OrderType,
  type PaymentMode,
  type OrderView,
  type PrintType,
  type Route,
  type LiveChild,
  type ProductGroup,
  type SalesErrorCode,
} from "../model/order.ts";
import {
  buildOrderView,
  type StoredLine,
  type StoredOrder,
} from "./order-view.ts";
import { parseCreateInput, type CreateInput } from "./order-create-input.ts";
import { readDeliveredMicros } from "./delivered.ts";
import { readLineProduction } from "./line-ledger.ts";
import { liveChildrenForSalesOrders } from "./live-children.ts";
import { readChargesForOrders } from "./tool-charge-read.ts";
import { resolveDesignFileKey } from "./uploads.ts";
import {
  allowed,
  forbidden,
  json,
  mayOpen,
  ownOrder,
  sessionFor,
  unauthorized,
} from "./session.ts";

const DRAFT_ACTION = "create_or_edit_draft" as const;

const D1_MAX_PARAMS = 100;

function chunkOf(values: string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let start = 0; start < values.length; start += size) {
    chunks.push(values.slice(start, start + size));
  }
  return chunks;
}

export function dbFor(env: Env) {
  return drizzle(env.DB, {
    schema: { quotation, quotationLine, salesOrder, salesOrderLine },
  });
}

export function fail(error: SalesError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  return json({ error: error.code }, error.status);
}

function failCode(code: SalesErrorCode): Response {
  return fail(new SalesError(code, code));
}

function asOrder(
  row: typeof salesOrder.$inferSelect,
  liveChildren: LiveChild[],
): StoredOrder {
  return {
    id: row.id,
    code: row.code,
    quotationId: row.quotationId ?? null,
    customerId: row.customerId,
    brand: row.brand,
    paymentMode: parsePaymentMode(row.paymentMode),
    vatRate: row.vatRate,
    orderType: row.orderType === null ? null : parseOrderType(row.orderType),
    designFileKey: row.designFileKey,
    state: parseOrderState(row.state),
    createdAt: row.createdAt,
    liveChildren,
    invoiced: row.invoiced ?? false,
    invoiceNumber: row.invoiceNumber ?? null,
    note: row.note ?? null,
    cylinderQuantity: row.cylinderQuantity,
    cylinderUnitPrice: row.cylinderUnitPrice,
    plateFee: row.plateFee,
    updatedAt: row.updatedAt,
  };
}

function asLine(row: typeof salesOrderLine.$inferSelect): StoredLine {
  return {
    id: row.id,
    orderId: row.orderId,
    productId: row.productId,
    productName: row.productName,
    productGroup: parseProductGroup(row.productGroup),
    printType: parsePrintType(row.printType),
    route: parseRoute(row.route),
    quantity: microsToQuantity(row.quantityMicros),
    quantityMicros: row.quantityMicros,
    unitPrice: row.unitPrice,
    deliveryDate: row.deliveryDate,
    designFileKey: row.designFileKey ?? null,
    specJson: row.specJson,
    bomVersion: row.bomVersion,
  };
}

export async function loadBundle(env: Env, orderId: string) {
  const db = dbFor(env);
  const found = await db
    .select()
    .from(salesOrder)
    .where(eq(salesOrder.id, orderId))
    .get();
  if (!found) return null;
  const [children, lineRows] = await Promise.all([
    liveChildrenForSalesOrders(env, [found.id]),
    db
      .select()
      .from(salesOrderLine)
      .where(eq(salesOrderLine.orderId, orderId))
      .all(),
  ]);
  const order = asOrder(found, children.get(found.id) ?? []);
  const lines = lineRows.map(asLine);
  return { order, lines };
}

async function quotationCodesFor(
  env: Env,
  quotationIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (quotationIds.length === 0) return map;
  const rows = await dbFor(env)
    .select({ id: quotation.id, code: quotation.code })
    .from(quotation)
    .where(inArray(quotation.id, quotationIds))
    .all();
  for (const row of rows) map.set(row.id, row.code);
  return map;
}

export async function viewOf(
  env: Env,
  bundle: { order: StoredOrder; lines: StoredLine[] },
): Promise<OrderView> {
  const lineIds = bundle.lines.map((line) => line.id);
  const productIds = bundle.lines.map((line) => line.productId);
  const [customers, people, products, paidMap, production, delivered, charges] =
    await Promise.all([
      listCustomers(env),
      listSalespeople(env),
      readProducts(env, productIds),
      readPaidAmountsForOrders(env, [bundle.order.id]),
      readLineProduction(env, lineIds),
      readDeliveredMicros(env, lineIds),
      readChargesForOrders(env, [bundle.order.id]),
    ]);
  const customer = customers.find(
    (entry) => entry.id === bundle.order.customerId,
  );
  const salesperson =
    people.find((person) => person.id === customer?.salespersonId)?.name ??
    null;
  const codes = new Map<string, string>();
  const productFullNames = new Map<string, string | null>();
  const productNames = new Map<string, string>();
  let hasPendingPlateFee = false;
  for (const [id, product] of products) {
    codes.set(id, product.code);
    productFullNames.set(id, product.fullName);
    productNames.set(id, product.name);
    if (product.pendingPlateFee > 0) hasPendingPlateFee = true;
  }
  const quoteCodes = bundle.order.quotationId
    ? await quotationCodesFor(env, [bundle.order.quotationId])
    : new Map<string, string>();
  const toolCharges = charges.get(bundle.order.id) ?? [];
  return buildOrderView(
    bundle.order,
    {
      id: bundle.order.customerId,
      code: customer?.code ?? "",
      name: customer?.name ?? "",
      fullName: customer?.fullName ?? null,
      taxCode: customer?.taxCode ?? null,
      contactPhone: customer?.contactPhone ?? null,
      shippingAddress: customer?.shippingAddress ?? null,
    },
    salesperson,
    bundle.lines,
    codes,
    {
      orderPaid: paidMap.get(bundle.order.id) ?? 0,
      quotationCode: bundle.order.quotationId
        ? (quoteCodes.get(bundle.order.quotationId) ?? null)
        : null,
      hasPendingPlateFee,
      production,
      delivered,
      toolCharges,
      productFullNames,
      productNames,
    },
  );
}

export async function reloadOrder(
  env: Env,
  orderId: string,
): Promise<Response> {
  const fresh = await loadBundle(env, orderId);
  if (!fresh)
    return fail(new SalesError("order_not_found", `${orderId} names no order`));
  return json({ order: await viewOf(env, fresh) }, 200);
}

async function touchesForeignCustomer(
  env: Env,
  session: { role: string; employeeId: string },
  customerId: string,
): Promise<boolean> {
  if (session.role !== "sales") return false;
  const customer = await readCustomer(env, customerId);
  return (
    customer !== null &&
    customer.active &&
    !ownOrder(session.role, session.employeeId, customer.salespersonId)
  );
}

type ScopedBundle<B = NonNullable<Awaited<ReturnType<typeof loadBundle>>>> =
  | { kind: "missing" }
  | { kind: "outside"; bundle: B }
  | { kind: "ok"; bundle: B };

export async function scopedBundle(
  env: Env,
  session: { role: string; employeeId: string },
  orderId: string,
): Promise<ScopedBundle> {
  const bundle = await loadBundle(env, orderId);
  if (!bundle) return { kind: "missing" };
  const customer = await readCustomer(env, bundle.order.customerId);
  if (
    !ownOrder(session.role, session.employeeId, customer?.salespersonId ?? null)
  ) {
    return { kind: "outside", bundle };
  }
  return { kind: "ok", bundle };
}

type PersistOrderLineInput = {
  productId: string;
  productName: string;
  productGroup: ProductGroup;
  printType: PrintType;
  quantityMicros: number;
  unitPrice: number | null;
  deliveryDate: string | null;
  designFileKey: string | null;
  specJson: string;
};

type PersistOrderInput = {
  quotationId: string | null;
  customerId: string;
  brand: string | null;
  paymentMode: PaymentMode;
  orderType: OrderType | null;
  designFileKey: string | null;
  note: string | null;
  tool: {
    cylinderQuantity: number;
    cylinderUnitPrice: number;
    plateFee: number;
  };
  lines: readonly PersistOrderLineInput[];
};

export async function persistOrderRecord(
  env: Env,
  input: PersistOrderInput,
  now: Date = new Date(),
): Promise<{ id: string; code: string }> {
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "DH" },
    requestId: `sales-order:${id}`,
  });
  const db = dbFor(env);
  await db.insert(salesOrder).values({
    id,
    code: allocated.code,
    quotationId: input.quotationId,
    customerId: input.customerId,
    brand: input.brand,
    paymentMode: input.paymentMode,
    vatRate: 8,
    orderType: input.orderType,
    designFileKey: input.designFileKey,
    designFileAt: input.designFileKey ? now : null,
    state: "draft",
    invoiced: false,
    invoiceNumber: null,
    note: input.note,
    cylinderQuantity: input.tool.cylinderQuantity,
    cylinderUnitPrice: input.tool.cylinderUnitPrice,
    plateFee: input.tool.plateFee,
    createdAt: now,
    updatedAt: now,
  });
  for (const line of input.lines) {
    await db.insert(salesOrderLine).values({
      id: crypto.randomUUID(),
      orderId: id,
      productId: line.productId,
      productName: line.productName,
      productGroup: line.productGroup,
      printType: line.printType,
      route: null,
      quantityMicros: line.quantityMicros,
      unitPrice: line.unitPrice,
      deliveryDate: line.deliveryDate,
      designFileKey: line.designFileKey,
      specJson: line.specJson,
      bomVersion: null,
      createdAt: now,
      updatedAt: now,
    });
  }
  return { id, code: allocated.code };
}

export type OrderSnapshot = {
  id: string;
  code: string;
  customerId: string;
  state: string;
};

export async function readOrderSnapshot(
  env: Env,
  orderId: string,
): Promise<OrderSnapshot | null> {
  const row = await dbFor(env)
    .select({
      id: salesOrder.id,
      code: salesOrder.code,
      customerId: salesOrder.customerId,
      state: salesOrder.state,
    })
    .from(salesOrder)
    .where(eq(salesOrder.id, orderId))
    .get();
  return row ?? null;
}

export async function readOrderCodes(
  env: Env,
  orderIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(orderIds.filter((id) => id !== ""))];
  if (unique.length === 0) return out;
  for (const chunk of chunkOf(unique, D1_MAX_PARAMS)) {
    const rows = await dbFor(env)
      .select({ id: salesOrder.id, code: salesOrder.code })
      .from(salesOrder)
      .where(inArray(salesOrder.id, chunk))
      .all();
    for (const row of rows) out.set(row.id, row.code);
  }
  return out;
}

export type OrderPurchaseHeader = {
  id: string;
  brand: string | null;
  orderType: OrderType | null;
  route: Route | null;
  designFileKey: string | null;
};

export async function readOrderPurchaseHeaders(
  env: Env,
  orderIds: readonly string[],
): Promise<Map<string, OrderPurchaseHeader>> {
  const out = new Map<string, OrderPurchaseHeader>();
  const unique = [...new Set(orderIds.filter((id) => id !== ""))];
  if (unique.length === 0) return out;
  const db = dbFor(env);
  const [orders, lines] = await Promise.all([
    db
      .select({
        id: salesOrder.id,
        brand: salesOrder.brand,
        orderType: salesOrder.orderType,
        designFileKey: salesOrder.designFileKey,
      })
      .from(salesOrder)
      .where(inArray(salesOrder.id, unique))
      .all(),
    db
      .select({
        orderId: salesOrderLine.orderId,
        productGroup: salesOrderLine.productGroup,
        printType: salesOrderLine.printType,
        route: salesOrderLine.route,
      })
      .from(salesOrderLine)
      .where(inArray(salesOrderLine.orderId, unique))
      .all(),
  ]);
  const byOrder = new Map<
    string,
    { productGroup: ProductGroup; printType: PrintType; route: Route | null }[]
  >();
  for (const line of lines) {
    const group = byOrder.get(line.orderId) ?? [];
    group.push({
      productGroup: parseProductGroup(line.productGroup),
      printType: parsePrintType(line.printType),
      route: parseRoute(line.route),
    });
    byOrder.set(line.orderId, group);
  }
  for (const order of orders) {
    const routed = byOrder.get(order.id) ?? [];
    const group = orderProductGroup(routed);
    const route =
      group === "laminated_pouch" && routed.length > 0 && isSingleRoute(routed)
        ? (routed[0]?.route ?? null)
        : null;
    out.set(order.id, {
      id: order.id,
      brand: order.brand,
      orderType: parseOrderType(order.orderType),
      route,
      designFileKey: order.designFileKey,
    });
  }
  return out;
}

export async function readOrderCustomerIds(
  env: Env,
  orderIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(orderIds.filter((id) => id !== ""))];
  if (unique.length === 0) return out;
  const rows = await dbFor(env)
    .select({ id: salesOrder.id, customerId: salesOrder.customerId })
    .from(salesOrder)
    .where(inArray(salesOrder.id, unique))
    .all();
  for (const row of rows) out.set(row.id, row.customerId);
  return out;
}

export async function readOrderLineDesignKeys(
  env: Env,
  lineIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(lineIds.filter((id) => id !== ""))];
  if (unique.length === 0) return out;
  const rows = await dbFor(env)
    .select({
      id: salesOrderLine.id,
      designFileKey: salesOrderLine.designFileKey,
    })
    .from(salesOrderLine)
    .where(inArray(salesOrderLine.id, unique))
    .all();
  for (const row of rows) {
    const key = (row.designFileKey ?? "").trim();
    if (key !== "") out.set(row.id, key);
  }
  return out;
}

async function persistOrder(env: Env, input: CreateInput): Promise<string> {
  const created = await persistOrderRecord(env, {
    quotationId: null,
    customerId: input.customer.id,
    brand: input.brand,
    paymentMode: input.customer.paymentMode,
    orderType: input.orderType,
    designFileKey: input.designFileKey,
    note: input.note,
    tool: input.tool,
    lines: input.parsed.map((line) => ({
      productId: line.product.id,
      productName: line.product.name,
      productGroup: line.product.productGroup,
      printType: line.product.printType,
      quantityMicros: line.quantityMicros,
      unitPrice: line.unitPrice,
      deliveryDate: line.deliveryDate,
      designFileKey: line.designFileKey,
      specJson: JSON.stringify(line.product.spec),
    })),
  });
  return created.id;
}

export async function listOrderViews(
  env: Env,
  onlySalesperson?: string,
): Promise<OrderView[]> {
  const db = dbFor(env);
  const rows = await db
    .select()
    .from(salesOrder)
    .orderBy(asc(salesOrder.code))
    .all();
  const customers = await listCustomers(env);
  const byCustomer = new Map(customers.map((entry) => [entry.id, entry]));
  const visible = rows.reverse().filter((row) => {
    const customer = byCustomer.get(row.customerId);
    if (onlySalesperson !== undefined)
      return customer?.salespersonId === onlySalesperson;
    return true;
  });
  const orderIds = visible.map((row) => row.id);
  const paidByOrder = await readPaidAmountsForOrders(env, orderIds);
  const childrenByOrder = await liveChildrenForSalesOrders(env, orderIds);
  const quotationIds = visible
    .map((row) => row.quotationId)
    .filter((id): id is string => typeof id === "string" && id !== "");
  const quoteCodes = await quotationCodesFor(env, quotationIds);
  const people = await listSalespeople(env);
  const allLineRows =
    orderIds.length === 0
      ? []
      : await db
          .select()
          .from(salesOrderLine)
          .where(inArray(salesOrderLine.orderId, orderIds))
          .all();
  const allProducts = await readProducts(env, [
    ...new Set(allLineRows.map((line) => line.productId)),
  ]);
  const production = await readLineProduction(
    env,
    allLineRows.map((line) => line.id),
  );
  const delivered = await readDeliveredMicros(
    env,
    allLineRows.map((line) => line.id),
  );
  const linesByOrder = new Map<string, StoredLine[]>();
  for (const row of allLineRows) {
    const list = linesByOrder.get(row.orderId) ?? [];
    list.push(asLine(row));
    linesByOrder.set(row.orderId, list);
  }
  const productCodes = new Map<string, string>();
  const productFullNames = new Map<string, string | null>();
  const productNames = new Map<string, string>();
  for (const [id, product] of allProducts) {
    productCodes.set(id, product.code);
    productFullNames.set(id, product.fullName);
    productNames.set(id, product.name);
  }
  const chargesByOrder = await readChargesForOrders(env, orderIds);

  const out: OrderView[] = visible.map((row) => {
    const order = asOrder(row, childrenByOrder.get(row.id) ?? []);
    const customer = byCustomer.get(order.customerId);
    const salesperson =
      people.find((person) => person.id === customer?.salespersonId)?.name ??
      null;
    const lines = linesByOrder.get(order.id) ?? [];
    const hasPendingPlateFee = lines.some(
      (line) => (allProducts.get(line.productId)?.pendingPlateFee ?? 0) > 0,
    );
    return buildOrderView(
      order,
      {
        id: order.customerId,
        code: customer?.code ?? "",
        name: customer?.name ?? "",
        fullName: customer?.fullName ?? null,
        taxCode: customer?.taxCode ?? null,
        contactPhone: customer?.contactPhone ?? null,
        shippingAddress: customer?.shippingAddress ?? null,
      },
      salesperson,
      lines,
      productCodes,
      {
        orderPaid: paidByOrder.get(order.id) ?? 0,
        quotationCode: order.quotationId
          ? (quoteCodes.get(order.quotationId) ?? null)
          : null,
        hasPendingPlateFee,
        production,
        delivered,
        toolCharges: chargesByOrder.get(order.id) ?? [],
        productFullNames,
        productNames,
      },
    );
  });
  return out;
}

export async function listOrders(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  const orders = await listOrderViews(
    env,
    session.role === "sales" ? session.employeeId : undefined,
  );
  return json({ orders }, 200);
}

export async function loadOrderView(
  env: Env,
  orderId: string,
): Promise<OrderView | null> {
  const bundle = await loadBundle(env, orderId);
  return bundle === null ? null : viewOf(env, bundle);
}

export async function getOrder(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  const bundle = await loadBundle(env, orderId);
  if (!bundle) return failCode("order_not_found");
  const customer = await readCustomer(env, bundle.order.customerId);
  if (
    !ownOrder(session.role, session.employeeId, customer?.salespersonId ?? null)
  )
    return forbidden();
  return json({ order: await viewOf(env, bundle) }, 200);
}

export async function createOrder(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, DRAFT_ACTION)) return forbidden();
  try {
    const raw = await readBody(request);
    let input: CreateInput;
    try {
      input = await parseCreateInput(env, session, raw);
    } catch (error) {
      if (
        error instanceof SalesError &&
        error.code === "invalid_customer" &&
        (await touchesForeignCustomer(
          env,
          session,
          String(raw.customerId ?? ""),
        ))
      ) {
        return forbidden();
      }
      throw error;
    }
    if (
      session.role === "sales" &&
      (input.tool.cylinderQuantity > 0 ||
        input.tool.cylinderUnitPrice > 0 ||
        input.tool.plateFee > 0)
    ) {
      return forbidden();
    }
    input.designFileKey = await resolveDesignFileKey(env, input.designFileKey);
    for (const line of input.parsed) {
      line.designFileKey = await resolveDesignFileKey(env, line.designFileKey);
    }
    const id = await persistOrder(env, input);
    const bundle = await loadBundle(env, id);
    if (!bundle) return failCode("order_not_found");
    return json({ order: await viewOf(env, bundle) }, 201);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}
