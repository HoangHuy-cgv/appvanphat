import {
  assertBlowingMonthOpen,
  deleteVoucherLineChecked,
  insertVoucherLineGuarded,
  listVoucherLines,
  MoneyError,
  parseAccountingUnit,
  parseVoucherAmount,
  parseVoucherRefType,
  readVoucherLine,
  readVoucherRow,
  type VoucherLineInput,
} from "../../cash/public.ts";
import {
  isInputError,
  readBody,
  recordChange,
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
} from "./voucher-allocations.ts";
import { moneyFail } from "./voucher-common.ts";
import { buildVoucherView } from "./voucher-view.ts";
import {
  forbidden,
  json,
  permissionLevel,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";

export async function allocateVoucherToOrder(
  env: Env,
  request: Request,
  voucherId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "unlink_voucher_allocation") !== "allow")
    return forbidden();

  try {
    const current = await readVoucherRow(env, voucherId);
    if (!current)
      throw new MoneyError("voucher_not_found", `${voucherId} not found`);
    const customerReceipt =
      current.kind === "receive" && current.category === "customer_receipt";
    const filmReceipt =
      current.kind === "receive" && current.category === "film_sale_receipt";
    const supplierPayment =
      current.kind === "pay" && current.category === "supplier_payment";
    if (
      current.state !== "posted" ||
      !(customerReceipt || filmReceipt || supplierPayment) ||
      current.partnerId === null
    ) {
      throw new MoneyError(
        "invalid_voucher_state",
        "only posted customer receipts, film sale receipts, and supplier payments can be allocated",
      );
    }
    await assertBlowingMonthOpen(
      env,
      parseAccountingUnit(current.unit),
      current.createdAt,
    );
    const raw = await readBody(request);
    const allocatedAmount = parseVoucherAmount(raw.allocatedAmount);
    let target: VoucherLineInput;
    if (customerReceipt) {
      const orderId = typeof raw.orderId === "string" ? raw.orderId.trim() : "";
      if (orderId === "")
        throw new MoneyError("invalid_allocation", "target orderId required");
      target = {
        referenceType: "sales_order",
        referenceId: orderId,
        allocatedAmount,
      };
    } else if (filmReceipt) {
      const [parsed] = parseFilmSaleAllocations({
        allocations: [
          {
            referenceType: "film_sale",
            referenceId: raw.referenceId,
            allocatedAmount,
          },
        ],
      });
      if (!parsed)
        throw new MoneyError("invalid_allocation", "target film sale required");
      target = parsed;
    } else {
      const [parsed] = parseSupplierAllocations({
        allocations: [
          {
            referenceType: raw.referenceType,
            referenceId: raw.referenceId,
            allocatedAmount,
          },
        ],
      });
      if (!parsed)
        throw new MoneyError("invalid_allocation", "target document required");
      target = parsed;
    }

    const view = await buildVoucherView(env, current);
    if (allocatedAmount > view.unallocatedAmount) {
      throw new MoneyError(
        "allocation_exceeds_amount",
        `requested ${allocatedAmount} exceeds unallocated ${view.unallocatedAmount}`,
      );
    }
    if (customerReceipt)
      await assertOrderTargetsValid(env, current.partnerId, [target]);
    else if (filmReceipt)
      await assertFilmSaleTargetsValid(env, current.partnerId, [target], null);
    else
      await assertSupplierTargetsValid(env, current.partnerId, [target], null);

    const lineId = await insertVoucherLineGuarded(env, current.id, target);
    if (lineId === null) {
      throw new MoneyError(
        "allocation_exceeds_amount",
        `requested ${allocatedAmount} exceeds the remaining unallocated amount`,
      );
    }
    try {
      const fresh = (await listVoucherLines(env, current.id)).map((line) => ({
        referenceType: parseVoucherRefType(line.referenceType),
        referenceId: line.referenceId,
        allocatedAmount: line.allocatedAmount,
      }));
      if (filmReceipt)
        await assertFilmSaleTargetsValid(
          env,
          current.partnerId,
          fresh.filter((line) => line.referenceType === "film_sale"),
          current.id,
        );
      else if (!customerReceipt)
        await assertSupplierTargetsValid(
          env,
          current.partnerId,
          fresh.filter(
            (line) =>
              line.referenceType === "purchase_order" ||
              line.referenceType === "print_job",
          ),
          current.id,
        );
    } catch (error) {
      await deleteVoucherLineChecked(env, lineId);
      throw error;
    }
    await recordChange(env, session.actor, {
      entity: "cash_voucher",
      entityId: current.id,
      field: "allocation",
      before: null,
      after: `${target.referenceId}:${allocatedAmount}`,
    });
    const fresh = await readVoucherRow(env, current.id);
    if (!fresh) throw new MoneyError("voucher_not_found", voucherId);
    return json({ voucher: await buildVoucherView(env, fresh) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export async function unlinkVoucherLine(
  env: Env,
  request: Request,
  lineId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "unlink_voucher_allocation") !== "allow")
    return forbidden();

  try {
    const line = await readVoucherLine(env, lineId);
    if (!line)
      throw new MoneyError(
        "voucher_not_found",
        `${lineId} allocation line not found`,
      );
    const voucher = await readVoucherRow(env, line.cashVoucherId);
    if (!voucher) throw new MoneyError("voucher_not_found", line.cashVoucherId);
    if (voucher.state === "cancel") {
      throw new MoneyError(
        "invalid_voucher_state",
        "cannot unlink a cancelled voucher",
      );
    }
    if (voucher.state === "unapproved") {
      throw new MoneyError(
        "invalid_voucher_state",
        "cannot unlink an unapproved voucher",
      );
    }
    if (voucher.settlementMonth !== null) {
      throw new MoneyError(
        "settled_month_locked",
        "cannot unlink a settlement voucher",
      );
    }
    await assertBlowingMonthOpen(
      env,
      parseAccountingUnit(voucher.unit),
      voucher.createdAt,
    );
    const raw = await readJsonRecord(request);
    const reason =
      raw !== null && typeof raw === "object" ? textOrNull(raw.reason) : null;
    if (voucher.state === "posted" && reason === null) {
      throw new MoneyError(
        "missing_reason",
        "unlinking a posted allocation requires a reason",
      );
    }

    const removed = await deleteVoucherLineChecked(env, line.id);
    if (!removed) {
      throw new MoneyError(
        "voucher_not_found",
        `${lineId} allocation line not found`,
      );
    }
    await recordChange(env, session.actor, {
      entity: "cash_voucher",
      entityId: voucher.id,
      field: "allocation_unlink",
      before: `${line.referenceType}:${line.referenceId}:${line.allocatedAmount}`,
      after: null,
      ...(reason ? { reason } : {}),
    });
    const updated = await readVoucherRow(env, voucher.id);
    if (!updated) throw new MoneyError("voucher_not_found", voucher.id);
    return json({ voucher: await buildVoucherView(env, updated) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
