import { readCustomer } from "../../catalog/public.ts";
import {
  assertBlowingMonthOpen,
  createVoucherRecord,
  deleteVoucherRecord,
  initialVoucherState,
  listUnallocatedCustomerReceipts,
  MoneyError,
  parseAccount,
  parseAccountingUnit,
  parseVoucherAmount,
  refundedPendingAgainst,
} from "../../cash/public.ts";
import {
  isInputError,
  readBody,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import { listOrderViews } from "../../sales/public.ts";
import type { RefundTarget } from "../model/refund.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";
import {
  buildVoucherView,
  moneyFail,
  remainingRefundCredit,
} from "./vouchers.ts";
import { postedOrderRefundCredit } from "./refund-credit.ts";

type RefundSource = {
  referenceType: "sales_order" | "cash_voucher";
  referenceId: string;
};

function resolveTarget(raw: Record<string, unknown>): RefundSource {
  const orderId = textOrNull(raw.orderId) ?? "";
  const voucherId = textOrNull(raw.voucherId) ?? "";
  if (orderId !== "") {
    return { referenceType: "sales_order", referenceId: orderId };
  }
  if (voucherId !== "") {
    return { referenceType: "cash_voucher", referenceId: voucherId };
  }
  throw new MoneyError(
    "refund_target_missing",
    "a refund names the order or receipt it pays back",
  );
}

export async function listRefundTargets(
  env: Env,
  partnerId: string,
): Promise<RefundTarget[]> {
  const [orders, receipts] = await Promise.all([
    listOrderViews(env),
    listUnallocatedCustomerReceipts(env, partnerId),
  ]);
  const targets: RefundTarget[] = [];
  for (const order of orders) {
    if (
      order.customer.id !== partnerId ||
      order.state !== "sale" ||
      order.refundDue <= 0
    )
      continue;
    const credit = Math.max(
      0,
      order.refundDue -
        (await refundedPendingAgainst(env, "sales_order", order.id)),
    );
    if (credit > 0) {
      targets.push({
        kind: "order",
        id: order.id,
        code: order.code,
        credit,
        createdAt: order.createdAt,
      });
    }
  }
  for (const receipt of receipts) {
    targets.push({
      kind: "receipt",
      id: receipt.id,
      code: receipt.code,
      credit: receipt.unallocatedAmount,
      createdAt: receipt.createdAt,
    });
  }
  return targets.sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
}

export async function listRefundTargetsRoute(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "create_cash_refund") !== "allow")
    return forbidden();
  try {
    const partnerId =
      new URL(request.url).searchParams.get("partnerId")?.trim() ?? "";
    if (partnerId === "") {
      throw new MoneyError(
        "invalid_partner",
        "a refund target list names its customer",
      );
    }
    return json({ targets: await listRefundTargets(env, partnerId) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function createCashRefund(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "create_cash_refund") !== "allow")
    return forbidden();

  try {
    const raw = await readBody(request);
    const partnerId =
      typeof raw.partnerId === "string" ? raw.partnerId.trim() : "";
    if (partnerId === "")
      throw new MoneyError("invalid_partner", "a refund names its customer");
    const customer = await readCustomer(env, partnerId);
    if (!customer || !customer.active) {
      throw new MoneyError(
        "invalid_partner",
        `${partnerId} is no active customer`,
      );
    }
    const amount = parseVoucherAmount(raw.amount);
    const account = parseAccount(raw.account);
    const unit = parseAccountingUnit(raw.unit);
    const note = textOrNull(raw.note);
    await assertBlowingMonthOpen(env, unit, now);
    const target = resolveTarget(raw);
    const credit = await remainingRefundCredit(env, customer.id, target);
    if (amount > credit) {
      throw new MoneyError(
        "over_refund_exceeds_credit",
        `refunding ${amount} exceeds the ${credit} this customer may still be refunded`,
      );
    }

    const state = initialVoucherState(session.role, "customer_refund", "pay");
    const stored = await createVoucherRecord(
      env,
      session.actor,
      {
        kind: "pay",
        category: "customer_refund",
        partnerId: customer.id,
        employeeId: null,
        account,
        unit,
        amount,
        state,
        note,
        createdBy: session.employeeId,
        postedBy: state === "posted" ? session.employeeId : null,
        postedAt: state === "posted" ? now : null,
        settlementMonth: null,
        allocations: [
          {
            referenceType: target.referenceType,
            referenceId: target.referenceId,
            allocatedAmount: amount,
          },
        ],
      },
      now,
    );
    const settled =
      state === "posted" && target.referenceType === "sales_order"
        ? await postedOrderRefundCredit(
            env,
            target.referenceId,
            stored.id,
            amount,
          )
        : await remainingRefundCredit(env, customer.id, target, stored.id);
    if (amount > settled) {
      await deleteVoucherRecord(env, stored.id);
      throw new MoneyError(
        "over_refund_exceeds_credit",
        `refunding ${amount} exceeds the ${Math.max(0, settled)} this customer may still be refunded`,
      );
    }
    return json({ voucher: await buildVoucherView(env, stored) }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
