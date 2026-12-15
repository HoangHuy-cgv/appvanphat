import { chunked, type Env } from "../../platform/public.ts";
import type { LineProduction } from "../model/order.ts";

export type { LineProduction } from "../model/order.ts";

type LedgerDbRow = {
  lineId: string;
  producedMicros: number;
  openWorkOrders: number;
};

export async function readLineProduction(
  env: Env,
  lineIds: readonly string[],
): Promise<Map<string, LineProduction>> {
  const rows = new Map<string, LineProduction>();
  const unique = [...new Set(lineIds.filter((id) => id !== ""))];
  if (unique.length === 0) return rows;
  for (const chunk of chunked(unique)) {
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      "select sales_order_line_id as lineId, produced_micros as producedMicros, open_work_orders as openWorkOrders " +
        `from sales_line_ledger where sales_order_line_id in (${marks})`,
    )
      .bind(...chunk)
      .all<LedgerDbRow>();
    for (const row of result.results ?? []) {
      rows.set(row.lineId, {
        producedMicros: Number(row.producedMicros),
        openWorkOrders: Number(row.openWorkOrders),
      });
    }
  }
  return rows;
}

export function recordLineProductionStatement(
  env: Env,
  input: { lineId: string; counts: LineProduction; at: number },
): D1PreparedStatement {
  return env.DB.prepare(
    "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) " +
      "values (?, ?, ?, ?) on conflict(sales_order_line_id) do update set " +
      "produced_micros = excluded.produced_micros, open_work_orders = excluded.open_work_orders, " +
      "updated_at = excluded.updated_at",
  ).bind(
    input.lineId,
    Math.max(0, Math.round(input.counts.producedMicros)),
    Math.max(0, Math.round(input.counts.openWorkOrders)),
    input.at,
  );
}

/**
 * Applies one incremental line-ledger change atomically, so concurrent
 * creations, reports, corrections, and closes never lose each other's counts.
 * The optional guard skips the whole write while its condition already fails.
 */
export function recordLineProductionDeltaStatement(
  env: Env,
  input: {
    lineId: string;
    producedDelta: number;
    openDelta: number;
    at: number;
    guardSql?: string;
    guardParams?: readonly unknown[];
  },
): D1PreparedStatement {
  const producedDelta = Math.round(input.producedDelta);
  const openDelta = Math.round(input.openDelta);
  const updateSets =
    "produced_micros = max(0, sales_line_ledger.produced_micros + ?), " +
    "open_work_orders = max(0, sales_line_ledger.open_work_orders + ?), " +
    "updated_at = excluded.updated_at";
  if (input.guardSql === undefined) {
    return env.DB.prepare(
      "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) " +
        "values (?, max(0, ?), max(0, ?), ?) on conflict(sales_order_line_id) do update set " +
        updateSets,
    ).bind(
      input.lineId,
      producedDelta,
      openDelta,
      input.at,
      producedDelta,
      openDelta,
    );
  }
  return env.DB.prepare(
    "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) " +
      "select ?, max(0, ?), max(0, ?), ? where " +
      input.guardSql +
      " on conflict(sales_order_line_id) do update set " +
      updateSets,
  ).bind(
    input.lineId,
    producedDelta,
    openDelta,
    input.at,
    ...(input.guardParams ?? []),
    producedDelta,
    openDelta,
  );
}
