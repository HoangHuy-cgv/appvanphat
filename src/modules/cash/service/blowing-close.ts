import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { runChanges, type Env } from "../../platform/public.ts";
import { hoChiMinhMonth } from "../model/board.ts";
import { MoneyError, type AccountingUnit } from "../model/voucher.ts";
import { blowingMonthClose } from "../schema.ts";

export type BlowingCloseRow = typeof blowingMonthClose.$inferSelect;

export type BlowingVoucherRaw = {
  id: string;
  code: string;
  kind: string;
  category: string;
  account: string;
  amount: number;
  note: string | null;
  state: string;
  settlementMonth: string | null;
  createdAtSec: number;
};

type BlowingSettlementRaw = {
  kind: string;
  partnerId: string | null;
  amount: number;
};

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { blowingMonthClose } });
}

export async function readCloseRow(
  env: Env,
  month: string,
): Promise<BlowingCloseRow | null> {
  const row = await dbFor(env)
    .select()
    .from(blowingMonthClose)
    .where(eq(blowingMonthClose.month, month))
    .get();
  return row ?? null;
}

export async function assertBlowingMonthOpen(
  env: Env,
  unit: AccountingUnit,
  at: Date,
): Promise<void> {
  if (unit !== "blowing_machine") return;
  const closed = await readCloseRow(env, hoChiMinhMonth(at));
  if (closed) {
    throw new MoneyError(
      "settled_month_locked",
      `blowing month ${closed.month} is closed`,
    );
  }
}

export type BlowingCloseInsert = "ok" | "closed" | "blocked";

/**
 * Close a blowing month in one atomic statement: revenue and cost are
 * recomputed from the tables at insert time, and the row lands only when no
 * close row exists yet and no draft or unapproved blowing voucher is dated
 * in the month. Returns why the insert did not land when it did not.
 */
export async function insertBlowingCloseAtomic(
  env: Env,
  input: {
    month: string;
    closedBy: string;
  },
  now: Date = new Date(),
): Promise<BlowingCloseInsert> {
  const at = Math.floor(now.getTime() / 1000);
  const result = await env.DB.prepare(
    "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) " +
      "select ?, rev, cst, rev - cst, " +
      "case when rev - cst >= 0 then cast(((rev - cst) + 1) / 2 as integer) " +
      "else -cast((abs(rev - cst) + 1) / 2 as integer) end, " +
      "(rev - cst) - (case when rev - cst >= 0 then cast(((rev - cst) + 1) / 2 as integer) " +
      "else -cast((abs(rev - cst) + 1) / 2 as integer) end), ?, ? " +
      "from (select " +
      "(select coalesce(sum(subtotal), 0) from blowing_film_sale where state = 'posted' and " +
      "strftime('%Y-%m', datetime(created_at, 'unixepoch', '+7 hours')) = ?) as rev, " +
      "(select coalesce(sum(amount), 0) from cash_voucher where unit = 'blowing_machine' and state = 'posted' and " +
      "kind = 'pay' and settlement_month is null and " +
      "strftime('%Y-%m', datetime(created_at, 'unixepoch', '+7 hours')) = ?) as cst) " +
      "where not exists (select 1 from blowing_month_close where month = ?) " +
      "and not exists (select 1 from cash_voucher where unit = 'blowing_machine' and state in ('draft', 'unapproved') and " +
      "strftime('%Y-%m', datetime(created_at, 'unixepoch', '+7 hours')) = ?)",
  )
    .bind(
      input.month,
      input.closedBy,
      at,
      input.month,
      input.month,
      input.month,
      input.month,
    )
    .run();
  if (runChanges(result) > 0) return "ok";
  return (await readCloseRow(env, input.month)) === null ? "blocked" : "closed";
}

/** Remove a close row (compensation when the post-insert cross-check disagrees). */
export async function deleteBlowingCloseRow(
  env: Env,
  month: string,
): Promise<void> {
  await env.DB.prepare("delete from blowing_month_close where month = ?")
    .bind(month)
    .run();
}

export async function listPostedBlowingRows(
  env: Env,
): Promise<BlowingVoucherRaw[]> {
  const result = await env.DB.prepare(
    "select id, code, kind, category, account, amount, note, state, settlement_month as settlementMonth, " +
      "created_at as createdAtSec from cash_voucher where unit = 'blowing_machine' and state = 'posted' " +
      "order by created_at desc",
  ).all<BlowingVoucherRaw>();
  return result.results ?? [];
}

export async function listLedgerBlowingRows(
  env: Env,
): Promise<BlowingVoucherRaw[]> {
  const result = await env.DB.prepare(
    "select id, code, kind, category, account, amount, note, state, settlement_month as settlementMonth, " +
      "created_at as createdAtSec from cash_voucher where unit = 'blowing_machine' and state in ('posted', 'unapproved') " +
      "order by created_at desc",
  ).all<BlowingVoucherRaw>();
  return result.results ?? [];
}

export async function listPostedBlowingSettlementRows(
  env: Env,
  month: string,
): Promise<BlowingSettlementRaw[]> {
  const result = await env.DB.prepare(
    "select kind, partner_id as partnerId, amount from cash_voucher " +
      "where unit = 'blowing_machine' and settlement_month = ? and state = 'posted'",
  )
    .bind(month)
    .all<BlowingSettlementRaw>();
  return result.results ?? [];
}

export async function listLiveBlowingSettlementRows(
  env: Env,
  month: string,
): Promise<BlowingSettlementRaw[]> {
  const result = await env.DB.prepare(
    "select kind, partner_id as partnerId, amount from cash_voucher " +
      "where unit = 'blowing_machine' and settlement_month = ? and state in ('draft', 'unapproved', 'posted')",
  )
    .bind(month)
    .all<BlowingSettlementRaw>();
  return result.results ?? [];
}

export async function listDraftBlowingCreatedAts(env: Env): Promise<Date[]> {
  const drafts = await env.DB.prepare(
    "select created_at from cash_voucher where unit = 'blowing_machine' and state in ('draft', 'unapproved')",
  ).all<{ created_at: number }>();
  return (drafts.results ?? []).map(
    (row) => new Date(Number(row.created_at) * 1000),
  );
}
