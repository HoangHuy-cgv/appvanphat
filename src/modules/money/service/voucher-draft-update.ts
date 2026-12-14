import {
  assertAllocationsWithinAmount,
  assertBlowingMonthOpen,
  listVoucherLines,
  MoneyError,
  parseAccount,
  parseAccountingUnit,
  parseCategoryOf,
  parseVoucherAmount,
  readVoucherRow,
  replaceVoucherLinesGuarded,
  updateVoucherDraftFields,
  updateVoucherLineAmountGuarded,
  type VoucherLineInput,
} from "../../cash/public.ts";
import { readCustomer } from "../../catalog/public.ts";
import {
  isInputError,
  readBody,
  recordChange,
  staleEditResponse,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import {
  assertSupplierTargetsValid,
  parseSupplierAllocations,
} from "./payables.ts";
import {
  assertFilmSaleTargetsValid,
  assertOrderTargetsValid,
  parseFilmSaleAllocations,
  parseOrderAllocations,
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
  sessionFor,
  unauthorized,
} from "./session.ts";

export async function updateDraftVoucher(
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
    if (current.category === "scrap_sale") {
      throw new MoneyError(
        "scrap_sale_linked",
        `${current.code} belongs to a scrap sale; edit it from Kho`,
      );
    }
    if (current.state !== "draft") {
      throw new MoneyError(
        "voucher_not_editable",
        "only a draft voucher can be edited",
      );
    }
    if (current.settlementMonth !== null) {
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
    const perm = permissionLevel(session, "cancel_draft_voucher");
    if (perm !== "allow" && perm !== "scoped") return forbidden();
    const scoped = perm === "scoped";
    if (scoped) {
      if (
        current.createdBy !== session.employeeId ||
        current.kind !== "receive" ||
        current.category !== "customer_receipt"
      )
        return forbidden();
      if (current.unit !== "van_phat") return forbidden();
      if (current.partnerId === null) return forbidden();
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

    const raw = await readBody(request);
    const staleVoucher = staleEditResponse(raw.updatedAt, current.updatedAt);
    if (staleVoucher) return staleVoucher;
    const kind = current.kind === "receive" ? "receive" : "pay";
    const category = parseCategoryOf(kind, current.category);
    const amount = Object.hasOwn(raw, "amount")
      ? parseVoucherAmount(raw.amount)
      : current.amount;
    const account = Object.hasOwn(raw, "account")
      ? parseAccount(raw.account)
      : parseAccount(current.account);
    const unit = Object.hasOwn(raw, "unit")
      ? parseAccountingUnit(raw.unit)
      : parseAccountingUnit(current.unit);
    if (scoped && unit !== "van_phat") return forbidden();
    const note = Object.hasOwn(raw, "note")
      ? textOrNull(raw.note)
      : current.note;
    if (unit === "blowing_machine" && current.unit !== "blowing_machine") {
      await assertBlowingMonthOpen(env, unit, current.createdAt);
    }

    const lines = await listVoucherLines(env, current.id);
    let linesChanged = false;
    let nextLines: VoucherLineInput[] | null = null;
    let refundLineAmount: { lineId: string; amount: number } | null = null;

    if (kind === "receive" && category === "customer_receipt") {
      if (Object.hasOwn(raw, "allocations") || Object.hasOwn(raw, "orderId")) {
        const next = parseOrderAllocations(raw, amount);
        assertAllocationsWithinAmount(amount, next);
        if (current.partnerId === null)
          throw new MoneyError("invalid_customer", "voucher needs a partner");
        await assertOrderTargetsValid(env, current.partnerId, next);
        if (scoped && next.length === 0) {
          throw new MoneyError(
            "invalid_allocation",
            "sales receipt draft must target a sales order",
          );
        }
        nextLines = next;
        linesChanged = true;
      } else {
        const allocated = lines.reduce(
          (sum, line) => sum + line.allocatedAmount,
          0,
        );
        if (allocated > amount) {
          throw new MoneyError(
            "allocation_exceeds_amount",
            `existing allocations ${allocated} exceed the new amount ${amount}`,
          );
        }
        if (scoped && lines.length === 0) {
          throw new MoneyError(
            "invalid_allocation",
            "sales receipt draft must target a sales order",
          );
        }
      }
    } else if (kind === "receive" && category === "film_sale_receipt") {
      if (scoped) return forbidden();
      if (Object.hasOwn(raw, "allocations") || Object.hasOwn(raw, "orderId")) {
        const next = parseFilmSaleAllocations(raw);
        assertAllocationsWithinAmount(amount, next);
        if (current.partnerId === null)
          throw new MoneyError("invalid_customer", "voucher needs a partner");
        await assertFilmSaleTargetsValid(
          env,
          current.partnerId,
          next,
          current.id,
        );
        nextLines = next;
        linesChanged = true;
      } else {
        const allocated = lines.reduce(
          (sum, line) => sum + line.allocatedAmount,
          0,
        );
        if (allocated > amount) {
          throw new MoneyError(
            "allocation_exceeds_amount",
            `existing allocations ${allocated} exceed the new amount ${amount}`,
          );
        }
      }
    } else if (kind === "receive") {
      if (scoped) return forbidden();
      if (Object.hasOwn(raw, "allocations") || Object.hasOwn(raw, "orderId")) {
        const next = parseOrderAllocations(raw, amount);
        if (next.length > 0) {
          throw new MoneyError(
            "invalid_allocation",
            `${category} carries no allocation`,
          );
        }
      }
    } else if (category === "customer_refund") {
      if (scoped) return forbidden();
      const line = lines[0];
      if (!line)
        throw new MoneyError(
          "refund_target_missing",
          "the refund target is missing",
        );
      if (amount !== current.amount) {
        const credit = await remainingRefundCredit(
          env,
          current.partnerId,
          line,
          current.id,
        );
        if (amount > credit) {
          throw new MoneyError(
            "over_refund_exceeds_credit",
            `refunding ${amount} exceeds the ${credit} still available`,
          );
        }
        refundLineAmount = { lineId: line.id, amount };
        linesChanged = true;
      }
    } else if (category === "supplier_payment") {
      if (scoped) return forbidden();
      if (Object.hasOwn(raw, "allocations")) {
        const next = parseSupplierAllocations(raw);
        assertAllocationsWithinAmount(amount, next);
        if (current.partnerId === null)
          throw new MoneyError("invalid_partner", "voucher needs a supplier");
        await assertSupplierTargetsValid(
          env,
          current.partnerId,
          next,
          current.id,
        );
        nextLines = next;
        linesChanged = true;
      } else {
        const allocated = lines.reduce(
          (sum, line) => sum + line.allocatedAmount,
          0,
        );
        if (allocated > amount) {
          throw new MoneyError(
            "allocation_exceeds_amount",
            `existing allocations ${allocated} exceed the new amount ${amount}`,
          );
        }
      }
    } else if (
      Object.hasOwn(raw, "allocations") ||
      Object.hasOwn(raw, "orderId")
    ) {
      if (scoped) return forbidden();
      throw new MoneyError(
        "invalid_allocation",
        `${category} carries no allocation`,
      );
    } else if (scoped) {
      return forbidden();
    }

    const moved = await updateVoucherDraftFields(
      env,
      current.id,
      { amount, account, unit, note },
      now,
      current.updatedAt,
    );
    if (!moved) return json({ error: "concurrent_edit" }, 409);
    if (nextLines !== null) {
      const linesMoved = await replaceVoucherLinesGuarded(
        env,
        current.id,
        nextLines,
        now,
        now,
      );
      if (!linesMoved) return json({ error: "concurrent_edit" }, 409);
    }
    if (refundLineAmount !== null) {
      const lineMoved = await updateVoucherLineAmountGuarded(
        env,
        current.id,
        refundLineAmount.lineId,
        refundLineAmount.amount,
        now,
        now,
      );
      if (!lineMoved) return json({ error: "concurrent_edit" }, 409);
    }

    if (amount !== current.amount) {
      await recordChange(env, session.actor, {
        entity: "cash_voucher",
        entityId: current.id,
        field: "amount",
        before: String(current.amount),
        after: String(amount),
      });
    }
    if (account !== current.account) {
      await recordChange(env, session.actor, {
        entity: "cash_voucher",
        entityId: current.id,
        field: "account",
        before: current.account,
        after: account,
      });
    }
    if (unit !== current.unit) {
      await recordChange(env, session.actor, {
        entity: "cash_voucher",
        entityId: current.id,
        field: "unit",
        before: current.unit,
        after: unit,
      });
    }
    if (note !== current.note) {
      await recordChange(env, session.actor, {
        entity: "cash_voucher",
        entityId: current.id,
        field: "note",
        before: current.note,
        after: note,
      });
    }
    if (linesChanged) {
      await recordChange(env, session.actor, {
        entity: "cash_voucher",
        entityId: current.id,
        field: "allocation",
        before: "previous",
        after: "edited",
      });
    }

    const updated = await readVoucherRow(env, current.id);
    if (!updated) throw new MoneyError("voucher_not_found", voucherId);
    return json({ voucher: await buildVoucherView(env, updated) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
