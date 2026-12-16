import type { Env } from "../../platform/public.ts";
import {
  recordLineProductionDeltaStatement,
  type LineProduction,
} from "../../sales/public.ts";
import { lineCounts, type LineCountChange } from "../model/production.ts";
import { producedMicrosOf } from "./board.ts";
import {
  listLineWorkOrders,
  listStageRows,
  type StageRow,
  type WorkOrderRow,
} from "./store.ts";

export async function lineCountsOf(
  env: Env,
  lineId: string,
): Promise<LineProduction> {
  const orders = await listLineWorkOrders(env, lineId);
  const stages = await listStageRows(
    env,
    orders.map((order) => order.id),
  );
  const byOrder = new Map<string, StageRow[]>();
  for (const stage of stages) {
    const list = byOrder.get(stage.workOrderId) ?? [];
    list.push(stage);
    byOrder.set(stage.workOrderId, list);
  }
  return lineCounts(
    orders.map((order) => ({
      state: order.state,
      producedMicros: producedMicrosOf(order, byOrder.get(order.id) ?? []),
    })),
  );
}

/**
 * Builds the incremental line-ledger write for one creation, report,
 * correction, or close. Deltas commute, so concurrent operations on one
 * line never lose each other's counts.
 */
export function lineLedgerStatements(
  env: Env,
  order: Pick<WorkOrderRow, "salesOrderLineId">,
  change: LineCountChange,
  at: number,
  guard?: { sql: string; params: readonly unknown[] },
): D1PreparedStatement[] {
  const lineId = order.salesOrderLineId;
  if (lineId === null) return [];
  const guardArgs =
    guard === undefined
      ? {}
      : { guardSql: guard.sql, guardParams: guard.params };
  if (change.kind === "open") {
    return [
      recordLineProductionDeltaStatement(env, {
        lineId,
        producedDelta: 0,
        openDelta: 1,
        at,
        ...guardArgs,
      }),
    ];
  }
  if (change.kind === "close") {
    return [
      recordLineProductionDeltaStatement(env, {
        lineId,
        producedDelta: 0,
        openDelta: -1,
        at,
        ...guardArgs,
      }),
    ];
  }
  return [
    recordLineProductionDeltaStatement(env, {
      lineId,
      producedDelta: change.deltaMicros,
      openDelta: 0,
      at,
      ...guardArgs,
    }),
  ];
}
