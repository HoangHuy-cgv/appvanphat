import { and, eq } from "drizzle-orm";

import {
  bindCustomProductCustomerIfNull,
  clearProductPendingPlateFees,
  readCustomer,
  readProducts,
} from "../../catalog/public.ts";
import { readPaidAmountsForOrders } from "../../cash/public.ts";
import {
  isInputError,
  recordFields,
  runBatchChanges,
  type Env,
} from "../../platform/public.ts";
import { salesOrder } from "../schema.ts";
import { SalesError, STOCK_BULK_GROUPS, confirmGate } from "../model/order.ts";
import {
  dbFor,
  fail,
  loadBundle,
  reloadOrder,
  scopedBundle,
} from "./orders.ts";
import {
  allowed,
  forbidden,
  mayOpen,
  sessionFor,
  unauthorized,
} from "./session.ts";

import { reservationStatements } from "./material-reservations.ts";

const CONFIRM_ACTION = "confirm_sales_order" as const;

async function findReprintLock(
  env: Env,
  customerId: string,
  productIds: string[],
  brand: string | null = null,
): Promise<string | null> {
  if (productIds.length === 0) return null;
  const db = dbFor(env);
  const rows = await db
    .select()
    .from(salesOrder)
    .where(
      and(eq(salesOrder.customerId, customerId), eq(salesOrder.state, "sale")),
    )
    .all();
  rows.sort((left, right) => Number(right.updatedAt) - Number(left.updatedAt));
  for (const row of rows) {
    if (!row.designFileKey || row.designFileKey.trim() === "") continue;
    const bundle = await loadBundle(env, row.id);
    if (!bundle) continue;
    const matchesProduct = productIds.some((id) =>
      bundle.lines.some((line) => line.productId === id),
    );
    if (!matchesProduct) continue;
    const isBulk = bundle.lines.some((line) =>
      STOCK_BULK_GROUPS.includes(line.productGroup),
    );
    if (
      isBulk &&
      brand !== null &&
      (row.brand ?? "").trim().toLowerCase() !== brand.trim().toLowerCase()
    ) {
      continue;
    }
    return row.designFileKey;
  }
  return null;
}

export async function confirmOrder(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  if (!allowed(session, CONFIRM_ACTION)) return forbidden();
  try {
    const scoped = await scopedBundle(env, session, orderId);
    if (scoped.kind === "missing")
      return fail(
        new SalesError("order_not_found", `${orderId} names no order`),
      );
    if (scoped.kind === "outside") return forbidden();
    const bundle = scoped.bundle;
    if (bundle.order.state !== "draft") {
      return fail(
        new SalesError("invalid_order_state", "only a draft is confirmed"),
      );
    }
    const [customer, products, paidMap] = await Promise.all([
      readCustomer(env, bundle.order.customerId),
      readProducts(
        env,
        bundle.lines.map((line) => line.productId),
      ),
      readPaidAmountsForOrders(env, [bundle.order.id]),
    ]);
    if (!customer || !customer.active) {
      return fail(
        new SalesError(
          "invalid_customer",
          "that customer left the active list",
        ),
      );
    }
    const saleable = new Map(
      bundle.lines.map((line) => {
        const product = products.get(line.productId);
        return [
          line.productId,
          {
            hasBom: product?.hasBom ?? false,
            hasTag: product?.hasTag ?? false,
            active: product?.active ?? false,
            customerId: product?.customerId ?? null,
            pendingPlateFee: product?.pendingPlateFee ?? 0,
          },
        ];
      }),
    );
    const orderPaid = paidMap.get(bundle.order.id) ?? 0;
    const lockFileKey =
      bundle.order.orderType === "reprint"
        ? await findReprintLock(
            env,
            bundle.order.customerId,
            bundle.lines.map((line) => line.productId),
            bundle.order.brand,
          )
        : null;
    const gate = confirmGate(
      bundle.lines.map((line) => ({
        productGroup: line.productGroup,
        printType: line.printType,
        route: line.route,
        quantity: line.quantity,
        quantityMicros: line.quantityMicros,
        unitPrice: line.unitPrice,
        productId: line.productId,
        designFileKey: line.designFileKey,
      })),
      {
        customerId: customer.id,
        paymentMode: customer.paymentMode,
        brand: bundle.order.brand,
        designFileKey: bundle.order.designFileKey,
        orderType: bundle.order.orderType,
        lockFileKey,
        tool: {
          cylinderQuantity: bundle.order.cylinderQuantity,
          cylinderUnitPrice: bundle.order.cylinderUnitPrice,
          plateFee: bundle.order.plateFee,
        },
        orderPaid,
        products: saleable,
      },
    );
    if (gate) return fail(new SalesError(gate, gate));

    const now = new Date();
    const at = Math.floor(now.getTime() / 1000);
    const resolvedDesign =
      bundle.order.designFileKey === null && lockFileKey !== null
        ? { designFileKey: lockFileKey, designFileAt: now }
        : {};
    const reservations = await reservationStatements(
      env,
      bundle.lines,
      "draft",
    );
    const confirmed = await env.DB.batch([
      ...reservations,
      env.DB.prepare(
        "update sales_order set state = 'sale', payment_mode = ?, updated_at = ? where id = ? and state = 'draft'",
      ).bind(customer.paymentMode, at, bundle.order.id),
    ]);
    if (runBatchChanges(confirmed, reservations.length) !== 1) {
      return fail(
        new SalesError(
          "invalid_order_state",
          "only a draft confirms straight to sale",
        ),
      );
    }
    if (resolvedDesign.designFileKey !== undefined) {
      await dbFor(env)
        .update(salesOrder)
        .set({
          designFileKey: resolvedDesign.designFileKey,
          designFileAt: resolvedDesign.designFileAt,
        })
        .where(eq(salesOrder.id, bundle.order.id));
    }
    const changes: {
      field: string;
      before: string | null;
      after: string | null;
    }[] = [{ field: "state", before: "draft", after: "sale" }];
    if (customer.paymentMode !== bundle.order.paymentMode) {
      changes.push({
        field: "payment_mode",
        before: bundle.order.paymentMode,
        after: customer.paymentMode,
      });
    }
    await Promise.all([
      clearProductPendingPlateFees(
        env,
        session.actor,
        bundle.lines.map((line) => line.productId),
        bundle.order.code,
      ),
      bindCustomProductCustomerIfNull(
        env,
        session.actor,
        bundle.lines.map((line) => line.productId),
        customer.id,
      ),
      recordFields(env, session.actor, "sales_order", bundle.order.id, changes),
    ]);
    return reloadOrder(env, orderId);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}
