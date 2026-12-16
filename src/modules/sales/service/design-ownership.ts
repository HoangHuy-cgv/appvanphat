import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { readCustomer } from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import { quotation, salesOrder, salesOrderLine } from "../schema.ts";
import { ownOrder } from "./session.ts";

export type DesignFileOwner =
  | { kind: "quotation"; id: string; customerId: string }
  | { kind: "order"; id: string; customerId: string }
  | { kind: "none" };

export async function findDesignFileOwner(
  env: Env,
  key: string,
): Promise<DesignFileOwner> {
  const db = drizzle(env.DB, {
    schema: { quotation, salesOrder, salesOrderLine },
  });
  const quote = await db
    .select({ id: quotation.id, customerId: quotation.customerId })
    .from(quotation)
    .where(eq(quotation.designFileKey, key))
    .get();
  if (quote)
    return { kind: "quotation", id: quote.id, customerId: quote.customerId };
  const order = await db
    .select({ id: salesOrder.id, customerId: salesOrder.customerId })
    .from(salesOrder)
    .where(eq(salesOrder.designFileKey, key))
    .get();
  if (order)
    return { kind: "order", id: order.id, customerId: order.customerId };
  const line = await db
    .select({ orderId: salesOrderLine.orderId })
    .from(salesOrderLine)
    .where(eq(salesOrderLine.designFileKey, key))
    .get();
  if (line) {
    const parent = await db
      .select({ id: salesOrder.id, customerId: salesOrder.customerId })
      .from(salesOrder)
      .where(eq(salesOrder.id, line.orderId))
      .get();
    if (parent)
      return { kind: "order", id: parent.id, customerId: parent.customerId };
  }
  return { kind: "none" };
}

export async function authorizeDesignFileRead(
  env: Env,
  session: { role: string; employeeId: string },
  key: string,
  uploadedBy: string | null,
): Promise<{ ok: true } | { ok: false; status: 403 | 404 }> {
  const owner = await findDesignFileOwner(env, key);
  if (owner.kind === "none") {
    return uploadedBy !== null && uploadedBy === session.employeeId
      ? { ok: true }
      : { ok: false, status: 404 };
  }
  const customer = await readCustomer(env, owner.customerId);
  if (
    !ownOrder(session.role, session.employeeId, customer?.salespersonId ?? null)
  ) {
    return { ok: false, status: 403 };
  }
  return { ok: true };
}
