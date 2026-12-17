import { HISTORY_PERIODS, periodSeconds } from "../../platform/public.ts";
import { eq } from "drizzle-orm";

import { can } from "../../access/public.ts";
import {
  listPrintTools,
  readCatalogSnapshot,
  readCustomer,
  readProducts,
  type CatalogPartner,
  type CatalogProduct,
} from "../../catalog/public.ts";
import {
  listOrderVouchers,
  listUnallocatedCustomerReceipts,
} from "../../cash/public.ts";
import {
  isInputError,
  listChanges,
  recordFields,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import { reservationStatements } from "./material-reservations.ts";
import { salesOrder } from "../schema.ts";
import { SalesError, parseRoute, type OrderView } from "../model/order.ts";
import {
  dbFor,
  fail,
  loadBundle,
  readSalesScreenData,
  reloadOrder,
  viewOf,
} from "./orders.ts";
import { ownOrder } from "./session.ts";
import { resolveDesignFileKey } from "./uploads.ts";
import {
  allowed,
  forbidden,
  json,
  mayOpen,
  mayOpenQuotations,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";

const DESIGN_ACTION = "attach_or_replace_design_file" as const;
const ROUTE_ACTION = "select_route" as const;

export async function attachDesignFile(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, DESIGN_ACTION)) return forbidden();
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
          "a cancelled order takes no new file",
        ),
      );
    }
    if (bundle.order.state === "sale" && bundle.order.liveChildren.length > 0) {
      return fail(
        new SalesError(
          "line_locked_by_child",
          "design file cannot change after child documents start",
        ),
      );
    }
    const body = await readJsonRecord(request);
    const key = body === null ? null : textOrNull(body.key);
    if (key === null)
      throw new SalesError(
        "missing_design_file",
        "a design file names its key",
      );
    const resolvedKey = await resolveDesignFileKey(env, key);
    await dbFor(env)
      .update(salesOrder)
      .set({
        designFileKey: resolvedKey,
        designFileAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(salesOrder.id, bundle.order.id));
    await recordFields(env, session.actor, "sales_order", bundle.order.id, [
      {
        field: "design_file_key",
        before: bundle.order.designFileKey,
        after: resolvedKey,
      },
    ]);
    return reloadOrder(env, orderId);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

export async function selectOrderRoute(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, ROUTE_ACTION)) return forbidden();

  try {
    const bundle = await loadBundle(env, orderId);
    if (!bundle)
      return fail(
        new SalesError("order_not_found", `${orderId} names no order`),
      );
    if (bundle.order.state !== "sale") {
      return fail(
        new SalesError(
          "invalid_order_state",
          "route can only be set on a confirmed order",
        ),
      );
    }
    if (bundle.order.liveChildren.length > 0) {
      return fail(
        new SalesError(
          "line_locked_by_child",
          "route locks once PO or SX begins",
        ),
      );
    }
    if (bundle.lines.some((line) => line.productGroup !== "laminated_pouch")) {
      return fail(
        new SalesError(
          "invalid_route",
          "only laminated_pouch orders take a route selection",
        ),
      );
    }
    const raw = await readJsonRecord(request);
    const route = parseRoute(raw?.route ?? null);
    if (route === null) {
      return fail(
        new SalesError("missing_route", "select in_house, combine, or trading"),
      );
    }

    const products = await readProducts(
      env,
      bundle.lines.map((line) => line.productId),
    );
    let hasAccessory = false;
    for (const line of bundle.lines) {
      const product = products.get(line.productId);
      if (!product || !product.active) {
        return fail(
          new SalesError(
            "product_not_saleable",
            "product is missing or inactive",
          ),
        );
      }
      const lineHasAccessory =
        product.spec.closure === "spout" ||
        product.spec.handleType === "fit_handle" ||
        product.hasTag;
      if (lineHasAccessory) hasAccessory = true;

      if (route === "in_house" || route === "combine") {
        if (!product.hasBom) {
          return fail(
            new SalesError(
              "product_not_saleable",
              `${product.name} lacks an active BOM`,
            ),
          );
        }
      } else if (route === "trading") {
        if (
          product.spec.closure === "spout" ||
          product.spec.handleType === "fit_handle"
        ) {
          return fail(
            new SalesError(
              "invalid_route",
              "trading route forbids spout or fit_handle accessories",
            ),
          );
        }
        if (product.hasTag && !product.hasBom) {
          return fail(
            new SalesError(
              "product_not_saleable",
              `${product.name} with tag requires BOM`,
            ),
          );
        }
      }
    }
    if (route === "combine" && !hasAccessory) {
      return fail(
        new SalesError(
          "invalid_route",
          "combine route requires at least one pouch accessory step",
        ),
      );
    }

    const seconds = Math.floor(Date.now() / 1000);
    const changed = bundle.lines.filter((line) => line.route !== route);
    const reservations = await reservationStatements(
      env,
      changed.map((line) => ({ ...line, route })),
      "sale",
    );
    if (changed.length > 0) {
      await env.DB.batch([
        ...changed.map((line) =>
          env.DB.prepare(
            "update sales_order_line set route = ?, updated_at = ? where id = ? " +
              "and exists (select 1 from sales_order where id = ? and state = 'sale')",
          ).bind(route, seconds, line.id, orderId),
        ),
        ...reservations,
      ]);
    }
    for (const line of changed) {
      await recordFields(env, session.actor, "sales_order_line", line.id, [
        { field: "route", before: line.route, after: route },
      ]);
    }
    return reloadOrder(env, orderId);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

export async function toggleOrderInvoiced(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (session.role !== "director" && session.role !== "accountant")
    return forbidden();

  try {
    const bundle = await loadBundle(env, orderId);
    if (!bundle)
      return fail(
        new SalesError("order_not_found", `${orderId} names no order`),
      );
    if (bundle.order.state !== "sale") {
      return fail(
        new SalesError(
          "invalid_order_state",
          "only confirmed orders track invoice status",
        ),
      );
    }
    const raw = await readJsonRecord(request);
    // Strict invoice rule (Phase 2C, Sếp 2026-12-13): invoiced=true strictly
    // requires a non-empty invoice_number. A non-empty number auto-marks
    // invoiced; clearing the number reverts to uninvoiced. Boolean-only
    // invoiced=true without a number is rejected.
    const hasNumberKey = raw !== null && Object.hasOwn(raw, "invoiceNumber");
    const explicitInvoiced =
      raw !== null && typeof raw.invoiced === "boolean" ? raw.invoiced : null;
    if (explicitInvoiced === null && !hasNumberKey) {
      return fail(
        new SalesError(
          "invalid_order_state",
          "invoice update names an invoice number",
        ),
      );
    }
    let invoiceNumber = bundle.order.invoiceNumber;
    if (explicitInvoiced === false) {
      invoiceNumber = null;
    } else if (hasNumberKey) {
      invoiceNumber = textOrNull(
        (raw as Record<string, unknown>).invoiceNumber,
      );
    }
    if (explicitInvoiced === true && invoiceNumber === null) {
      return fail(
        new SalesError(
          "invalid_order_state",
          "invoiced needs a non-empty invoice number",
        ),
      );
    }
    const invoiced = invoiceNumber !== null;
    if (
      invoiced !== bundle.order.invoiced ||
      invoiceNumber !== bundle.order.invoiceNumber
    ) {
      await dbFor(env)
        .update(salesOrder)
        .set({ invoiced, invoiceNumber, updatedAt: new Date() })
        .where(eq(salesOrder.id, bundle.order.id));
      const fields: { field: string; before: string; after: string }[] = [];
      if (invoiced !== bundle.order.invoiced) {
        fields.push({
          field: "invoiced",
          before: String(bundle.order.invoiced),
          after: String(invoiced),
        });
      }
      if (invoiceNumber !== bundle.order.invoiceNumber) {
        fields.push({
          field: "invoice_number",
          before: bundle.order.invoiceNumber ?? "",
          after: invoiceNumber ?? "",
        });
      }
      await recordFields(
        env,
        session.actor,
        "sales_order",
        bundle.order.id,
        fields,
      );
    }
    return reloadOrder(env, orderId);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

function resolveNextStep(order: OrderView): string {
  if (order.state === "cancel") return "cancelled";
  if (order.completed) return "completed";
  if (order.state === "draft") {
    if (
      order.paymentMode === "prepaid" &&
      (order.requiredDeposit ?? 0) > order.orderPaid
    ) {
      return "collect_deposit";
    }
    return "confirm_order";
  }
  if (order.productGroup === "laminated_pouch" && order.route === null) {
    return "select_route";
  }
  if (order.full && order.orderReceivable > 0) return "collect_receivable";
  return "ready_for_execution";
}

export async function getOrderWorkspace(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();

  const bundle = await loadBundle(env, orderId);
  if (!bundle)
    return fail(new SalesError("order_not_found", `${orderId} names no order`));
  const customer = await readCustomer(env, bundle.order.customerId);
  if (
    !ownOrder(session.role, session.employeeId, customer?.salespersonId ?? null)
  )
    return forbidden();

  const order = await viewOf(env, bundle);
  const vouchers = await listOrderVouchers(env, order.id);
  const canAllocateAdvance =
    can(session.role, "unlink_voucher_allocation") === "allow" &&
    order.state !== "cancel";
  const unallocatedReceipts = canAllocateAdvance
    ? await listUnallocatedCustomerReceipts(env, order.customer.id)
    : [];
  const printTools =
    can(session.role, "create_tool_charge") === "allow"
      ? await listPrintTools(env)
      : [];
  const canCreateToolCharge =
    can(session.role, "create_tool_charge") === "allow" &&
    order.state === "sale" &&
    !order.completed;

  return json(
    {
      order,
      vouchers,
      unallocatedReceipts,
      printTools,
      nextStep: resolveNextStep(order),
      permissions: {
        employeeId: session.employeeId,
        canRecordReceipt:
          can(session.role, "record_money_in_voucher") !== "deny",
        canApproveReceipt:
          can(session.role, "submit_money_in_voucher") === "allow",
        canUnlinkAllocation:
          can(session.role, "unlink_voucher_allocation") === "allow",
        canAllocateAdvance,
        canSelectRoute:
          can(session.role, "select_route") === "allow" &&
          order.state === "sale" &&
          order.productGroup === "laminated_pouch" &&
          !order.hasLiveChildren,
        canToggleInvoiced:
          (session.role === "director" || session.role === "accountant") &&
          order.state === "sale",
        canConfirm:
          can(session.role, "confirm_sales_order") === "allow" &&
          order.state === "draft",
        canCreateToolCharge,
        canApproveToolCharge:
          can(session.role, "approve_tool_charge") === "allow" &&
          order.state === "sale",
      },
    },
    200,
  );
}

export async function orderHistory(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  const bundle = await loadBundle(env, orderId);
  if (!bundle)
    return fail(new SalesError("order_not_found", `${orderId} names no order`));
  const customer = await readCustomer(env, bundle.order.customerId);
  if (
    !ownOrder(session.role, session.employeeId, customer?.salespersonId ?? null)
  )
    return forbidden();
  const history = await listChanges(env, "sales_order", orderId);
  const lines: { lineId: string; history: unknown[] }[] = [];
  for (const line of bundle.lines) {
    lines.push({
      lineId: line.id,
      history: await listChanges(env, "sales_order_line", line.id),
    });
  }
  return json({ history, lines }, 200);
}

export function optionCustomers(
  customers: readonly CatalogPartner[],
  session: { role: string; employeeId: string },
) {
  return customers
    .filter((entry) => entry.active)
    .filter((entry) =>
      ownOrder(session.role, session.employeeId, entry.salespersonId),
    )
    .map((entry) => ({
      id: entry.id,
      code: entry.code,
      name: entry.name,
      paymentMode: entry.paymentMode,
      brands: entry.brands,
    }));
}

export function optionProducts(products: readonly CatalogProduct[]) {
  return products
    .filter((entry) => entry.active)
    .map((entry) => ({
      id: entry.id,
      code: entry.code,
      name: entry.name,
      productGroup: entry.productGroup,
      printType: entry.printType,
      sellingPrice: entry.sellingPrice,
      customerId: entry.customerId,
      pendingPlateFee: entry.pendingPlateFee,
      hasBom: entry.hasBom,
      hasTag: entry.hasTag,
      spec: entry.spec,
    }));
}

export async function salesScreen(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  const data = await readSalesScreenData(
    env,
    session.role === "sales" ? session.employeeId : undefined,
  );
  const params = new URL(request.url).searchParams;
  const bounds = periodSeconds(params, HISTORY_PERIODS);
  const open = params.get("open");
  return json(
    {
      orders: data.orders.filter((order) => {
        if (
          bounds === null ||
          order.id === open ||
          order.state === "draft" ||
          (order.state === "sale" && !order.completed)
        )
          return true;
        const created = Date.parse(order.createdAt) / 1000;
        return created >= bounds.from && created < bounds.until;
      }),
      customers: optionCustomers(data.customers, session),
      products: optionProducts(data.products),
    },
    200,
  );
}

export async function salesOptions(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role) && !mayOpenQuotations(session.role))
    return forbidden();
  const snapshot = await readCatalogSnapshot(env);
  return json(
    {
      customers: optionCustomers(snapshot.customers, session),
      products: optionProducts(snapshot.products),
    },
    200,
  );
}
