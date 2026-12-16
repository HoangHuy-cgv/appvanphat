import { labelFor } from "../../../labels/index.ts";
import {
  readPaidAmountsForOrders,
  unlinkDraftOrderAllocations,
} from "../../cash/public.ts";
import {
  isInputError,
  recordFields,
  runChanges,
  type Env,
} from "../../platform/public.ts";
import { SalesError } from "../model/order.ts";
import { fail, reloadOrder, scopedBundle } from "./orders.ts";
import {
  allowed,
  forbidden,
  json,
  mayOpen,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";

const CLOSE_ACTION = "cancel_draft_order" as const;
const CANCEL_ACTION = "cancel_confirmed_order" as const;

export async function cancelDraft(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  if (!allowed(session, CLOSE_ACTION)) return forbidden();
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
        new SalesError("invalid_order_state", "only a draft closes this way"),
      );
    }
    const paidMap = await readPaidAmountsForOrders(env, [bundle.order.id]);
    const orderPaid = paidMap.get(bundle.order.id) ?? 0;
    if (orderPaid > 0) {
      return fail(
        new SalesError(
          "amount_below_paid",
          labelFor("error", "amount_below_paid"),
        ),
      );
    }
    const closed = await env.DB.prepare(
      "update sales_order set state = 'cancel', updated_at = ? where id = ? and state = 'draft'",
    )
      .bind(Math.floor(Date.now() / 1000), bundle.order.id)
      .run();
    if (runChanges(closed) !== 1) {
      return fail(
        new SalesError("invalid_order_state", "only a draft closes this way"),
      );
    }
    await unlinkDraftOrderAllocations(
      env,
      session.actor,
      bundle.order.id,
      bundle.order.code,
    );
    await recordFields(env, session.actor, "sales_order", bundle.order.id, [
      { field: "state", before: "draft", after: "cancel" },
    ]);
    return reloadOrder(env, orderId);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

export async function cancelConfirmed(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  if (!allowed(session, CANCEL_ACTION)) return forbidden();
  try {
    const scoped = await scopedBundle(env, session, orderId);
    if (scoped.kind === "missing")
      return fail(
        new SalesError("order_not_found", `${orderId} names no order`),
      );
    if (scoped.kind === "outside") return forbidden();
    const bundle = scoped.bundle;
    if (bundle.order.state !== "sale") {
      return fail(
        new SalesError(
          "invalid_order_state",
          "only a confirmed order cancels this way",
        ),
      );
    }
    const children = bundle.order.liveChildren;
    if (children.length > 0) {
      return json({ error: "live_children", children }, 409);
    }
    const raw = await readJsonRecord(request);
    const reason =
      raw !== null && typeof raw.reason === "string" && raw.reason.trim() !== ""
        ? raw.reason.trim()
        : null;
    const cancelled = await env.DB.prepare(
      "update sales_order set state = 'cancel', updated_at = ? where id = ? and state = 'sale' " +
        "and not exists (select 1 from work_order where sales_order_id = ? and state in ('draft', 'ready', 'in_progress')) " +
        "and not exists (select 1 from delivery where sales_order_id = ? and state in ('delivery_draft', 'delivery_done')) " +
        "and not exists (select 1 from purchase_order where sales_order_id = ? and cancelled_at is null) " +
        "and not exists (select 1 from print_job_line where sales_order_id = ? and print_job_id in " +
        "(select id from print_job where state <> 'cancel'))",
    )
      .bind(
        Math.floor(Date.now() / 1000),
        bundle.order.id,
        bundle.order.id,
        bundle.order.id,
        bundle.order.id,
        bundle.order.id,
      )
      .run();
    if (runChanges(cancelled) !== 1) {
      const reread = await scopedBundle(env, session, orderId);
      if (reread.kind !== "missing" && reread.kind !== "outside") {
        const live = reread.bundle.order.liveChildren;
        if (live.length > 0) {
          return json({ error: "live_children", children: live }, 409);
        }
      }
      return fail(
        new SalesError(
          "invalid_order_state",
          "only a confirmed order without live children cancels",
        ),
      );
    }
    await recordFields(
      env,
      session.actor,
      "sales_order",
      bundle.order.id,
      [{ field: "state", before: "sale", after: "cancel" }],
      reason,
    );
    return reloadOrder(env, orderId);
  } catch (error) {
    if (error instanceof SalesError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}
