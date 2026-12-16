import type { Env } from "../../platform/public.ts";
import {
  hoChiMinhMonth,
  listLedgerBlowingRows,
  parseAccount,
  parseCategoryOf,
  type BlowingLine,
  type MoneyBoard,
} from "../../cash/public.ts";
import { summarizeBlowing } from "../model/blowing.ts";
import type { BoardReads } from "./board-reads.ts";
import { filmSaleViews } from "./blowing-sales.ts";

export async function blowingBoard(
  env: Env,
  reads?: BoardReads,
): Promise<MoneyBoard["blowing"]> {
  const [rawRows, sales] = reads
    ? [reads.blowingLedgerRows, await filmSaleViews(env, reads)]
    : await Promise.all([listLedgerBlowingRows(env), filmSaleViews(env)]);
  const rows: BlowingLine[] = rawRows.map((raw) => {
    const createdAt = new Date(Number(raw.createdAtSec) * 1000);
    const kind = raw.kind === "receive" ? "receive" : "pay";
    return {
      id: raw.id,
      code: raw.code,
      kind,
      category: parseCategoryOf(kind, raw.category),
      account: parseAccount(raw.account),
      unit: "blowing_machine",
      amount: Number(raw.amount),
      note: raw.note,
      state: raw.state === "unapproved" ? "unapproved" : "posted",
      settlement: raw.settlementMonth !== null,
      createdAt: createdAt.toISOString(),
      month: raw.settlementMonth ?? hoChiMinhMonth(createdAt),
    };
  });
  const summary = summarizeBlowing(
    sales.map((sale) => ({
      state: sale.state,
      subtotal: sale.subtotal,
      month: sale.month,
    })),
    rawRows
      .filter((raw) => raw.state === "posted")
      .map((raw) => ({
        kind: raw.kind === "receive" ? ("receive" as const) : ("pay" as const),
        amount: Number(raw.amount),
        settlementMonth: raw.settlementMonth,
        month: hoChiMinhMonth(new Date(Number(raw.createdAtSec) * 1000)),
      })),
  );
  return { fund: summary.fund, months: summary.months, rows, sales };
}
