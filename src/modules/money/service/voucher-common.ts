import { MoneyError, parseVoucherRefType } from "../../cash/public.ts";
import { InputError, isInputError, type Env } from "../../platform/public.ts";
import { refundCreditFor } from "./refund-credit.ts";
import { json } from "./session.ts";

export async function remainingRefundCredit(
  env: Env,
  partnerId: string | null,
  reference: { referenceType: string; referenceId: string },
  excludeVoucherId = "",
): Promise<number> {
  if (partnerId === null) {
    throw new MoneyError("invalid_partner", "the refund has no customer");
  }
  return refundCreditFor(
    env,
    partnerId,
    parseVoucherRefType(reference.referenceType),
    reference.referenceId,
    excludeVoucherId,
  );
}

export function moneyFail(error: MoneyError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  if (
    error.code === "voucher_not_found" ||
    error.code === "order_not_found" ||
    error.code === "film_sale_not_found"
  ) {
    return json({ error: error.code }, 404);
  }
  if (error.code === "no_permission_refund")
    return json({ error: error.code }, 403);
  return json({ error: error.code }, 400);
}

export function ownCustomer(
  role: string,
  employeeId: string,
  salespersonId: string | null,
): boolean {
  if (role !== "sales") return true;
  return salespersonId !== null && salespersonId === employeeId;
}
