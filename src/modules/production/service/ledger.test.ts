import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { applyMigrations, envFor } from "../../../testing/db.ts";
import { readLineProduction } from "../../sales/public.ts";
import { applyLineChange } from "../model/production.ts";
import { lineCountsOf, lineLedgerStatements } from "./ledger.ts";

function orderRow(db: DatabaseSync, state: string): void {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values " +
      "('wo-1', 'SX-2611-001', 'sales', 'order-1', 'line-1', 'product-1', 'Tui', 'laminated_pouch', 'rotogravure', " +
      "'in_house', 1000000000, ?, null, null, 'employee-1', 10, 10, null, 10)",
  ).run(state);
}

function cutStage(db: DatabaseSync, good: number): void {
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, created_at, updated_at) " +
      "values ('stage-cut', 'wo-1', 'cut', 2, ?, 10, 10)",
  ).run(good);
}

describe("production reporting the line ledger to sales", () => {
  it("opens, reports output, and closes in the same batch, and sales bills the produced quantity", async () => {
    const db = new DatabaseSync(":memory:");
    applyMigrations(db);
    const env = envFor(db);
    const at = 20;

    const opened = await lineLedgerStatements(
      env,
      { salesOrderLineId: "line-1" },
      { kind: "open" },
      at,
    );
    orderRow(db, "ready");
    await env.DB.batch(opened);
    expect((await readLineProduction(env, ["line-1"])).get("line-1")).toEqual({
      producedMicros: 0,
      openWorkOrders: 1,
    });

    const before = await lineCountsOf(env, "line-1");
    expect(before).toEqual({ producedMicros: 0, openWorkOrders: 1 });
    const reported = applyLineChange(before, {
      kind: "output",
      deltaMicros: 900_000_000,
    });
    const reportedStatement = await lineLedgerStatements(
      env,
      { salesOrderLineId: "line-1" },
      { kind: "output", deltaMicros: 900_000_000 },
      at,
    );
    cutStage(db, 900_000_000);
    await env.DB.batch(reportedStatement);
    expect((await readLineProduction(env, ["line-1"])).get("line-1")).toEqual(
      reported,
    );
    expect((await lineCountsOf(env, "line-1")).producedMicros).toBe(
      900_000_000,
    );

    await env.DB.batch(
      await lineLedgerStatements(
        env,
        { salesOrderLineId: "line-1" },
        { kind: "close" },
        at,
      ),
    );
    db.prepare(
      "update work_order set state = 'done', done_at = 20 where id = 'wo-1'",
    ).run();
    expect((await readLineProduction(env, ["line-1"])).get("line-1")).toEqual({
      producedMicros: 900_000_000,
      openWorkOrders: 0,
    });
    expect(await lineCountsOf(env, "line-1")).toEqual({
      producedMicros: 900_000_000,
      openWorkOrders: 0,
    });
  });

  it("writes nothing for a stock work order", async () => {
    const db = new DatabaseSync(":memory:");
    applyMigrations(db);
    const env = envFor(db);
    expect(
      await lineLedgerStatements(
        env,
        { salesOrderLineId: null },
        { kind: "open" },
        20,
      ),
    ).toEqual([]);
    expect((await readLineProduction(env, ["line-1"])).size).toBe(0);
  });
});
