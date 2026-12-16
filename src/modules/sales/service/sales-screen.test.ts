import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return { ...actual, sessionFor: async () => holders.session };
});

import { routes } from "../routes.ts";
import { readDeliveredMicros } from "./delivered.ts";
import { readLineProduction } from "./line-ledger.ts";
import {
  listOrderViews,
  readOrderCodes,
  readOrderCustomerIds,
  readOrderLineDesignKeys,
  readOrderPurchaseHeaders,
} from "./orders.ts";
import { readChargesForOrders } from "./tool-charge-read.ts";

const SELLER = "employee-sales";
const OTHER_SELLER = "employee-sales-2";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

let db: DatabaseSync;
let env: Env;

function route(method: string, path: string) {
  const found = routes.find(
    (candidate) => candidate.method === method && candidate.path === path,
  );
  if (!found) throw new Error(`missing route ${method} ${path}`);
  return found;
}

async function callRoute(
  targetEnv: Env,
  method: string,
  path: string,
): Promise<Response> {
  return route(method, new URL(path, "http://local").pathname).handler({
    env: targetEnv,
    req: { raw: new Request(`http://local${path}`) },
  } as never);
}

function seed(): void {
  db.exec("pragma foreign_keys = on");
  db.exec(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ` +
      `('u-sales', 'Sales A', 'sales-a@x.invalid', 0, 0, 0), ` +
      `('u-sales-2', 'Sales B', 'sales-b@x.invalid', 0, 0, 0)`,
  );
  db.exec(
    `insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values ` +
      `('${SELLER}', 'NV-00010', 'Sales A', '0901000010', 'sales', 0, 'u-sales', 'active', 0), ` +
      `('${OTHER_SELLER}', 'NV-00011', 'Sales B', '0901000011', 'sales', 0, 'u-sales-2', 'active', 0)`,
  );
  db.exec(
    `insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
      `('customer-own', 'DT-00001', 'An', 'an', 'CÔNG TY TNHH AN NHIÊN', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1), ` +
      `('customer-other', 'DT-00002', 'Binh', 'binh', 'CÔNG TY TNHH BÌNH MINH', 1, 'prepaid', '${OTHER_SELLER}', 0, 'active', 1, 1), ` +
      `('customer-inactive', 'DT-00003', 'Cu', 'cu', 'CÔNG TY CŨ', 1, 'prepaid', '${SELLER}', 0, 'inactive', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('product-1', 'SP-00001', 'Tui Nho', 'tui nho', 'TÚI NHỎ ĐẦY ĐỦ', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'red', 9400, null, 0, 'active', 1, 1), ` +
      `('product-2', 'SP-00002', 'Tui Lon', 'tui lon', 'TÚI LỚN ĐẦY ĐỦ', 'laminated_pouch', 'rotogravure', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, 5000, 'customer-own', 0, 'active', 1, 1), ` +
      `('product-inactive', 'SP-00003', 'Tui Cu', 'tui cu', 'TÚI CŨ ĐẦY ĐỦ', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'black', 9400, null, 0, 'inactive', 1, 1)`,
  );
  db.exec(
    "insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ('bom-1', 'product-1', 'material-1', 1000000, 1)",
  );
  db.exec(
    `insert into quotation (id, code, customer_id, product_group, print_type, state, created_by, created_at, updated_at) values ` +
      `('q-1', 'BG-00001', 'customer-own', 'tui_ngcs', 'silk_screen', 'pending_price', 'user-director', 1, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, quotation_id, customer_id, brand, payment_mode, vat_rate, state, invoiced, created_at, updated_at) values ` +
      `('order-1', 'DH-00001', 'q-1', 'customer-own', 'An Nhien', 'prepaid', 8, 'sale', 0, 100, 200), ` +
      `('order-2', 'DH-00002', null, 'customer-other', 'Binh Minh', 'postpaid', 8, 'draft', 0, 50, 60)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, delivery_date, design_file_key, spec_json, bom_version, created_at, updated_at) values ` +
      `('line-1', 'order-1', 'product-1', 'Tui Nho', 'tui_ngcs', 'silk_screen', null, 1000000000, 9400, null, null, '{}', null, 1, 1), ` +
      `('line-2', 'order-2', 'product-2', 'Tui Lon', 'laminated_pouch', 'rotogravure', null, 2000000000, 5000, null, null, '{}', null, 1, 1)`,
  );
  db.exec(
    `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values ` +
      `('pt-1', 'PT-00001', 'receive', 'customer_receipt', 'customer-own', 'cash', 'van_phat', 5000000, 'posted', 'director', 'director', 1, 1, 1), ` +
      `('pc-1', 'PC-00001', 'pay', 'customer_refund', 'customer-own', 'cash', 'van_phat', 1000000, 'posted', 'director', 'director', 1, 1, 1), ` +
      `('pt-draft', 'PT-00002', 'receive', 'customer_receipt', 'customer-own', 'cash', 'van_phat', 999000, 'draft', 'director', null, null, 1, 1)`,
  );
  db.exec(
    `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
      `('cvl-1', 'pt-1', 'sales_order', 'order-1', 5000000, 1, 1), ` +
      `('cvl-2', 'pc-1', 'sales_order', 'order-1', 1000000, 1, 1), ` +
      `('cvl-3', 'pt-draft', 'sales_order', 'order-1', 999000, 1, 1)`,
  );
  db.exec(
    `insert into delivery (id, code, sales_order_id, state, is_return, created_by, created_at, updated_at) values ` +
      `('px-1', 'PX-00001', 'order-1', 'delivery_done', 0, 'director', 10, 10)`,
  );
  db.exec(
    `insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-1', 0, 0, 1)`,
  );
}

beforeEach(() => {
  holders.session = null;
  ({ db, env } = freshDatabase("v3-sales-screen-"));
  seed();
});

describe("GET /api/sales/screen", () => {
  it("keeps old open sales orders while scoping cancelled history", async () => {
    signIn("director");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T03:00:00Z"));
    try {
      db.prepare(
        "update sales_order set state = 'cancel', created_at = ? where id = 'order-2'",
      ).run(Date.parse("2026-11-12T03:00:00Z") / 1000);
      const month = await callRoute(env, "GET", "/api/sales/screen");
      const previous = await callRoute(
        env,
        "GET",
        "/api/sales/screen?period=last_month",
      );
      const ids = async (response: Response) => {
        const body = (await response.json()) as { orders: { id: string }[] };
        return body.orders.map(({ id }) => id).sort();
      };
      expect(await ids(month)).toEqual(["order-1"]);
      expect(await ids(previous)).toEqual(["order-1", "order-2"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("matches legacy orders + options shapes, ordering, short names, and single-batch reads", async () => {
    signIn("director");
    const tracked = trackQueries(env);
    const screenResponse = await callRoute(
      tracked.env,
      "GET",
      "/api/sales/screen",
    );
    expect(screenResponse.status).toBe(200);
    const screenBody = (await screenResponse.json()) as {
      orders: {
        code: string;
        orderPaid: number;
        lines: { productName: string }[];
      }[];
      customers: { id: string; name: string }[];
      products: { id: string; name: string; hasBom: boolean }[];
    };
    expect(tracked.log.batches).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+partner\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+product\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );

    const ordersBody = (await (
      await callRoute(env, "GET", "/api/sales/orders")
    ).json()) as { orders: unknown[] };
    const optionsBody = (await (
      await callRoute(env, "GET", "/api/sales/options")
    ).json()) as { customers: unknown[]; products: unknown[] };
    expect(screenBody).toEqual({
      orders: ordersBody.orders,
      customers: optionsBody.customers,
      products: optionsBody.products,
    });

    expect(screenBody.orders.map((order) => order.code)).toEqual([
      "DH-00002",
      "DH-00001",
    ]);
    const ownOrder = screenBody.orders.find(
      (order) => order.code === "DH-00001",
    )!;
    expect(ownOrder.orderPaid).toBe(4_000_000);
    expect(ownOrder.lines[0]?.productName).toBe("Tui Nho");
    expect(screenBody.customers.map((customer) => customer.name)).toEqual([
      "An",
      "Binh",
    ]);
    expect(screenBody.products.map((product) => product.name)).toEqual([
      "Tui Nho",
      "Tui Lon",
    ]);
    expect(
      screenBody.products.find((product) => product.id === "product-1")?.hasBom,
    ).toBe(true);

    const trackedList = trackQueries(env);
    const views = await listOrderViews(trackedList.env);
    expect(views).toHaveLength(2);
    expect(trackedList.log.batches).toHaveLength(1);
  });

  it("scopes sales role orders and customers exactly like legacy endpoints", async () => {
    signIn("sales", SELLER);
    const screenResponse = await callRoute(env, "GET", "/api/sales/screen");
    expect(screenResponse.status).toBe(200);
    const screenBody = (await screenResponse.json()) as {
      orders: { code: string }[];
      customers: { id: string; name: string }[];
      products: { id: string }[];
    };
    const ordersBody = (await (
      await callRoute(env, "GET", "/api/sales/orders")
    ).json()) as { orders: { code: string }[] };
    const optionsBody = (await (
      await callRoute(env, "GET", "/api/sales/options")
    ).json()) as {
      customers: { id: string; name: string }[];
      products: { id: string }[];
    };
    expect(screenBody).toEqual({
      orders: ordersBody.orders,
      customers: optionsBody.customers,
      products: optionsBody.products,
    });
    expect(screenBody.orders.map((order) => order.code)).toEqual(["DH-00001"]);
    expect(screenBody.customers.map((customer) => customer.id)).toEqual([
      "customer-own",
    ]);
    expect(screenBody.products.map((product) => product.id)).toEqual([
      "product-1",
      "product-2",
    ]);
  });

  it("scopes sales role orders, lines, and child reads in SQL by salesperson", async () => {
    signIn("sales", SELLER);
    const tracked = trackQueries(env);
    const screenResponse = await callRoute(
      tracked.env,
      "GET",
      "/api/sales/screen",
    );
    expect(screenResponse.status).toBe(200);
    const screenBody = (await screenResponse.json()) as {
      orders: { code: string; lines: { id: string }[] }[];
    };
    expect(screenBody.orders.map((order) => order.code)).toEqual(["DH-00001"]);
    expect(
      screenBody.orders.map((order) => order.lines.map((line) => line.id)),
    ).toEqual([["line-1"]]);

    const orderQueries = tracked.log.executedQueries.filter((query) =>
      /^\s*select \* from sales_order\b/i.test(query.sql),
    );
    expect(orderQueries).toHaveLength(1);
    expect(orderQueries[0]?.sql).toMatch(/where customer_id in/i);
    expect(orderQueries[0]?.rowsRead).toBe(1);

    const lineQueries = tracked.log.executedQueries.filter((query) =>
      /^\s*select \* from sales_order_line\b/i.test(query.sql),
    );
    expect(lineQueries).toHaveLength(1);
    expect(lineQueries[0]?.sql).toMatch(/where order_id in/i);
    expect(lineQueries[0]?.rowsRead).toBe(1);

    const scopedTables = [
      /\bfrom sales_line_ledger\b/i,
      /\bfrom delivery_line\b/i,
      /\bfrom sales_tool_charge\b/i,
      /\bfrom purchase_order\b/i,
      /\bfrom print_job_line\b/i,
      /\bfrom work_order\b/i,
      /\bfrom delivery\b/i,
      /\bfrom quotation\b/i,
      /\bfrom cash_voucher_line\b/i,
    ];
    for (const pattern of scopedTables) {
      const matching = tracked.log.queries.filter((query) =>
        pattern.test(query.sql),
      );
      expect(matching.length).toBeGreaterThanOrEqual(1);
      for (const query of matching) {
        expect(query.sql).toMatch(/salesperson_id = \?/);
      }
    }
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
  });

  it("keeps every IN lookup safe above 100 IDs", async () => {
    const insertOrder = db.prepare(
      "insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, invoiced, created_at, updated_at) values (?, ?, 'customer-own', 'prepaid', 8, 'sale', 0, ?, ?)",
    );
    const insertLine = db.prepare(
      "insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values (?, ?, 'product-1', 'Tui Nho', 'tui_ngcs', 'silk_screen', null, 1000000, 9400, '{}', 1, 1)",
    );
    const orderIds = ["order-1", "order-2"];
    const lineIds = ["line-1", "line-2"];
    for (let index = 0; index < 105; index += 1) {
      const suffix = String(index).padStart(3, "0");
      const orderId = `bulk-order-${suffix}`;
      const lineId = `bulk-line-${suffix}`;
      orderIds.push(orderId);
      lineIds.push(lineId);
      insertOrder.run(orderId, `DH-9${suffix}`, index, index);
      insertLine.run(lineId, orderId);
    }
    signIn("director");
    const tracked = trackQueries(env);
    const views = await listOrderViews(tracked.env);
    expect(views).toHaveLength(107);
    await readOrderCodes(tracked.env, orderIds);
    await readOrderCustomerIds(tracked.env, orderIds);
    await readOrderPurchaseHeaders(tracked.env, orderIds);
    await readOrderLineDesignKeys(tracked.env, lineIds);
    await readLineProduction(tracked.env, lineIds);
    await readDeliveredMicros(tracked.env, lineIds);
    await readChargesForOrders(tracked.env, orderIds);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
  });
});
