import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshRacePair } from "../../../testing/race.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
  sales: null as unknown,
}));

vi.mock("../../access/public.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../access/public.ts")>();
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

vi.mock("./board.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./board.ts")>();
  return {
    ...actual,
    readSalesIndex: async () => holders.sales,
  };
});

import { addStageOutput } from "./stages.ts";

function sessionOf(role: Role): {
  actor: Actor;
  role: Role;
  employeeId: string;
} {
  return {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

let env: Env;
let envB: Env;
let db: DatabaseSync;

function request(body: unknown = {}): Request {
  return new Request("http://local/api/production", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function answered(response: Response): Promise<{
  status: number;
  error?: string | undefined;
}> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, error: body.error as string | undefined };
}

const UNIT = 1_000_000;

function seedRunningOrder(): string {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', 'sales', 'order-1', 'line-1', 'product-1', 'Tui', " +
      "'tui_ngcs', 'no_print', null, ?, 'ready', null, null, 'employee-director', 1, 1, null, 1)",
  ).run(10 * UNIT);
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values ('stage-wo-1-cut', 'wo-1', 'cut', 2, 0, null, null, null, null, 1, 1)",
  ).run();
  return "wo-1";
}

function stageOutput(): number {
  return (
    db
      .prepare(
        "select output_micros as output from work_order_stage where id = 'stage-wo-1-cut'",
      )
      .get() as { output: number }
  ).output;
}

function ledgerProduced(): number | null {
  const row = db
    .prepare(
      "select produced_micros as produced from sales_line_ledger where sales_order_line_id = 'line-1'",
    )
    .get() as { produced: number } | undefined;
  return row === undefined ? null : Number(row.produced);
}

function finishedStock(): number {
  return (
    db
      .prepare(
        "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where product_id = 'product-1'",
      )
      .get() as { total: number }
  ).total;
}

beforeEach(() => {
  ({ db, envA: env, envB } = freshRacePair("v3-report-race-"));
  db.exec("pragma foreign_keys = on");
  holders.session = sessionOf("director");
  holders.sales = { orders: [], byOrderId: new Map(), byLineId: new Map() };
});

describe("concurrent day-end reports", () => {
  it("keeps every reported bag exactly once across stage, ledger, and stock", async () => {
    const id = seedRunningOrder();
    const envs = [env, envB, env, envB, env, envB];
    const results = await Promise.all(
      envs.map((each) =>
        addStageOutput(each, request({ quantity: "100" }), id, "cut").then(
          answered,
        ),
      ),
    );
    expect(results.map((entry) => entry.status)).toEqual([
      200, 200, 200, 200, 200, 200,
    ]);
    expect(stageOutput()).toBe(600 * UNIT);
    expect(ledgerProduced()).toBe(600 * UNIT);
    expect(finishedStock()).toBe(600 * UNIT);
  });
});
