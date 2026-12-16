import {
  assertBlowingMonthOpen,
  listPostedBlowingSettlementRows,
  listVoucherLines,
  MoneyError,
  ownerOfPartner,
  ownerShare,
  parseAccountingUnit,
  parseVoucherRefType,
  parseVoucherState,
  readCloseRow,
  readVoucherRow,
  settlementEvent,
  settlementOf,
  transitionVoucherState,
  type SettlementGuard,
  type SettlementRow,
} from "../../cash/public.ts";
import { readCustomer, readPartner } from "../../catalog/public.ts";
import {
  isInputError,
  recordChange,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import { assertSupplierTargetsValid } from "./payables.ts";
import {
  assertFilmSaleTargetsValid,
  assertOrderTargetsValid,
} from "./voucher-allocations.ts";
import {
  moneyFail,
  ownCustomer,
  remainingRefundCredit,
} from "./voucher-common.ts";
import { buildVoucherView } from "./voucher-view.ts";
import {
  forbidden,
  json,
  permissionLevel,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";

export async function approveVoucher(
  env: Env,
  request: Request,
  voucherId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "submit_money_in_voucher") !== "allow")
    return forbidden();

  try {
    const current = await readVoucherRow(env, voucherId);
    if (!current)
      throw new MoneyError("voucher_not_found", `${voucherId} not found`);
    if (current.state !== "draft" && current.state !== "unapproved") {
      throw new MoneyError(
        "invalid_voucher_state",
        "only draft vouchers can be posted",
      );
    }
    if (current.state === "unapproved" && current.kind !== "pay") {
      throw new MoneyError(
        "invalid_voucher_state",
        "only unapproved payments can be approved",
      );
    }
    if (current.state === "unapproved") {
      if (permissionLevel(session, "approve_payment_voucher") !== "allow")
        return forbidden();
      if (current.createdBy === session.employeeId) {
        throw new MoneyError(
          "voucher_self_approval",
          "the creator cannot approve their own payment",
        );
      }
    }
    if (
      current.category === "customer_refund" &&
      permissionLevel(session, "approve_cash_refund") !== "allow"
    ) {
      throw new MoneyError(
        "no_permission_refund",
        "only director approves customer refund",
      );
    }
    if (current.state === "draft" && current.settlementMonth !== null) {
      throw new MoneyError(
        "settled_month_locked",
        "settlement voucher is locked",
      );
    }
    await assertBlowingMonthOpen(
      env,
      parseAccountingUnit(current.unit),
      current.createdAt,
    );
    const storedLines = await listVoucherLines(env, current.id);
    const lines = storedLines.map((line) => ({
      referenceType: parseVoucherRefType(line.referenceType),
      referenceId: line.referenceId,
      allocatedAmount: line.allocatedAmount,
    }));
    if (current.category === "customer_refund") {
      const line = lines[0];
      if (!line)
        throw new MoneyError(
          "refund_target_missing",
          "the refund target is missing",
        );
      const credit = await remainingRefundCredit(
        env,
        current.partnerId,
        line,
        current.id,
      );
      if (current.amount > credit) {
        throw new MoneyError(
          "over_refund_exceeds_credit",
          `refunding ${current.amount} exceeds the ${credit} still available`,
        );
      }
    }
    if (current.partnerId !== null) {
      const partner = await readPartner(env, current.partnerId);
      if (!partner || !partner.active) {
        throw new MoneyError(
          "invalid_partner",
          `${current.partnerId} is no active partner`,
        );
      }
      await assertOrderTargetsValid(env, current.partnerId, lines);
      await assertSupplierTargetsValid(
        env,
        current.partnerId,
        lines,
        current.id,
      );
      await assertFilmSaleTargetsValid(
        env,
        current.partnerId,
        lines,
        current.id,
      );
    }
    let settlementGuard: SettlementGuard | undefined;
    if (current.settlementMonth !== null) {
      const close = await readCloseRow(env, current.settlementMonth);
      if (!close) {
        throw new MoneyError(
          "month_not_closed",
          `blowing month ${current.settlementMonth} has no close row`,
        );
      }
      const owner = ownerOfPartner(current.partnerId);
      const share = ownerShare(close, owner);
      const posted = await listPostedBlowingSettlementRows(
        env,
        current.settlementMonth,
      );
      const rows: SettlementRow[] = posted.map((row) => ({
        owner: ownerOfPartner(row.partnerId),
        kind: row.kind === "receive" ? "receive" : "pay",
        amount: Number(row.amount),
      }));
      const state = settlementOf(owner, share, rows);
      const event = settlementEvent(state.remaining);
      const kind = current.kind === "receive" ? "receive" : "pay";
      if (event === null || event.kind !== kind || current.amount > event.cap) {
        throw new MoneyError(
          "payout_exceeds_share",
          `amount ${current.amount} exceeds the ${state.remaining} still due to ${owner}`,
        );
      }
      settlementGuard = {
        month: current.settlementMonth,
        owner,
        kind,
        amount: current.amount,
        share,
      };
    }
    const moved = await transitionVoucherState(
      env,
      current.id,
      [current.state],
      {
        state: "posted",
        postedBy: session.employeeId,
        postedAt: now,
        lineCount: storedLines.length,
        lineSum: storedLines.reduce(
          (sum, line) => sum + line.allocatedAmount,
          0,
        ),
        ...(settlementGuard ? { settlement: settlementGuard } : {}),
      },
      now,
    );
    if (!moved) {
      if (settlementGuard) {
        const unchanged = await readVoucherRow(env, current.id);
        if (unchanged && unchanged.state === current.state) {
          throw new MoneyError(
            "payout_exceeds_share",
            `amount ${current.amount} exceeds the share still due for ${settlementGuard.month}`,
          );
        }
      }
      return json({ error: "concurrent_edit" }, 409);
    }
    await recordChange(env, session.actor, {
      entity: "cash_voucher",
      entityId: current.id,
      field: "state",
      before: current.state,
      after: "posted",
    });
    const updated = await readVoucherRow(env, current.id);
    if (!updated) throw new MoneyError("voucher_not_found", voucherId);
    return json({ voucher: await buildVoucherView(env, updated) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function cancelVoucher(
  env: Env,
  request: Request,
  voucherId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();

  try {
    const current = await readVoucherRow(env, voucherId);
    if (!current)
      throw new MoneyError("voucher_not_found", `${voucherId} not found`);
    if (current.state === "cancel") {
      throw new MoneyError(
        "invalid_voucher_state",
        "voucher is already cancelled",
      );
    }
    if (current.category === "scrap_sale") {
      throw new MoneyError(
        "scrap_sale_linked",
        `${current.code} belongs to a scrap sale; cancel it from Kho`,
      );
    }
    if (current.settlementMonth !== null && current.state !== "unapproved") {
      throw new MoneyError(
        "settled_month_locked",
        "settlement voucher cannot be cancelled",
      );
    }
    await assertBlowingMonthOpen(
      env,
      parseAccountingUnit(current.unit),
      current.createdAt,
    );

    const body = await readJsonRecord(request);
    const reason =
      body !== null && typeof body === "object"
        ? textOrNull(body.reason)
        : null;

    if (current.state === "draft") {
      const perm = permissionLevel(session, "cancel_draft_voucher");
      if (perm !== "allow" && perm !== "scoped") return forbidden();
      if (perm === "scoped") {
        if (
          current.createdBy !== session.employeeId ||
          current.kind !== "receive"
        )
          return forbidden();
        if (current.partnerId !== null) {
          const customer = await readCustomer(env, current.partnerId);
          if (
            !ownCustomer(
              session.role,
              session.employeeId,
              customer?.salespersonId ?? null,
            )
          ) {
            return forbidden();
          }
        }
      }
    } else if (current.state === "unapproved") {
      if (permissionLevel(session, "approve_payment_voucher") !== "allow")
        return forbidden();
      if (reason === null) {
        throw new MoneyError(
          "missing_reason",
          "cancelling an unapproved voucher requires a reason",
        );
      }
    } else {
      if (permissionLevel(session, "submit_money_in_voucher") !== "allow")
        return forbidden();
      if (reason === null) {
        throw new MoneyError(
          "missing_reason",
          "cancelling a posted voucher requires a reason",
        );
      }
    }

    const moved = await transitionVoucherState(
      env,
      current.id,
      [parseVoucherState(current.state)],
      { state: "cancel" },
      now,
    );
    if (!moved) return json({ error: "concurrent_edit" }, 409);
    await recordChange(env, session.actor, {
      entity: "cash_voucher",
      entityId: current.id,
      field: "state",
      before: current.state,
      after: "cancel",
      ...(reason ? { reason } : {}),
    });
    const updated = await readVoucherRow(env, current.id);
    if (!updated) throw new MoneyError("voucher_not_found", voucherId);
    return json({ voucher: await buildVoucherView(env, updated) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
