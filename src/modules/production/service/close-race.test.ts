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

import { closeWorkOrder, cancelWorkOrder } from "./orders.ts";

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

function seedClosableOrder(): string {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', 'stock', null, null, 'product-1', 'Tui', " +
      "'tui_ngcs', 'no_print', null, 3, 'ready', null, null, 'employee-director', 1, 1, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_material (id, work_order_id, material_id, product_id, unit, warehouse, quantity_micros, created_at) " +
      "values ('wom-1', 'wo-1', 'material-1', null, 'kg', 'van_phat', 3, 1)",
  ).run();
  db.prepare(
    "insert into work_order_issue (id, work_order_id, kind, material_id, product_id, unit, quantity_micros, note, created_by, created_at) " +
      "values ('iss-1', 'wo-1', 'issue', 'material-1', null, 'kg', 3, null, 'employee-director', 1)",
  ).run();
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values ('stage-wo-1-cut', 'wo-1', 'cut', 2, 2, 2, 'laminated_film', 0, 'employee-director', 1, 1)",
  ).run();
  return "wo-1";
}

function returnRows(): number {
  return (
    db
      .prepare(
        "select count(*) as total from work_order_issue where work_order_id = 'wo-1' and kind = 'issue_return'",
      )
      .get() as { total: number }
  ).total;
}

function returnLedger(): number {
  return (
    db
      .prepare(
        "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where reference_id = 'wo-1' and move = 'issue_return'",
      )
      .get() as { total: number }
  ).total;
}

function ledgerOpenWorkOrders(): number | null {
  const row = db
    .prepare(
      "select open_work_orders as open from sales_line_ledger where sales_order_line_id = 'line-1'",
    )
    .get() as { open: number } | undefined;
  return row === undefined ? null : Number(row.open);
}

function orderState(): string {
  return (
    db.prepare("select state from work_order where id = 'wo-1'").get() as {
      state: string;
    }
  ).state;
}

function seedSalesClosableOrder(): string {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', 'sales', 'order-1', 'line-1', 'product-1', 'Tui', " +
      "'tui_ngcs', 'no_print', null, 3, 'ready', null, null, 'employee-director', 1, 1, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_material (id, work_order_id, material_id, product_id, unit, warehouse, quantity_micros, created_at) " +
      "values ('wom-1', 'wo-1', 'material-1', null, 'kg', 'van_phat', 3, 1)",
  ).run();
  db.prepare(
    "insert into work_order_issue (id, work_order_id, kind, material_id, product_id, unit, quantity_micros, note, created_by, created_at) " +
      "values ('iss-1', 'wo-1', 'issue', 'material-1', null, 'kg', 3, null, 'employee-director', 1)",
  ).run();
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values ('stage-wo-1-cut', 'wo-1', 'cut', 2, 2, 2, 'laminated_film', 0, 'employee-director', 1, 1)",
  ).run();
  db.prepare(
    "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-1', 0, 2, 1)",
  ).run();
  return "wo-1";
}

function seedSalesCancellableOrder(): string {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', 'sales', 'order-1', 'line-1', 'product-1', 'Tui', " +
      "'tui_ngcs', 'no_print', null, 3, 'draft', null, null, 'employee-director', 1, null, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values ('stage-wo-1-cut', 'wo-1', 'cut', 2, 0, null, null, null, null, 1, 1)",
  ).run();
  db.prepare(
    "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-1', 0, 2, 1)",
  ).run();
  return "wo-1";
}

beforeEach(() => {
  ({ db, envA: env, envB } = freshRacePair("v3-close-race-"));
  db.exec("pragma foreign_keys = on");
  holders.session = sessionOf("director");
  holders.sales = { orders: [], byOrderId: new Map(), byLineId: new Map() };
});

describe("close double-apply guard", () => {
  it("returns the unused material exactly once when two closes race", async () => {
    const id = seedClosableOrder();
    const [first, second] = await Promise.all([
      closeWorkOrder(env, request(), id).then(answered),
      closeWorkOrder(envB, request(), id).then(answered),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 400]);
    expect(returnRows()).toBe(1);
    expect(returnLedger()).toBe(1);
    expect(
      (
        db.prepare("select state from work_order where id = ?").get(id) as {
          state: string;
        }
      ).state,
    ).toBe("done");
  });

  it("decrements a sales line open_work_orders exactly once when two closes race", async () => {
    const id = seedSalesClosableOrder();
    const [first, second] = await Promise.all([
      closeWorkOrder(env, request(), id).then(answered),
      closeWorkOrder(envB, request(), id).then(answered),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 400]);
    expect(returnRows()).toBe(1);
    expect(returnLedger()).toBe(1);
    expect(ledgerOpenWorkOrders()).toBe(1);
    expect(orderState()).toBe("done");
  });

  it("decrements a sales line open_work_orders exactly once when two cancels race", async () => {
    const id = seedSalesCancellableOrder();
    const [first, second] = await Promise.all([
      cancelWorkOrder(env, request(), id).then(answered),
      cancelWorkOrder(envB, request(), id).then(answered),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 400]);
    expect(ledgerOpenWorkOrders()).toBe(1);
    expect(orderState()).toBe("cancel");
  });
});
