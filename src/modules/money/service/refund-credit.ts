import {
  computeUnallocatedAmount,
  listVoucherLines,
  MoneyError,
  readVoucherRow,
  refundedAgainst,
  refundedPendingAgainst,
  type VoucherLineInput,
} from "../../cash/public.ts";
import type { Env } from "../../platform/public.ts";
import { loadOrderView } from "../../sales/public.ts";

export async function refundCreditFor(
  env: Env,
  partnerId: string,
  referenceType: VoucherLineInput["referenceType"],
  referenceId: string,
  excludeVoucherId = "",
): Promise<number> {
  if (referenceType === "sales_order") {
    const order = await loadOrderView(env, referenceId);
    if (!order)
      throw new MoneyError(
        "order_not_found",
        `${referenceId} names no sales order`,
      );
    if (order.customer.id !== partnerId) {
      throw new MoneyError(
        "invalid_allocation",
        `${order.code} does not belong to this customer`,
      );
    }
    return Math.max(
      0,
      order.refundDue -
        (await refundedPendingAgainst(
          env,
          referenceType,
          referenceId,
          excludeVoucherId,
        )),
    );
  }
  if (referenceType === "cash_voucher") {
    const receipt = await readVoucherRow(env, referenceId);
    if (!receipt)
      throw new MoneyError(
        "voucher_not_found",
        `${referenceId} names no voucher`,
      );
    if (
      receipt.kind !== "receive" ||
      receipt.category !== "customer_receipt" ||
      receipt.partnerId !== partnerId ||
      receipt.state !== "posted"
    ) {
      throw new MoneyError(
        "invalid_allocation",
        `${receipt.code} is not a posted receipt of this customer`,
      );
    }
    const lines = await listVoucherLines(env, receipt.id);
    const allocated = lines.reduce(
      (sum, line) => sum + line.allocatedAmount,
      0,
    );
    return computeUnallocatedAmount(
      receipt.amount,
      allocated,
      await refundedAgainst(env, referenceType, referenceId, excludeVoucherId),
    );
  }
  throw new MoneyError(
    "invalid_reference",
    `${referenceType} cannot be refunded`,
  );
}

/**
 * Order credit for the post-insert recheck of an immediately-posted
 * (Director) refund, computed as if the voucher itself were absent.
 * A posted refund already shrinks `refundDue` through `orderPaid`, so the
 * floored exclude-own credit still carries the voucher's own amount and
 * would cap a direct refund at half the credit. Adding the own amount back
 * to the unfloored remainder removes exactly the self effect (ERPNext
 * Payment Entry validates the amount against the outstanding as if the
 * entry itself were absent): `amount` fits this credit exactly when the
 * gross overpayment covers every live refund line, own included, so two
 * racing direct refunds still cannot over-refund past the credit.
 */
export async function postedOrderRefundCredit(
  env: Env,
  referenceId: string,
  excludeVoucherId: string,
  ownAmount: number,
): Promise<number> {
  const order = await loadOrderView(env, referenceId);
  if (!order)
    throw new MoneyError(
      "order_not_found",
      `${referenceId} names no sales order`,
    );
  return (
    order.orderPaid -
    order.settlementTotal -
    (await refundedPendingAgainst(
      env,
      "sales_order",
      referenceId,
      excludeVoucherId,
    )) +
    ownAmount
  );
}
