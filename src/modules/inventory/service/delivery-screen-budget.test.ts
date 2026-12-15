import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import { readDeliveryBoard } from "../../sales/public.ts";
import { routes } from "../routes.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("../../access/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../access/public.ts")>(
    "../../access/public.ts",
  );
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

async function callRoute(
  targetEnv: Env,
  method: string,
  path: string,
): Promise<Response> {
  const found = routes.find(
    (candidate) => candidate.method === method && candidate.path === path,
  );
  if (!found) throw new Error(`missing route ${method} ${path}`);
  return found.handler({
    env: targetEnv,
    req: { raw: new Request(`http://local${path}`) },
  } as never);
}

function seed(db: DatabaseSync): void {
  db.exec("pragma foreign_keys = on");
  db.exec(
    `insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, salesperson_id, is_supplier, supplier_kind, brands_json, status, created_at, updated_at) values ` +
      `('customer-1', 'DT-00001', 'An', 'an', 'CÔNG TY AN', 1, 'postpaid', null, 0, null, '[]', 'active', 1, 1)`,
  );
  db.exec(
    `insert into material (id, code, name, name_key, full_name, material_group, material_unit, kind, status, created_at, updated_at) values ` +
      `('material-film', 'NVL-00001', 'PET', 'pet', 'MÀNG PET', 'film', 'meter', null, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('product-roll', 'SP-00001', 'Cuộn', 'cuon', 'CUỘN FULL', 'laminated_roll', 'rotogravure', null, null, null, '[]', 'none', null, 700, 350, null, null, 60, null, null, null, null, 40000, null, 'customer-1', 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ('bom-1', 'product-roll', 'material-film', 1000000, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, order_type, design_file_key, state, created_at, updated_at) values ` +
      `('order-1', 'DH-00001', 'customer-1', 'postpaid', 8, 'new_print', 'design/order.png', 'sale', 1, 1)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, design_file_key, spec_json, created_at, updated_at) values ` +
      `('line-1', 'order-1', 'product-roll', 'Cuộn', 'laminated_roll', 'rotogravure', null, 1000000000, 40000, 'design/line.png', '{}', 1, 1)`,
  );
  db.exec(
    `insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-1', 1000000000, 0, 1)`,
  );
  db.exec(
    `insert into delivery (id, code, sales_order_id, state, is_return, created_by, created_at, updated_at) values ('delivery-1', 'PX-00001', 'order-1', 'delivery_draft', 0, 'employee-director', 40, 40)`,
  );
  db.exec(
    `insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) values ('dl-1', 'delivery-1', 'line-1', 'product-roll', 500000000, 40000, 40)`,
  );
}

let db: DatabaseSync;
let env: Env;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-delivery-screen-budget-"));
  seed(db);
  holders.session = {
    actor: { userId: "user-director", phone: null, name: "director" },
    role: "director",
    employeeId: "employee-director",
  };
});

describe("delivery screen D1 query budget", () => {
  it("keeps the delivery board read within eleven D1 round-trips and twenty-five statements", async () => {
    const tracked = trackQueries(env);
    const response = await callRoute(
      tracked.env,
      "GET",
      "/api/inventory/deliveries",
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      candidates: unknown[];
      notes: { code: string }[];
    };
    expect(tracked.log.roundTrips).toBeLessThanOrEqual(11);
    expect(tracked.log.executedQueries.length).toBeLessThanOrEqual(25);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
    expect(body.notes.map((note) => note.code)).toEqual(["PX-00001"]);
    expect(body).toEqual(await readDeliveryBoard(env));
  });
});
