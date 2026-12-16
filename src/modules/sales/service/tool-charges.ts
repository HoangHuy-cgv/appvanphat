import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { readPrintToolsByIds } from "../../catalog/public.ts";
import {
  assertBlowingMonthOpen,
  hoChiMinhMonth,
  MoneyError,
} from "../../cash/public.ts";
import {
  isInputError,
  allocateCode,
  readBody,
  recordFields,
  staleEditResponse,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import { SalesError } from "../model/order.ts";
import {
  chargeOrderRefusal,
  chargeStateRefusal,
  chargeTotals,
  parseChargeAmount,
  parseChargeMonth,
  parseToolChargeState,
  selfApprovalRefusal,
} from "../model/tool-charge.ts";
import { salesToolCharge } from "../schema.ts";
import { fail, loadBundle, viewOf } from "./orders.ts";
import { readChargesForOrders } from "./tool-charge-read.ts";
import {
  allowed,
  forbidden,
  json,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";

const CREATE_ACTION = "create_tool_charge" as const;
const APPROVE_ACTION = "approve_tool_charge" as const;
const ENTITY = "sales_tool_charge";

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { salesToolCharge } });
}

type ChargeRow = typeof salesToolCharge.$inferSelect;

async function loadCharge(
  env: Env,
  orderId: string,
  chargeId: string,
): Promise<ChargeRow> {
  const row = await dbFor(env)
    .select()
    .from(salesToolCharge)
    .where(
      and(
        eq(salesToolCharge.id, chargeId),
        eq(salesToolCharge.salesOrderId, orderId),
      ),
    )
    .get();
  if (!row) {
    throw new SalesError(
      "tool_charge_not_found",
      `${chargeId} names no tool charge on ${orderId}`,
    );
  }
  return row;
}

async function assertMonthOpen(env: Env, chargeMonth: string): Promise<void> {
  await assertBlowingMonthOpen(
    env,
    "blowing_machine",
    parseChargeMonth(chargeMonth),
  );
}

async function chargeOfOrder(env: Env, orderId: string, chargeId: string) {
  const charges =
    (await readChargesForOrders(env, [orderId])).get(orderId) ?? [];
  const charge = charges.find((entry) => entry.id === chargeId);
  if (!charge) {
    throw new SalesError(
      "tool_charge_not_found",
      `${chargeId} names no tool charge on ${orderId}`,
    );
  }
  return charge;
}

function amountOf(raw: Record<string, unknown>): number {
  try {
    return parseChargeAmount(raw.amount);
  } catch {
    throw new SalesError(
      "invalid_tool_charge",
      "a tool charge amount is a whole number above zero",
    );
  }
}

async function assertPrintTool(env: Env, printToolId: string): Promise<void> {
  if (printToolId === "") {
    throw new SalesError(
      "invalid_tool_charge",
      "a tool charge names its print tool",
    );
  }
  const found = await readPrintToolsByIds(env, [printToolId]);
  if (!found.has(printToolId)) {
    throw new SalesError(
      "invalid_tool_charge",
      `${printToolId} names no print tool`,
    );
  }
}

async function assertOrderTakesCharge(
  env: Env,
  orderId: string,
): Promise<void> {
  const bundle = await loadBundle(env, orderId);
  if (!bundle)
    throw new SalesError("order_not_found", `${orderId} names no order`);
  const view = await viewOf(env, bundle);
  const refusal = chargeOrderRefusal({
    state: view.state,
    completed: view.completed,
  });
  if (refusal) {
    throw new SalesError(
      refusal,
      "only an open confirmed order takes a post-sale tool charge",
    );
  }
}

export async function createToolCharge(
  env: Env,
  request: Request,
  orderId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, CREATE_ACTION)) return forbidden();
  try {
    await assertOrderTakesCharge(env, orderId);
    const raw = await readBody(request);
    const amount = amountOf(raw);
    const printToolId =
      typeof raw.printToolId === "string" ? raw.printToolId.trim() : "";
    await assertPrintTool(env, printToolId);
    await assertBlowingMonthOpen(env, "blowing_machine", now);
    const totals = chargeTotals(amount);
    const id = crypto.randomUUID();
    const allocated = await allocateCode(env, {
      request: { kind: "document", prefix: "TC" },
      requestId: `sales-tool-charge:${id}`,
    });
    await dbFor(env)
      .insert(salesToolCharge)
      .values({
        id,
        code: allocated.code,
        salesOrderId: orderId,
        printToolId,
        amount,
        vatRate: totals.vatRate,
        vatAmount: totals.vatAmount,
        total: totals.total,
        state: "draft",
        chargeMonth: hoChiMinhMonth(now),
        note: textOrNull(raw.note),
        createdBy: session.employeeId,
        createdAt: now,
        updatedAt: now,
      });
    return json({ charge: await chargeOfOrder(env, orderId, id) }, 201);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (error instanceof MoneyError) return json({ error: error.code }, 400);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

export async function updateToolCharge(
  env: Env,
  request: Request,
  orderId: string,
  chargeId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, CREATE_ACTION)) return forbidden();
  try {
    const current = await loadCharge(env, orderId, chargeId);
    const refusal = chargeStateRefusal(
      parseToolChargeState(current.state),
      "update",
    );
    if (refusal)
      throw new SalesError(refusal, "only a draft tool charge changes");
    await assertMonthOpen(env, current.chargeMonth);
    const raw = await readBody(request);
    const staleCharge = staleEditResponse(raw.updatedAt, current.updatedAt);
    if (staleCharge) return staleCharge;
    const amount = amountOf(raw);
    const printToolId =
      typeof raw.printToolId === "string"
        ? raw.printToolId.trim()
        : current.printToolId;
    await assertPrintTool(env, printToolId);
    const totals = chargeTotals(amount);
    await dbFor(env)
      .update(salesToolCharge)
      .set({
        amount,
        vatRate: totals.vatRate,
        vatAmount: totals.vatAmount,
        total: totals.total,
        printToolId,
        note: raw.note === undefined ? current.note : textOrNull(raw.note),
        updatedAt: now,
      })
      .where(
        and(
          eq(salesToolCharge.id, chargeId),
          eq(salesToolCharge.state, "draft"),
        ),
      );
    return json({ charge: await chargeOfOrder(env, orderId, chargeId) }, 200);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (error instanceof MoneyError) return json({ error: error.code }, 400);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

export async function approveToolCharge(
  env: Env,
  request: Request,
  orderId: string,
  chargeId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, APPROVE_ACTION)) return forbidden();
  try {
    const current = await loadCharge(env, orderId, chargeId);
    const stateRefusal = chargeStateRefusal(
      parseToolChargeState(current.state),
      "approve",
    );
    if (stateRefusal)
      throw new SalesError(
        stateRefusal,
        "only a draft tool charge is approved",
      );
    const identityRefusal = selfApprovalRefusal(
      current.createdBy,
      session.employeeId,
    );
    if (identityRefusal) {
      throw new SalesError(
        identityRefusal,
        "the creator of a tool charge does not approve it",
      );
    }
    await assertOrderTakesCharge(env, orderId);
    await assertMonthOpen(env, current.chargeMonth);
    const updated = await dbFor(env)
      .update(salesToolCharge)
      .set({
        state: "approved",
        approvedBy: session.employeeId,
        approvedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(salesToolCharge.id, chargeId),
          eq(salesToolCharge.state, "draft"),
        ),
      );
    if (updated.meta.changes === 0) {
      throw new SalesError(
        "invalid_tool_charge_state",
        "the tool charge is no longer a draft",
      );
    }
    await recordFields(env, session.actor, ENTITY, chargeId, [
      { field: "state", before: "draft", after: "approved" },
    ]);
    return json({ charge: await chargeOfOrder(env, orderId, chargeId) }, 200);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (error instanceof MoneyError) return json({ error: error.code }, 400);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

export async function cancelToolCharge(
  env: Env,
  request: Request,
  orderId: string,
  chargeId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!allowed(session, CREATE_ACTION)) return forbidden();
  try {
    const current = await loadCharge(env, orderId, chargeId);
    const refusal = chargeStateRefusal(
      parseToolChargeState(current.state),
      "cancel",
    );
    if (refusal)
      throw new SalesError(refusal, "an approved tool charge is immutable");
    const raw = await readJsonRecord(request);
    const reason = raw === null ? null : textOrNull(raw.reason);
    if (reason === null)
      throw new SalesError(
        "missing_reason",
        "cancelling a draft needs a reason",
      );
    await assertMonthOpen(env, current.chargeMonth);
    const updated = await dbFor(env)
      .update(salesToolCharge)
      .set({ state: "cancel", updatedAt: now })
      .where(
        and(
          eq(salesToolCharge.id, chargeId),
          eq(salesToolCharge.state, "draft"),
        ),
      );
    if (updated.meta.changes === 0) {
      throw new SalesError(
        "invalid_tool_charge_state",
        "the tool charge is no longer a draft",
      );
    }
    await recordFields(env, session.actor, ENTITY, chargeId, [
      { field: "state", before: "draft", after: `cancel: ${reason}` },
    ]);
    return json({ charge: await chargeOfOrder(env, orderId, chargeId) }, 200);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (error instanceof MoneyError) return json({ error: error.code }, 400);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}
