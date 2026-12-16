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

import { issueMaterial } from "./orders.ts";
import { correctStageOutput } from "./stages.ts";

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

function seedMaterialStock(quantityMicros: number): void {
  db.prepare(
    "insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) " +
      "values ('material-1', 'NVL-00001', 'Vai', 'vai', 'film', 'kg', 'active', 1, 1)",
  ).run();
  db.prepare(
    "insert into stock_ledger_entry (id, move, material_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values " +
      "('stock-1', 'adjustment', 'material-1', 'van_phat', 'kg', ?, 'adjustment', 'seed', 'director', 1)",
  ).run(quantityMicros);
}

function seedFinishedStock(quantityMicros: number): void {
  db.prepare(
    "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values " +
      "('stock-finished-1', 'adjustment', null, 'product-1', 'van_phat', 'piece', ?, 'adjustment', 'seed', 'director', 1)",
  ).run(quantityMicros);
}

function seedOrder(state: string, outputMicros: number): string {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', 'sales', 'order-1', 'line-1', 'product-1', 'Tui', " +
      "'tui_ngcs', 'no_print', null, ?, ?, null, null, 'employee-director', 1, 1, null, 1)",
  ).run(100 * UNIT, state);
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values ('stage-wo-1-cut', 'wo-1', 'cut', 1, ?, null, null, null, null, 1, 1)",
  ).run(outputMicros);
  db.prepare(
    "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-1', ?, 1, 1)",
  ).run(Math.max(0, outputMicros));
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

function issueCount(): number {
  return (
    db.prepare("select count(*) as total from work_order_issue").get() as {
      total: number;
    }
  ).total;
}

beforeEach(() => {
  ({ db, envA: env, envB } = freshRacePair("v3-guard-race-"));
  db.exec("pragma foreign_keys = on");
  holders.session = sessionOf("director");
  holders.sales = { orders: [], byOrderId: new Map(), byLineId: new Map() };
});

describe("supplementary material issue guard", () => {
  it("posts on a running order and refuses once the order closes or cancels", async () => {
    seedMaterialStock(1000 * UNIT);
    seedOrder("in_progress", 0);
    const posted = await answered(
      await issueMaterial(
        env,
        request({ materialId: "material-1", quantity: "10" }),
        "wo-1",
      ),
    );
    expect(posted.status).toBe(201);
    expect(issueCount()).toBe(1);

    db.prepare(
      "update work_order set state = 'done', done_at = 3 where id = 'wo-1'",
    ).run();
    const afterDone = await answered(
      await issueMaterial(
        env,
        request({ materialId: "material-1", quantity: "10" }),
        "wo-1",
      ),
    );
    expect(afterDone).toMatchObject({
      status: 400,
      error: "invalid_work_order_state",
    });
    expect(issueCount()).toBe(1);

    db.prepare(
      "update work_order set state = 'cancel' where id = 'wo-1'",
    ).run();
    const afterCancel = await answered(
      await issueMaterial(
        env,
        request({ materialId: "material-1", quantity: "10" }),
        "wo-1",
      ),
    );
    expect(afterCancel).toMatchObject({
      status: 400,
      error: "invalid_work_order_state",
    });
    expect(issueCount()).toBe(1);
  });
});

describe("stage correction guard", () => {
  it("lets exactly one of two racing corrections land and reports the loser as a conflict", async () => {
    seedFinishedStock(1000 * UNIT);
    const id = seedOrder("in_progress", 100 * UNIT);
    const results = await Promise.all([
      correctStageOutput(env, request({ quantity: "80" }), id, "cut").then(
        answered,
        (error: { code?: string; status?: number }) => ({
          status: error?.status ?? 400,
          error: error?.code,
        }),
      ),
      correctStageOutput(envB, request({ quantity: "80" }), id, "cut").then(
        answered,
        (error: { code?: string; status?: number }) => ({
          status: error?.status ?? 400,
          error: error?.code,
        }),
      ),
    ]);
    const statuses = results.map((entry) => entry.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect(results.find((entry) => entry.status === 409)?.error).toBe(
      "concurrent_edit",
    );
    expect(stageOutput()).toBe(80 * UNIT);
    expect(ledgerProduced()).toBe(80 * UNIT);
  });

  it("refuses corrections on a cancelled work order", async () => {
    seedFinishedStock(1000 * UNIT);
    const id = seedOrder("cancel", 100 * UNIT);
    const refused = await answered(
      await correctStageOutput(env, request({ quantity: "80" }), id, "cut"),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "invalid_work_order_state",
    });
    expect(stageOutput()).toBe(100 * UNIT);
  });

  it("allows a downward correction below the already-delivered quantity", async () => {
    seedFinishedStock(1000 * UNIT);
    seedOrder("in_progress", 100 * UNIT);
    db.exec(
      "insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values " +
        "('order-1', 'DH-2611-001', 'customer-1', 'credit', 8, 'sale', 1, 1);" +
        "insert into delivery (id, code, sales_order_id, state, is_return, photo_key, posted_by, posted_at, created_by, created_at, updated_at) values " +
        "('px-1', 'PX-2611-001', 'order-1', 'delivery_draft', 0, null, null, null, 'director', 2, 2);" +
        `insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) values ` +
        `('pxl-1', 'px-1', 'line-1', 'product-1', ${90 * UNIT}, 5000, 2);` +
        "update delivery set state = 'delivery_done', posted_by = 'director', posted_at = 2, updated_at = 2 where id = 'px-1'",
    );
    const corrected = await answered(
      await correctStageOutput(env, request({ quantity: "80" }), "wo-1", "cut"),
    );
    expect(corrected.status).toBe(200);
    expect(stageOutput()).toBe(80 * UNIT);
    expect(ledgerProduced()).toBe(80 * UNIT);
  });
});
