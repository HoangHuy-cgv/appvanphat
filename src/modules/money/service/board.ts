import { accountBoard, hoChiMinhMonth } from "../../cash/public.ts";
import type { Env } from "../../platform/public.ts";
import { blowingBoard } from "./blowing.ts";
import { isMonth } from "./blowing-close.ts";
import { loadBoardReads } from "./board-reads.ts";
import { listOpeningBalanceRows } from "./opening-balances.ts";
import { blowingPayablesByPartner, payablesByPartner } from "./payables.ts";
import {
  blowingInternalDebtsBySeller,
  blowingReceivablesByPartner,
  receivablesByPartner,
} from "./receivables.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { listTransferRows } from "./transfers.ts";
import { listCashVouchers } from "./vouchers.ts";

/**
 * Serves the money desk board. Every whole-table read happens once in
 * {@link loadBoardReads}; each section below reuses the shared rows instead of
 * re-scanning partners, supplier documents, and film-sale records on its own.
 */
export async function moneyBoard(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  const monthParam = new URL(request.url).searchParams.get("month");
  const month =
    monthParam !== null && isMonth(monthParam)
      ? monthParam
      : hoChiMinhMonth(new Date());
  const [reads, vouchers, transfers, openings] = await Promise.all([
    loadBoardReads(env),
    listCashVouchers(env),
    listTransferRows(env),
    listOpeningBalanceRows(env),
  ]);
  const [
    receivables,
    payables,
    blowingReceivables,
    blowingPayables,
    blowingInternalDebts,
    blowing,
  ] = await Promise.all([
    receivablesByPartner(env, reads),
    payablesByPartner(env, reads),
    blowingReceivablesByPartner(env, reads),
    blowingPayablesByPartner(env, reads),
    blowingInternalDebtsBySeller(env, month, reads),
    blowingBoard(env, reads),
  ]);
  const accounts = accountBoard(vouchers, transfers, openings);
  return json(
    {
      receivables,
      payables,
      blowingReceivables,
      blowingPayables,
      blowingInternalDebts,
      accounts,
      vouchers,
      transfers,
      blowing,
    },
    200,
  );
}
