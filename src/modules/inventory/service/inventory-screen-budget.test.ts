import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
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
      `('customer-1', 'DT-00001', 'An', 'an', 'CÔNG TY AN', 1, 'postpaid', null, 0, null, '[]', 'active', 1, 1), ` +
      `('supplier-1', 'DT-00002', 'NCC', 'ncc', 'NCC FULL', 0, 'postpaid', null, 1, 'printed_film', '[]', 'active', 1, 1)`,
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
    `insert into purchase_order (id, code, origin, sales_order_id, supplier_id, unit, vat_rate, invoiced, invoice_number, note, closed_at, cancelled_at, created_by, created_at, updated_at) values ` +
      `('po-1', 'PO-00001', 'stock', null, 'supplier-1', 'van_phat', 8, 0, null, null, null, null, 'employee-director', 10, 10)`,
  );
  db.exec(
    `insert into purchase_order_line (id, purchase_order_id, position, kind, material_id, product_id, sales_order_line_id, name, full_name, unit, quantity_micros, unit_price, created_at, updated_at) values ` +
      `('pol-1', 'po-1', 1, 'plain_film', 'material-film', null, null, 'PET', 'MÀNG PET', 'meter', 1000000, 5000, 10, 10)`,
  );
  db.exec(
    `insert into receipt (id, code, purchase_order_id, state, is_return, return_against, return_reason, proof_photo_key, note, created_by, posted_by, posted_at, created_at, updated_at) values ` +
      `('receipt-1', 'RP-00001', 'po-1', 'receipt_done', 0, null, null, null, null, 'employee-director', 'employee-director', 20, 20, 20)`,
  );
  db.exec(
    `insert into receipt_line (id, receipt_id, purchase_order_line_id, quantity_micros, created_at) values ('rl-1', 'receipt-1', 'pol-1', 500000, 20)`,
  );
  db.exec(
    `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ` +
      `('stock-1', 'adjustment', null, 'product-roll', 'van_phat', 'piece', 1000000, 'adjustment', 'adjust-1', null, 'employee-director', 20)`,
  );
}

let db: DatabaseSync;
let env: Env;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-inventory-screen-budget-"));
  seed(db);
  holders.session = {
    actor: { userId: "user-director", phone: null, name: "director" },
    role: "director",
    employeeId: "employee-director",
  };
});

describe("inventory screen D1 query budget", () => {
  it("keeps the screen read within nine D1 round-trips and twelve statements", async () => {
    const tracked = trackQueries(env);
    const response = await callRoute(
      tracked.env,
      "GET",
      "/api/inventory/screen",
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      balance: { rows: { id: string; name: string }[] };
      scrapSales: unknown[];
    };
    expect(tracked.log.roundTrips).toBeLessThanOrEqual(9);
    expect(tracked.log.executedQueries.length).toBeLessThanOrEqual(12);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
    expect(body.balance.rows).toHaveLength(1);
    expect(body.balance.rows[0]).toMatchObject({
      id: "product-roll",
      name: "Cuộn",
    });
    expect(body.scrapSales).toEqual([]);
  });
});
