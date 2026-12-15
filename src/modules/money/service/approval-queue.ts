import { listEmployeeNames } from "../../access/public.ts";
import { pendingPaymentVouchers, type LedgerRow } from "../../cash/public.ts";
import type { Env } from "../../platform/public.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { listCashVouchers } from "./vouchers.ts";

export type PendingPaymentVoucher = LedgerRow & {
  creatorName: string | null;
};

export async function approvalQueue(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "approve_payment_voucher") !== "allow")
    return forbidden();
  const [rows, employees] = await Promise.all([
    listCashVouchers(env),
    listEmployeeNames(env),
  ]);
  const names = new Map(employees.map((person) => [person.id, person.name]));
  const vouchers: PendingPaymentVoucher[] = pendingPaymentVouchers(rows).map(
    (row) => ({
      ...row,
      creatorName: names.get(row.createdBy) ?? null,
    }),
  );
  return json(
    {
      vouchers,
      count: vouchers.length,
      total: vouchers.reduce((sum, voucher) => sum + voucher.amount, 0),
    },
    200,
  );
}
