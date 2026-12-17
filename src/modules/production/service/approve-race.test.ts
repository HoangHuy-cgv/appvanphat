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

import { approveWorkOrder } from "./orders.ts";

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
let db: DatabaseSync;
let envB: Env;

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

function seedDraftOrder(materialMicros: number): string {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', 'stock', null, null, 'product-1', 'Tui', " +
      "'tui_ngcs', 'no_print', null, ?, 'draft', null, null, 'employee-director', 1, null, null, 1)",
  ).run(3 * UNIT);
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 1)",
  ).run();
  db.prepare(
    "insert into work_order_material (id, work_order_id, material_id, product_id, unit, warehouse, quantity_micros, created_at) " +
      "values ('wom-1', 'wo-1', 'material-1', null, 'kg', 'van_phat', ?, 1)",
  ).run(materialMicros);
  return "wo-1";
}

function issueRows(): number {
  return (
    db.prepare("select count(*) as total from work_order_issue").get() as {
      total: number;
    }
  ).total;
}

function materialBalance(): number {
  return (
    db
      .prepare(
        "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where material_id = 'material-1'",
      )
      .get() as { total: number }
  ).total;
}

beforeEach(() => {
  ({ db, envA: env, envB } = freshRacePair("v3-approve-race-"));
  db.exec("pragma foreign_keys = on");
  holders.session = sessionOf("director");
  holders.sales = { orders: [], byOrderId: new Map(), byLineId: new Map() };
});

describe("approve double-apply guard", () => {
  it("keeps another order's hold intact and converts the owner's hold into one issue", async () => {
    seedMaterialStock(5 * UNIT);
    const id = seedDraftOrder(3 * UNIT);
    db.exec(`
      insert into sales_order (id, code, customer_id, payment_mode, state, created_at, updated_at)
        values ('sale', 'DH-R', 'customer', 'postpaid', 'sale', 1, 1);
      insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, spec_json, created_at, updated_at) values
        ('owner', 'sale', 'product-1', 'Túi', 'laminated_pouch', 'offset', 'in_house', 3000000, '{}', 1, 1),
        ('other', 'sale', 'product-1', 'Túi', 'laminated_pouch', 'offset', 'in_house', 2000000, '{}', 1, 1);
      insert into material_reservation (sales_order_line_id, material_id, quantity_micros) values
        ('owner', 'material-1', 3000000), ('other', 'material-1', 2000000);
    `);
    expect(await answered(await approveWorkOrder(env, request(), id))).toEqual({
      status: 400,
      error: "insufficient_raw_material",
    });
    expect(materialBalance()).toBe(5 * UNIT);
    db.exec(
      "update work_order set origin = 'sales', sales_order_id = 'sale', sales_order_line_id = 'owner' where id = 'wo-1'",
    );
    expect((await approveWorkOrder(env, request(), id)).status).toBe(200);
    expect(issueRows()).toBe(1);
    expect(materialBalance()).toBe(2 * UNIT);
    expect(
      db.prepare("select sales_order_line_id from material_reservation").all(),
    ).toEqual([{ sales_order_line_id: "other" }]);
  });

  it("issues the BOM exactly once when two approvals race", async () => {
    seedMaterialStock(3 * UNIT);
    const id = seedDraftOrder(2 * UNIT);
    const [first, second] = await Promise.all([
      approveWorkOrder(env, request(), id).then(answered),
      approveWorkOrder(envB, request(), id).then(answered),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 400]);
    expect(issueRows()).toBe(1);
    expect(materialBalance()).toBe(UNIT);
    expect(
      (
        db.prepare("select state from work_order where id = ?").get(id) as {
          state: string;
        }
      ).state,
    ).toBe("ready");
  });
});
