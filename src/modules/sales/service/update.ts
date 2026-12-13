import { eq } from "drizzle-orm";

import { labelFor } from "../../../labels/index.ts";
import {
  readCustomer,
  readProducts,
  type CatalogProduct,
} from "../../catalog/public.ts";
import { readPaidAmountsForOrders } from "../../cash/public.ts";
import {
  isInputError,
  recordFields,
  staleEditResponse,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import { salesOrder, salesOrderLine } from "../schema.ts";
import {
  CUSTOM_OWNED_GROUPS,
  SalesError,
  isPrinted,
  lineLedger,
  microsToQuantity,
  needsBrand,
  orderPrintType,
  parseOrderType,
  parseQuantityMicros,
  parseUnitPrice,
  settlementTotal,
  toolTotal,
  validateOrderCohesion,
  validateToolCharge,
  type OrderType,
  type Route,
} from "../model/order.ts";
import {
  assertSalesLinePrice,
  hasMixedPhysicalSpecs,
  parseToolAmount,
} from "./order-create-input.ts";
import { dbFor, fail, loadBundle, viewOf } from "./orders.ts";
import {
  allowed,
  forbidden,
  json,
  jsonRecord,
  mayOpen,
  ownOrder,
  readJsonRecord,
  sessionFor,
  unauthorized,
  type SalesSession,
} from "./session.ts";
import { resolveDesignFileKey } from "./uploads.ts";

const SALE_ACTION = "update_items_on_confirmed_order" as const;
const DRAFT_ACTION = "create_or_edit_draft" as const;

type Bundle = NonNullable<Awaited<ReturnType<typeof loadBundle>>>;

type RawIncomingLine = {
  id: string | null;
  productId: string;
  rawQuantity: unknown;
  unitPrice: number | null;
  deliveryDate: string | null;
  designFileKey: string | null;
};

type ResolvedLine = {
  id: string | null;
  product: CatalogProduct;
  quantityMicros: number;
  unitPrice: number;
  route: Route | null;
  deliveryDate: string | null;
  designFileKey: string | null;
};

function parseRawLine(raw: unknown): RawIncomingLine {
  const body = jsonRecord(raw);
  if (body === null) {
    throw new SalesError(
      "invalid_quantity",
      "a line names a product and a quantity",
    );
  }
  return {
    id: textOrNull(body.id),
    productId: typeof body.productId === "string" ? body.productId.trim() : "",
    rawQuantity: body.quantity,
    unitPrice: parseUnitPrice(body.unitPrice ?? null),
    deliveryDate: textOrNull(body.deliveryDate),
    designFileKey: textOrNull(body.designFileKey),
  };
}

function resolveIncomingLine(
  bundle: Bundle,
  rawLine: RawIncomingLine,
  products: Map<string, CatalogProduct>,
  role: string,
): ResolvedLine {
  const existing =
    rawLine.id === null
      ? null
      : bundle.lines.find((line) => line.id === rawLine.id);
  if (rawLine.id !== null && !existing) {
    throw new SalesError(
      "line_not_found",
      `${rawLine.id} is no line of this order`,
    );
  }
  const product = products.get(rawLine.productId);
  if (!product)
    throw new SalesError(
      "product_not_found",
      `${rawLine.productId} names no stored product`,
    );
  if (!product.active)
    throw new SalesError(
      "product_not_saleable",
      `${product.code} left the active list`,
    );
  const quantityMicros = parseQuantityMicros(
    rawLine.rawQuantity,
    product.productGroup,
  );

  assertSalesLinePrice(role, product, rawLine.unitPrice);
  const price =
    rawLine.unitPrice ?? existing?.unitPrice ?? product.sellingPrice;
  if (price === null || price <= 0) {
    throw new SalesError(
      "line_missing_price",
      `${product.name} has no selling price`,
    );
  }
  return {
    id: rawLine.id,
    product,
    quantityMicros,
    unitPrice: price,
    route:
      existing && existing.productId === product.id ? existing.route : null,
    deliveryDate: rawLine.deliveryDate,
    designFileKey:
      product.printType === "no_print"
        ? null
        : (rawLine.designFileKey ?? existing?.designFileKey ?? null),
  };
}

function lineEdits(
  stored: Bundle["lines"][number],
  resolved: ResolvedLine,
): { field: string; before: string | null; after: string | null }[] {
  const edits: {
    field: string;
    before: string | null;
    after: string | null;
  }[] = [];
  if (stored.quantityMicros !== resolved.quantityMicros) {
    edits.push({
      field: "quantity",
      before: String(microsToQuantity(stored.quantityMicros)),
      after: String(microsToQuantity(resolved.quantityMicros)),
    });
  }
  if (stored.unitPrice !== resolved.unitPrice) {
    edits.push({
      field: "unit_price",
      before: stored.unitPrice === null ? null : String(stored.unitPrice),
      after: String(resolved.unitPrice),
    });
  }
  if ((stored.deliveryDate ?? null) !== resolved.deliveryDate) {
    edits.push({
      field: "delivery_date",
      before: stored.deliveryDate,
      after: resolved.deliveryDate,
    });
  }
  if ((stored.designFileKey ?? null) !== resolved.designFileKey) {
    edits.push({
      field: "design_file_key",
      before: stored.designFileKey,
      after: resolved.designFileKey,
    });
  }
  if (stored.productId !== resolved.product.id) {
    edits.push({
      field: "product",
      before: stored.productName,
      after: resolved.product.name,
    });
  }
  return edits;
}

async function persistLineChanges(
  env: Env,
  session: SalesSession,
  bundle: Bundle,
  resolvedLines: ResolvedLine[],
  reason: string | null,
): Promise<number> {
  const db = dbFor(env);
  const now = new Date();
  const seen = new Set<string>();
  let changed = 0;

  for (const resolved of resolvedLines) {
    if (resolved.id === null) {
      const id = crypto.randomUUID();
      await db.insert(salesOrderLine).values({
        id,
        orderId: bundle.order.id,
        productId: resolved.product.id,
        productName: resolved.product.name,
        productGroup: resolved.product.productGroup,
        printType: resolved.product.printType,
        route: resolved.route,
        quantityMicros: resolved.quantityMicros,
        unitPrice: resolved.unitPrice,
        deliveryDate: resolved.deliveryDate,
        designFileKey: resolved.designFileKey,
        specJson: JSON.stringify(resolved.product.spec),
        bomVersion: null,
        createdAt: now,
        updatedAt: now,
      });
      await recordFields(
        env,
        session.actor,
        "sales_order_line",
        id,
        [{ field: "line", before: null, after: resolved.product.name }],
        reason,
      );
      changed += 1;
      continue;
    }

    const stored = bundle.lines.find((entry) => entry.id === resolved.id);
    if (!stored)
      throw new SalesError(
        "line_not_found",
        `${resolved.id} is no line of this order`,
      );
    seen.add(stored.id);
    const edits = lineEdits(stored, resolved);
    if (edits.length === 0) continue;
    await db
      .update(salesOrderLine)
      .set({
        productId: resolved.product.id,
        productName: resolved.product.name,
        productGroup: resolved.product.productGroup,
        printType: resolved.product.printType,
        route: resolved.route,
        quantityMicros: resolved.quantityMicros,
        unitPrice: resolved.unitPrice,
        deliveryDate: resolved.deliveryDate,
        designFileKey: resolved.designFileKey,
        specJson: JSON.stringify(resolved.product.spec),
        bomVersion:
          stored.productId === resolved.product.id ? stored.bomVersion : null,
        updatedAt: now,
      })
      .where(eq(salesOrderLine.id, stored.id));
    await recordFields(
      env,
      session.actor,
      "sales_order_line",
      stored.id,
      edits,
      reason,
    );
    changed += edits.length;
  }

  for (const stored of bundle.lines) {
    if (seen.has(stored.id)) continue;
    const ledger = lineLedger(microsToQuantity(stored.quantityMicros), {
      received: [],
      produced: [],
      delivered: [],
    });
    if (ledger.received > 0 || ledger.produced > 0 || ledger.delivered > 0) {
      throw new SalesError(
        "line_locked_by_child",
        `${stored.productName} already moved`,
      );
    }
    await db.delete(salesOrderLine).where(eq(salesOrderLine.id, stored.id));
    await recordFields(
      env,
      session.actor,
      "sales_order_line",
      stored.id,
      [{ field: "line", before: stored.productName, after: null }],
      reason,
    );
    changed += 1;
  }

  return changed;
}

export async function updateOrder(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  try {
    const bundle = await loadBundle(env, orderId);
    if (!bundle)
      return fail(
        new SalesError("order_not_found", `${orderId} names no order`),
      );
    const customer = await readCustomer(env, bundle.order.customerId);
    if (
      !ownOrder(
        session.role,
        session.employeeId,
        customer?.salespersonId ?? null,
      )
    )
      return forbidden();
    if (bundle.order.state === "cancel") {
      return fail(
        new SalesError(
          "invalid_order_state",
          "a cancelled order is never edited back to life",
        ),
      );
    }
    const body = (await readJsonRecord(request)) ?? {};
    return await editSaleOrDraft(
      env,
      session,
      bundle,
      body,
      bundle.order.state === "sale" ? "sale" : "draft",
    );
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

async function editSaleOrDraft(
  env: Env,
  session: SalesSession,
  bundle: Bundle,
  body: Record<string, unknown>,
  mode: "draft" | "sale",
): Promise<Response> {
  const stale = staleEditResponse(body.updatedAt, bundle.order.updatedAt);
  if (stale) return stale;
  if (mode === "sale") {
    if (!allowed(session, SALE_ACTION)) return forbidden();
    if (bundle.order.liveChildren.length > 0) {
      throw new SalesError(
        "line_locked_by_child",
        "order is locked after a child document",
      );
    }
  } else {
    if (!allowed(session, DRAFT_ACTION)) return forbidden();
  }

  const reason = textOrNull(body.reason);
  if (mode === "sale" && reason === null) {
    throw new SalesError(
      "missing_reason",
      "an edit of a confirmed order carries its reason",
    );
  }

  const paidMap = await readPaidAmountsForOrders(env, [bundle.order.id]);
  const orderPaid = paidMap.get(bundle.order.id) ?? 0;

  let nextCustomerId = bundle.order.customerId;
  let nextPaymentMode = bundle.order.paymentMode;
  if (
    typeof body.customerId === "string" &&
    body.customerId !== bundle.order.customerId
  ) {
    if (mode === "sale" || orderPaid > 0) {
      throw new SalesError(
        "invalid_customer",
        "customer cannot change on a confirmed order or a draft with paid deposits",
      );
    }
    const nextCustomer = await readCustomer(env, body.customerId);
    if (!nextCustomer || !nextCustomer.active) {
      throw new SalesError(
        "invalid_customer",
        `${body.customerId} is no active customer`,
      );
    }
    if (!ownOrder(session.role, session.employeeId, nextCustomer.salespersonId))
      return forbidden();
    nextCustomerId = nextCustomer.id;
    nextPaymentMode = nextCustomer.paymentMode;
  }

  const touchesTool =
    "cylinderQuantity" in body ||
    "cylinderUnitPrice" in body ||
    "plateFee" in body;
  if (touchesTool && session.role === "sales") return forbidden();

  const nextTool = {
    cylinderQuantity:
      "cylinderQuantity" in body
        ? parseToolAmount(body.cylinderQuantity)
        : bundle.order.cylinderQuantity,
    cylinderUnitPrice:
      "cylinderUnitPrice" in body
        ? parseToolAmount(body.cylinderUnitPrice)
        : bundle.order.cylinderUnitPrice,
    plateFee:
      "plateFee" in body
        ? parseToolAmount(body.plateFee)
        : bundle.order.plateFee,
  };

  let resolvedLines: ResolvedLine[];
  const currentProducts = await readProducts(env, [
    ...new Set([
      ...bundle.lines.map((line) => line.productId),
      ...(Array.isArray(body.lines)
        ? body.lines.map((item) => parseRawLine(item).productId)
        : []),
    ]),
  ]);

  if (Array.isArray(body.lines)) {
    const rawLines = body.lines.map(parseRawLine);
    resolvedLines = rawLines.map((rawLine) =>
      resolveIncomingLine(bundle, rawLine, currentProducts, session.role),
    );
  } else {
    resolvedLines = bundle.lines.map((line) => {
      const product = currentProducts.get(line.productId);
      if (!product) {
        throw new SalesError(
          "product_not_found",
          `${line.productId} names no stored product`,
        );
      }
      const price = line.unitPrice ?? product.sellingPrice;
      if (price === null || price <= 0) {
        throw new SalesError(
          "line_missing_price",
          labelFor("error", "line_missing_price"),
        );
      }
      return {
        id: line.id,
        product,
        quantityMicros: line.quantityMicros,
        unitPrice: price,
        route: line.route,
        deliveryDate: line.deliveryDate,
        designFileKey: line.designFileKey,
      };
    });
  }

  if (resolvedLines.length === 0)
    throw new SalesError("empty_order", "an order carries at least one line");
  if (mode === "sale") {
    const priceEdit = resolvedLines.some((line) =>
      bundle.lines.some(
        (stored) =>
          (line.id === null
            ? stored.productId === line.product.id
            : stored.id === line.id) && stored.unitPrice !== line.unitPrice,
      ),
    );
    if (
      priceEdit ||
      nextTool.cylinderQuantity !== bundle.order.cylinderQuantity ||
      nextTool.cylinderUnitPrice !== bundle.order.cylinderUnitPrice ||
      nextTool.plateFee !== bundle.order.plateFee
    ) {
      throw new SalesError(
        "price_locked_after_sale",
        labelFor("error", "price_locked_after_sale"),
      );
    }
  }
  const cohesion = validateOrderCohesion(
    resolvedLines.map((line) => ({
      productGroup: line.product.productGroup,
      printType: line.product.printType,
      route: line.route,
      productId: line.product.id,
    })),
    nextCustomerId,
    currentProducts,
  );
  if (cohesion) throw new SalesError(cohesion, cohesion);

  const isCustomGroup = resolvedLines.some((line) =>
    CUSTOM_OWNED_GROUPS.includes(line.product.productGroup),
  );
  if (
    isCustomGroup &&
    hasMixedPhysicalSpecs(resolvedLines.map((line) => line.product.spec))
  ) {
    throw new SalesError(
      "mixed_spec",
      "custom order lines must share one physical spec",
    );
  }

  const printType = orderPrintType(
    resolvedLines.map((line) => ({
      productGroup: line.product.productGroup,
      printType: line.product.printType,
      route: line.route,
    })),
  );
  const nextBrand = isCustomGroup
    ? null
    : "brand" in body
      ? textOrNull(body.brand)
      : bundle.order.brand;
  if (
    needsBrand(
      resolvedLines.map((line) => ({
        productGroup: line.product.productGroup,
      })),
    ) &&
    (nextBrand ?? "").trim() === ""
  ) {
    throw new SalesError("missing_brand", "bulk order needs brand");
  }

  let nextOrderType: OrderType | null = bundle.order.orderType;
  if (printType === "no_print") {
    nextOrderType = null;
  } else if ("orderType" in body) {
    nextOrderType = parseOrderType(body.orderType);
  }

  let nextDesignFileKey =
    printType === "no_print"
      ? null
      : "designFileKey" in body
        ? textOrNull(body.designFileKey)
        : bundle.order.designFileKey;
  nextDesignFileKey = await resolveDesignFileKey(env, nextDesignFileKey);
  for (const line of resolvedLines) {
    line.designFileKey = await resolveDesignFileKey(env, line.designFileKey);
  }
  if (
    mode === "sale" &&
    isPrinted(
      resolvedLines.map((line) => ({ printType: line.product.printType })),
    ) &&
    (nextDesignFileKey ?? "").trim() === "" &&
    !resolvedLines.every((line) => (line.designFileKey ?? "").trim() !== "")
  ) {
    throw new SalesError(
      "missing_design_file",
      "confirmed printed order requires design file",
    );
  }

  const allowOffsetPlateFee =
    bundle.order.plateFee > 0 ||
    resolvedLines.some((line) => line.product.pendingPlateFee > 0);
  if (printType !== null) {
    const toolErr = validateToolCharge(
      printType,
      nextOrderType,
      nextTool,
      allowOffsetPlateFee,
    );
    if (toolErr) throw new SalesError(toolErr, toolErr);
  }

  const nextTotal = settlementTotal(
    resolvedLines.map((line) => ({
      quantity: microsToQuantity(line.quantityMicros),
      quantityMicros: line.quantityMicros,
      unitPrice: line.unitPrice,
    })),
    toolTotal(nextTool),
  );
  if (orderPaid > 0 && nextTotal < orderPaid) {
    throw new SalesError(
      "amount_below_paid",
      labelFor("error", "amount_below_paid"),
    );
  }

  const nextNote = "note" in body ? textOrNull(body.note) : bundle.order.note;
  const edits: {
    field: string;
    before: string | null;
    after: string | null;
  }[] = [];
  const patch: Partial<typeof salesOrder.$inferInsert> = {};

  if (nextCustomerId !== bundle.order.customerId) {
    edits.push({
      field: "customer",
      before: bundle.order.customerId,
      after: nextCustomerId,
    });
    patch.customerId = nextCustomerId;
    patch.paymentMode = nextPaymentMode;
  }
  if (nextBrand !== bundle.order.brand) {
    edits.push({
      field: "brand",
      before: bundle.order.brand,
      after: nextBrand,
    });
    patch.brand = nextBrand;
  }
  if (nextNote !== bundle.order.note) {
    edits.push({ field: "note", before: bundle.order.note, after: nextNote });
    patch.note = nextNote;
  }
  if (nextOrderType !== bundle.order.orderType) {
    edits.push({
      field: "order_type",
      before: bundle.order.orderType,
      after: nextOrderType,
    });
    patch.orderType = nextOrderType;
  }
  if (nextDesignFileKey !== bundle.order.designFileKey) {
    edits.push({
      field: "design_file_key",
      before: bundle.order.designFileKey,
      after: nextDesignFileKey,
    });
    patch.designFileKey = nextDesignFileKey;
    patch.designFileAt = nextDesignFileKey ? new Date() : null;
  }
  if (nextTool.cylinderQuantity !== bundle.order.cylinderQuantity) {
    edits.push({
      field: "cylinder_quantity",
      before: String(bundle.order.cylinderQuantity),
      after: String(nextTool.cylinderQuantity),
    });
    patch.cylinderQuantity = nextTool.cylinderQuantity;
  }
  if (nextTool.cylinderUnitPrice !== bundle.order.cylinderUnitPrice) {
    edits.push({
      field: "cylinder_unit_price",
      before: String(bundle.order.cylinderUnitPrice),
      after: String(nextTool.cylinderUnitPrice),
    });
    patch.cylinderUnitPrice = nextTool.cylinderUnitPrice;
  }
  if (nextTool.plateFee !== bundle.order.plateFee) {
    edits.push({
      field: "plate_fee",
      before: String(bundle.order.plateFee),
      after: String(nextTool.plateFee),
    });
    patch.plateFee = nextTool.plateFee;
  }

  if (Object.keys(patch).length > 0) {
    await dbFor(env)
      .update(salesOrder)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(salesOrder.id, bundle.order.id));
    await recordFields(
      env,
      session.actor,
      "sales_order",
      bundle.order.id,
      edits,
      reason,
    );
  }
  let changed = edits.length;
  if (Array.isArray(body.lines)) {
    changed += await persistLineChanges(
      env,
      session,
      bundle,
      resolvedLines,
      reason,
    );
  }
  const fresh = await loadBundle(env, bundle.order.id);
  if (!fresh)
    return fail(
      new SalesError("order_not_found", `${bundle.order.id} names no order`),
    );
  return json({ order: await viewOf(env, fresh), changed }, 200);
}
