import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import { listEmployeeNames } from "../../access/public.ts";
import type { Role } from "../../access/public.ts";
import { listSupplierAllocations } from "../../cash/public.ts";
import {
  listMaterials,
  listPartners,
  readBomLines,
  readProducts,
} from "../../catalog/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import {
  listOrderViews,
  readOrderCodes,
  readOrderCustomerIds,
  readOrderLineDesignKeys,
  readOrderPurchaseHeaders,
} from "../../sales/public.ts";
import {
  listPrintJobRecords,
  listPurchaseOrderRecords,
  readAvailableFilmStock,
} from "../../supply/public.ts";
import { loadPurchaseScreenReads, purchaseScreen } from "./board.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("../../access/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../access/public.ts")>(
    "../../access/public.ts",
  );
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

function signIn(): void {
  holders.session = {
    actor: { userId: "user-director", phone: null, name: "director" },
    role: "director",
    employeeId: "employee-director",
  };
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
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, order_type, design_file_key, state, created_at, updated_at) values ` +
      `('order-1', 'DH-00001', 'customer-1', 'postpaid', 8, 'new_print', 'design/order.png', 'sale', 1, 1)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, design_file_key, spec_json, created_at, updated_at) values ` +
      `('line-1', 'order-1', 'product-roll', 'Cuộn', 'laminated_roll', 'rotogravure', null, 1000000000, 40000, 'design/line.png', '{}', 1, 1)`,
  );
  db.exec(
    `insert into purchase_order (id, code, origin, sales_order_id, supplier_id, unit, vat_rate, invoiced, invoice_number, note, closed_at, cancelled_at, created_by, created_at, updated_at) values ` +
      `('po-1', 'PO-00001', 'order', 'order-1', 'supplier-1', 'van_phat', 8, 0, null, null, null, null, 'employee-director', 10, 10)`,
  );
  db.exec(
    `insert into purchase_order_line (id, purchase_order_id, position, kind, material_id, product_id, sales_order_line_id, name, full_name, unit, quantity_micros, unit_price, created_at, updated_at) values ` +
      `('pol-1', 'po-1', 1, 'pouch', null, 'product-roll', 'line-1', 'Cuộn', 'CUỘN FULL', 'piece', 1000000, 5000, 10, 10)`,
  );
  db.exec(
    `insert into receipt (id, code, purchase_order_id, state, is_return, return_against, return_reason, proof_photo_key, note, created_by, posted_by, posted_at, created_at, updated_at) values ` +
      `('receipt-1', 'RP-00001', 'po-1', 'receipt_done', 0, null, null, null, null, 'employee-director', 'employee-director', 20, 20, 20)`,
  );
  db.exec(
    `insert into receipt_line (id, receipt_id, purchase_order_line_id, quantity_micros, created_at) values ('rl-1', 'receipt-1', 'pol-1', 500000, 20)`,
  );
  db.exec(
    `insert into print_job (id, code, supplier_id, state, invoiced, invoice_number, note, sent_at, created_by, created_at, updated_at) values ` +
      `('pj-1', 'IN-00001', 'supplier-1', 'sent', 0, null, null, 10, 'employee-director', 10, 10)`,
  );
  db.exec(
    `insert into print_job_line (id, print_job_id, position, sales_order_id, sales_order_line_id, product_id, name, unit, sent_micros, returned_micros, damaged_micros, unit_price, created_at, updated_at) values ` +
      `('pjl-1', 'pj-1', 1, 'order-1', 'line-1', 'product-roll', 'Cuộn', 'piece', 250000, 0, 0, 1000, 10, 10)`,
  );
  db.exec(
    `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values ` +
      `('cv-1', 'PC-00001', 'pay', 'supplier_payment', 'supplier-1', 'cash', 'van_phat', 500000, 'posted', 'employee-director', 'employee-director', 30, 30, 30)`,
  );
  db.exec(
    `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
      `('cvl-1', 'cv-1', 'purchase_order', 'po-1', 500000, 30, 30)`,
  );
}

let db: DatabaseSync;
let env: Env;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-purchase-screen-budget-"));
  seed(db);
  signIn();
});

describe("purchase screen D1 query budget", () => {
  it("keeps a prior-month open purchase and scopes closed purchases", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T03:00:00Z"));
    try {
      const prior = Date.parse("2026-11-12T03:00:00Z") / 1000;
      db.prepare(
        "insert into purchase_order (id, code, origin, supplier_id, unit, vat_rate, closed_at, created_by, created_at, updated_at) values (?, ?, 'stock', 'supplier-1', 'van_phat', 8, ?, 'employee-director', ?, ?)",
      ).run("po-closed", "PO-00002", prior, prior, prior);
      const read = async (query: string) => {
        const response = await purchaseScreen(
          env,
          new Request("http://local/api/purchase/screen" + query),
        );
        return (await response.json()) as {
          orderQueue: { order?: { code: string } }[];
          stockOrders: { code: string }[];
        };
      };
      const month = await read("");
      const previous = await read("?period=last_month");
      expect(month.orderQueue.map((row) => row.order?.code)).toContain(
        "PO-00001",
      );
      expect(month.stockOrders).toEqual([]);
      expect(previous.stockOrders.map((row) => row.code)).toEqual(["PO-00002"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads the whole screen in two D1 batches and matches every legacy read helper", async () => {
    const tracked = trackQueries(env);
    const response = await purchaseScreen(
      tracked.env,
      new Request("http://local/api/purchase/screen"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      orderQueue: { kind: string; order?: { code: string; paid: number } }[];
      silkOrders: { kind: string; printJob?: { code: string } }[];
      suppliers: { id: string }[];
      materials: { id: string }[];
    };
    expect(tracked.log.roundTrips).toBeLessThanOrEqual(2);
    expect(tracked.log.batches).toHaveLength(2);
    expect(tracked.log.batches.map((batch) => batch.sqls.length)).toEqual([
      13, 15,
    ]);
    expect(tracked.log.executedQueries.length).toBeLessThanOrEqual(28);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
    expect(body.orderQueue).toHaveLength(1);
    expect(body.orderQueue[0]).toMatchObject({
      kind: "purchase_order",
      order: { code: "PO-00001", paid: 500000 },
    });
    expect(body.silkOrders).toContainEqual(
      expect.objectContaining({
        kind: "print_job",
        printJob: expect.objectContaining({ code: "IN-00001" }),
      }),
    );
    expect(body.suppliers.map((supplier) => supplier.id)).toEqual([
      "supplier-1",
    ]);
    expect(body.materials.map((material) => material.id)).toEqual([
      "material-film",
    ]);

    const reads = await loadPurchaseScreenReads(env);
    expect(reads.orders).toEqual(await listOrderViews(env));
    expect(reads.purchaseOrders).toEqual(await listPurchaseOrderRecords(env));
    expect(reads.printJobs).toEqual(await listPrintJobRecords(env));
    expect(reads.materials).toEqual(await listMaterials(env));
    expect(reads.partners).toEqual(await listPartners(env));
    expect(reads.bom).toEqual(await readBomLines(env, ["product-roll"]));
    expect(reads.products).toEqual(await readProducts(env, ["product-roll"]));
    expect(reads.allocations).toEqual(await listSupplierAllocations(env));
    expect(reads.orderCodes).toEqual(await readOrderCodes(env, ["order-1"]));
    expect(reads.orderCustomerIds).toEqual(
      await readOrderCustomerIds(env, ["order-1"]),
    );
    expect(reads.orderHeaders).toEqual(
      await readOrderPurchaseHeaders(env, ["order-1"]),
    );
    expect(reads.employeeNames).toEqual(await listEmployeeNames(env));
    expect(reads.availableFilmStock).toEqual(await readAvailableFilmStock(env));
    expect(reads.lineDesignKeys).toEqual(
      await readOrderLineDesignKeys(env, ["line-1"]),
    );
    expect(reads.sentBySalesLine.get("line-1")).toBe(250000);
  });
});
