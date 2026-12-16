import type { Env } from "../../platform/public.ts";
import { InputError, isInputError, readBody } from "../../platform/public.ts";
import {
  deleteBlowingCloseRow,
  hoChiMinhMonth,
  insertBlowingCloseAtomic,
  listDraftBlowingCreatedAts,
  listFilmSaleRecords,
  listPostedBlowingRows,
  MoneyError,
  parseFilmSaleState,
  readCloseRow,
  type BlowingCloseRow,
} from "../../cash/public.ts";
import { summarizeBlowing } from "../model/blowing.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";

function fail(error: MoneyError | InputError): Response {
  if (isInputError(error)) return json({ error: error.code }, 400);
  if (error.code === "month_not_closed")
    return json({ error: error.code }, 404);
  return json({ error: error.code }, 400);
}

export function isMonth(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value.trim())
  );
}

type BlowingCloseView = {
  month: string;
  revenue: number;
  cost: number;
  result: number;
  vpShare: number;
  tnShare: number;
  closedBy: string;
  closedAt: string;
};

function toView(row: BlowingCloseRow): BlowingCloseView {
  return {
    month: row.month,
    revenue: row.revenue,
    cost: row.cost,
    result: row.result,
    vpShare: row.vpShare,
    tnShare: row.tnShare,
    closedBy: row.closedBy,
    closedAt: row.closedAt.toISOString(),
  };
}

export async function closeBlowingMonthRecord(
  env: Env,
  month: string,
  closedBy: string,
  now: Date = new Date(),
): Promise<BlowingCloseRow> {
  if (!isMonth(month) || month >= hoChiMinhMonth(now)) {
    throw new MoneyError("invalid_month", `${month} is not a closable month`);
  }
  if (await readCloseRow(env, month)) {
    throw new MoneyError(
      "already_settled",
      `blowing month ${month} is already closed`,
    );
  }
  const draftDates = await listDraftBlowingCreatedAts(env);
  for (const draftAt of draftDates) {
    if (hoChiMinhMonth(draftAt) === month) {
      throw new MoneyError(
        "draft_voucher_exists",
        `a draft or unapproved blowing voucher is still open in ${month}`,
      );
    }
  }

  const outcome = await insertBlowingCloseAtomic(env, { month, closedBy }, now);
  if (outcome === "closed") {
    throw new MoneyError(
      "already_settled",
      `blowing month ${month} is already closed`,
    );
  }
  if (outcome === "blocked") {
    throw new MoneyError(
      "draft_voucher_exists",
      `a draft or unapproved blowing voucher is still open in ${month}`,
    );
  }
  const stored = await readCloseRow(env, month);
  if (!stored)
    throw new MoneyError(
      "already_settled",
      `blowing month ${month} is already closed`,
    );
  await crossCheckClose(env, month, stored);
  return stored;
}

async function crossCheckClose(
  env: Env,
  month: string,
  stored: BlowingCloseRow,
): Promise<void> {
  const [sales, vouchers] = await Promise.all([
    listFilmSaleRecords(env),
    listPostedBlowingRows(env),
  ]);
  const summary = summarizeBlowing(
    sales.map((sale) => ({
      state: parseFilmSaleState(sale.state),
      subtotal: Number(sale.subtotal),
      month: hoChiMinhMonth(sale.createdAt),
    })),
    vouchers.map((voucher) => ({
      kind:
        voucher.kind === "receive" ? ("receive" as const) : ("pay" as const),
      amount: Number(voucher.amount),
      settlementMonth: voucher.settlementMonth,
      month: hoChiMinhMonth(new Date(Number(voucher.createdAtSec) * 1000)),
    })),
  );
  const totals = summary.months.find((entry) => entry.month === month);
  const revenue = totals?.revenue ?? 0;
  const cost = totals?.expense ?? 0;
  const result = revenue - cost;
  const vpShare = Math.sign(result) * Math.ceil(Math.abs(result) / 2);
  if (
    stored.revenue !== revenue ||
    stored.cost !== cost ||
    stored.result !== result ||
    stored.vpShare !== vpShare ||
    stored.tnShare !== result - vpShare
  ) {
    await deleteBlowingCloseRow(env, month);
    throw new Error(
      `blowing close ${month} disagrees with the ledger read; close rolled back`,
    );
  }
}

export async function closeBlowingMonth(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();

  try {
    const raw = await readBody(request);
    const month = isMonth(raw.month) ? raw.month.trim() : "";
    const stored = await closeBlowingMonthRecord(
      env,
      month,
      session.employeeId,
      now,
    );
    return json({ close: toView(stored) }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}

export async function readBlowingClose(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();

  try {
    const month = new URL(request.url).searchParams.get("month")?.trim() ?? "";
    if (!isMonth(month)) {
      throw new MoneyError("invalid_month", `${month} is not a YYYY-MM month`);
    }
    const stored = await readCloseRow(env, month);
    if (!stored)
      throw new MoneyError(
        "month_not_closed",
        `blowing month ${month} has no close row`,
      );
    return json({ close: toView(stored) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return fail(error);
    if (isInputError(error)) return fail(error);
    throw error;
  }
}
