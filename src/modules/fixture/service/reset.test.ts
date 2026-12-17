import type { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { seedEmployees } from "../../access/public.ts";
import type { Env } from "../../platform/public.ts";
import { listSupplierDocuments } from "../../supply/public.ts";
import { freshDatabase } from "../../../testing/db.ts";
import {
  PRESERVED_TABLES,
  RESET_OWNED_TABLES,
  resetFixtureData,
} from "./reset.ts";

let db: DatabaseSync;
let env: Env;

const FIRST_RESET_RESULT = {
  stockLedgerEntriesCleared: 1,
  cashDocumentsCleared: {
    voucherLines: 2,
    vouchers: 3,
    transfers: 1,
    filmSales: 1,
    monthCloses: 1,
  },
  inventoryDocumentsCleared: { adjustments: 1, outputs: 1, minStocks: 1 },
  productsCleared: 1,
  printToolsCleared: 1,
  printToolsSeeded: 3,
  supplierDocumentsCleared: { purchaseOrders: 1, printJobs: 1 },
};

const SECOND_RESET_RESULT = {
  stockLedgerEntriesCleared: 0,
  cashDocumentsCleared: {
    voucherLines: 0,
    vouchers: 0,
    transfers: 0,
    filmSales: 0,
    monthCloses: 0,
  },
  inventoryDocumentsCleared: { adjustments: 0, outputs: 0, minStocks: 0 },
  productsCleared: 0,
  printToolsCleared: 3,
  printToolsSeeded: 3,
  supplierDocumentsCleared: { purchaseOrders: 0, printJobs: 0 },
};

const DELETE_GUARD_NAMES = [
  "blowing_output_no_delete",
  "delivery_immutable_delete",
  "delivery_line_immutable_delete",
  "stock_ledger_entry_no_delete",
];

function count(table: string): number {
  return (
    db.prepare(`select count(*) as n from ${table}`).get() as { n: number }
  ).n;
}

function snapshotTables(tables: readonly string[]): Record<string, unknown[]> {
  return Object.fromEntries(
    tables.map((table) => [
      table,
      db.prepare(`select * from ${table} order by rowid`).all() as unknown[],
    ]),
  );
}

function deleteGuardNames(): string[] {
  const rows = db
    .prepare(
      "select name from sqlite_master where type = 'trigger' and name in " +
        "('stock_ledger_entry_no_delete', 'blowing_output_no_delete', 'delivery_immutable_delete', 'delivery_line_immutable_delete') " +
        "order by name",
    )
    .all() as { name: string }[];
  return rows.map((row) => row.name);
}

function expectOwnedTablesCleared(): void {
  for (const table of RESET_OWNED_TABLES) {
    expect(count(table), table).toBe(table === "print_tool" ? 3 : 0);
  }
  expect(db.prepare("select code from print_tool order by code").all()).toEqual(
    [{ code: "G4010806" }, { code: "G5021903" }, { code: "Z437761" }],
  );
  expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
}

function seedMasters(): void {
  db.exec(
    `insert into partner (id, code, name, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
      `('partner-35', 'DT-00035', 'An Phat', 1, 'prepaid', 0, 'active', 1, 1), ` +
      `('partner-36', 'DT-00036', 'Binh Minh', 1, 'postpaid', 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
      `('material-1', 'MAT-1', 'Mang PET', 'mang pet', 'film', 'meter', 'active', 1, 1)`,
  );
}

function seedCatalogRows(): void {
  db.exec(
    `insert into product (id, code, name, product_group, print_type, features, created_at, updated_at) values ` +
      `('product-1', 'PRODUCT-1', 'Mang in', 'laminated_roll', 'no_print', '[]', 1, 1)`,
  );
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ` +
      `('component-1', 'product-1', 'material-1', 1000000, 1)`,
  );
  db.exec(
    `insert into print_tool (id, code, partner_id, product, location, created_at, updated_at) values ` +
      `('tool-1', 'G9000001', 'partner-35', 'Tui mi goi', 'trang_tin', 1, 1)`,
  );
}

function seedQuotationRows(): void {
  db.exec(
    `insert into quotation (id, code, customer_id, product_group, print_type, created_by, created_at, updated_at) values ` +
      `('quote-1', 'BG-2611-001', 'customer-1', 'laminated_roll', 'no_print', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into quotation_line (id, quotation_id, product_name, quantity_micros, spec_json, created_at, updated_at) values ` +
      `('quote-line-1', 'quote-1', 'Mang in', 1000000, '{}', 1, 1)`,
  );
}

function seedSalesOrder(): void {
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, state, created_at, updated_at) values ` +
      `('order-1', 'SO-2611-001', 'customer-1', 'prepaid', 'sale', 1, 1)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
      `('order-line-1', 'order-1', 'product-1', 'Mang in', 'laminated_roll', 'no_print', 1000000, 50000, '{}', 1, 1)`,
  );
  db.exec(
    `insert into sales_tool_charge (id, code, sales_order_id, print_tool_id, amount, vat_rate, vat_amount, total, state, charge_month, note, created_by, created_at, updated_at) values ` +
      `('tool-charge-1', 'TC-2611-001', 'order-1', 'print-tool-1', 1000000, 8, 80000, 1080000, 'draft', '2026-11', null, 'employee-accountant', 1, 1)`,
  );
}

function seedDeliveryGraph(): void {
  db.exec(
    `insert into delivery (id, code, sales_order_id, state, created_by, created_at, updated_at) values ` +
      `('delivery-1', 'GH-2611-001', 'order-1', 'delivery_draft', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) values ` +
      `('delivery-line-1', 'delivery-1', 'order-line-1', 'product-1', 1000000, 50000, 1)`,
  );
  db.exec(
    `update delivery set state = 'delivery_done', posted_by = 'employee-accountant', posted_at = 1 where id = 'delivery-1'`,
  );
  db.exec(
    `insert into delivery (id, code, sales_order_id, state, is_return, return_against, return_reason, photo_key, created_by, created_at, updated_at) values ` +
      `('delivery-return-1', 'GH-2611-002', 'order-1', 'delivery_draft', 1, 'delivery-1', 'wrong_spec', 'returns/delivery-1.png', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) values ` +
      `('delivery-return-line-1', 'delivery-return-1', 'order-line-1', 'product-1', 1000000, 50000, 1)`,
  );
  db.exec(
    `update delivery set state = 'delivery_done', posted_by = 'employee-accountant', posted_at = 1 where id = 'delivery-return-1'`,
  );
}

function seedProductionRows(): void {
  db.exec(
    `insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, quantity_micros, state, created_by, created_at, updated_at) values ` +
      `('work-1', 'WO-2611-001', 'sales', 'order-1', 'order-line-1', 'product-1', 'Mang in', 'laminated_roll', 'no_print', 1000000, 'ready', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into work_order_flag (work_order_id, updated_at) values ('work-1', 1)`,
  );
  db.exec(
    `insert into work_order_material (id, work_order_id, material_id, unit, quantity_micros, created_at) values ` +
      `('work-material-1', 'work-1', 'material-1', 'meter', 1000000, 1)`,
  );
  db.exec(
    `insert into work_order_issue (id, work_order_id, kind, material_id, unit, quantity_micros, created_by, created_at) values ` +
      `('work-issue-1', 'work-1', 'issue', 'material-1', 'meter', 1000000, 'employee-accountant', 1)`,
  );
  db.exec(
    `insert into work_order_step (id, work_order_id, step, sequence) values ` +
      `('work-step-1', 'work-1', 'laminate', 1)`,
  );
  db.exec(
    `insert into work_order_step_scrap (id, step_id, kind, quantity_micros) values ` +
      `('work-scrap-1', 'work-step-1', 'mono_film', 5)`,
  );
  db.exec(
    `insert into work_order_stage (id, work_order_id, stage, sequence, created_at, updated_at) values ` +
      `('work-stage-1', 'work-1', 'laminate', 1, 1, 1)`,
  );
}

function seedSupplierLedger(): void {
  db.exec(
    `insert into purchase_order (id, code, origin, supplier_id, unit, vat_rate, invoiced, created_by, created_at, updated_at) values ` +
      `('po-1', 'PO-2611-001', 'stock', 'supplier-1', 'van_phat', 8, 0, 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into purchase_order_line (id, purchase_order_id, position, kind, material_id, name, unit, quantity_micros, unit_price, created_at, updated_at) values ` +
      `('pol-1', 'po-1', 1, 'plain_film', 'material-1', 'Mang PET', 'meter', 1000, 50000, 1, 1)`,
  );
  db.exec(
    `insert into receipt (id, code, purchase_order_id, state, posted_at, created_by, created_at, updated_at) values ` +
      `('receipt-1', 'PN-2611-001', 'po-1', 'receipt_done', 1, 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into receipt_line (id, receipt_id, purchase_order_line_id, quantity_micros, created_at) values ` +
      `('receipt-line-1', 'receipt-1', 'pol-1', 1000, 1)`,
  );
  db.exec(
    `insert into print_job (id, code, supplier_id, state, created_by, created_at, updated_at) values ` +
      `('job-1', 'IN-2611-001', 'supplier-2', 'job_draft', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into print_job_line (id, print_job_id, position, sales_order_id, sales_order_line_id, product_id, name, unit, sent_micros, created_at, updated_at) values ` +
      `('job-line-1', 'job-1', 1, 'order-1', 'order-line-1', 'product-1', 'Tui in', 'piece', 500, 1, 1)`,
  );
}

function seedCashDocuments(): void {
  db.exec(
    `insert into cash_voucher (id, code, kind, category, partner_id, account, amount, state, created_by, created_at, updated_at) values ` +
      `('pay-1', 'PC-2611-001', 'pay', 'operations', null, 'sacom', 50000, 'posted', 'employee-accountant', 1, 1), ` +
      `('receive-1', 'PT-2611-001', 'receive', 'customer_receipt', 'customer-1', 'cash', 50000, 'posted', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
      `('line-pay', 'pay-1', 'sales_order', 'order-1', 50000, 1, 1), ` +
      `('line-customer', 'receive-1', 'sales_order', 'order-1', 50000, 1, 1)`,
  );
  db.exec(
    `insert into cash_transfer (id, code, from_account, to_account, unit, amount, note, state, created_by, created_at, updated_at) values ` +
      `('transfer-1', 'TR-2611-001', 'cash', 'sacom', 'van_phat', 1000, null, 'posted', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into blowing_film_sale (id, code, buyer, partner_id, material_id, quantity_micros, unit_price, subtotal, vat_amount, total, created_by, created_at, updated_at) values ` +
      `('sale-1', 'SALE-1', 'van_phat', null, 'material-1', 1000000, 1000, 1000, 80, 1080, 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into film_purchase (id, code, seller, partner_id, film_sale_id, material_id, quantity_micros, unit_price, subtotal, vat_amount, total, created_by, created_at, updated_at) values ` +
      `('purchase-1', 'BM-2611-001', 'blowing_machine', null, 'sale-1', 'material-1', 1000000, 1000, 1000, 80, 1080, 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
      `('2026-11', 1000, 0, 1000, 500, 500, 'employee-director', 1)`,
  );
}

function seedInventoryDocuments(): void {
  db.exec(
    `insert into stock_adjustment (id, code, material_id, product_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, note, created_by, created_at) values ` +
      `('adjustment-1', 'KK-2611-001', 'material-1', null, 'blowing_machine', 'kg', 0, 1000000, 1000000, null, 'employee-accountant', 1)`,
  );
  db.exec(
    `insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) values ` +
      `('scrap-pt-1', 'PT-2611-009', 'receive', 'scrap_sale', 'cash', 'blowing_machine', 80000, 'posted', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into scrap_sale (id, stock_adjustment_id, cash_voucher_id, material_id, warehouse, quantity_micros, amount, state, note, created_by, cancel_reason, cancelled_by, cancelled_at, created_at, updated_at) values ` +
      `('scrap-1', 'adjustment-1', 'scrap-pt-1', 'material-1', 'blowing_machine', 1000000, 80000, 'posted', null, 'employee-accountant', null, null, null, 1, 1)`,
  );
  db.exec(
    `insert into blowing_output (id, code, material_id, quantity_micros, unit, warehouse, note, created_by, created_at) values ` +
      `('output-1', 'SL-2611-001', 'material-1', 1000000, 'kg', 'blowing_machine', null, 'employee-accountant', 1)`,
  );
  db.exec(
    `insert into stock_min_stock (item_id, warehouse, min_stock) values ` +
      `('material-1', 'blowing_machine', 1000)`,
  );
  db.exec(
    `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ` +
      `('ledger-1', 'production_in', 'material-1', null, 'blowing_machine', 'kg', 1000000, 'blowing_output', 'output-1', null, 'employee-accountant', 1)`,
  );
}

function seedAllOwnedRows(): void {
  seedMasters();
  seedCatalogRows();
  seedQuotationRows();
  seedSalesOrder();
  db.exec(
    `insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ` +
      `('order-line-1', 0, 1, 1)`,
  );
  seedDeliveryGraph();
  seedProductionRows();
  db.exec(
    "insert into pouch_material_prep (sales_order_line_id, track, status) values ('order-line-1', 'printedFilm', 'ordered')",
  );
  seedSupplierLedger();
  seedCashDocuments();
  seedInventoryDocuments();
  db.exec(
    "insert into material_reservation (sales_order_line_id, material_id, quantity_micros) values ('order-line-1', 'material-1', 1000000)",
  );
  db.exec(
    `insert into sign_in_attempt (phone, outcome, attempted_at) values ` +
      `('0912345678', 'wrong_password', 1)`,
  );
}

function seedGuardRows(): void {
  db.exec(
    `insert into blowing_output (id, code, material_id, quantity_micros, unit, warehouse, note, created_by, created_at) values ` +
      `('output-guard', 'SL-2611-002', 'material-1', 1000000, 'kg', 'blowing_machine', null, 'employee-accountant', 1)`,
  );
  db.exec(
    `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ` +
      `('ledger-guard', 'production_in', 'material-1', null, 'blowing_machine', 'kg', 1000000, 'blowing_output', 'output-guard', null, 'employee-accountant', 1)`,
  );
  seedSalesOrder();
  seedDeliveryGraph();
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-seed-reset-"));
  db.exec("pragma foreign_keys = on");
});

describe("the dev seed fixture reset", () => {
  it("wipes every owned table in dependency order and is idempotent", async () => {
    seedAllOwnedRows();
    for (const table of RESET_OWNED_TABLES) {
      expect(count(table), table).toBeGreaterThan(0);
    }
    expect(await listSupplierDocuments(env)).toHaveLength(2);

    await expect(resetFixtureData(env)).resolves.toEqual(FIRST_RESET_RESULT);

    expect(await listSupplierDocuments(env)).toEqual([]);
    expectOwnedTablesCleared();
    await expect(resetFixtureData(env)).resolves.toEqual(SECOND_RESET_RESULT);
    expectOwnedTablesCleared();

    seedGuardRows();
    expect(deleteGuardNames()).toEqual(DELETE_GUARD_NAMES);
    expect(() => db.exec("delete from delivery_line")).toThrow(
      "a posted delivery line is immutable",
    );
    expect(() => db.exec("delete from delivery")).toThrow(
      "a posted delivery is immutable",
    );
    expect(() => db.exec("delete from blowing_output")).toThrow(
      "blowing_output is append only",
    );
    expect(() => db.exec("delete from stock_ledger_entry")).toThrow(
      "stock_ledger_entry is append only",
    );
  });

  it("rolls back every delete and guard drop when an owned delete aborts", async () => {
    seedAllOwnedRows();
    const before = snapshotTables(RESET_OWNED_TABLES);
    db.exec(
      `create trigger fixture_reset_blocker before delete on product begin select raise(abort, 'fixture reset blocked'); end`,
    );

    await expect(resetFixtureData(env)).rejects.toThrow(
      "fixture reset blocked",
    );

    expect(snapshotTables(RESET_OWNED_TABLES)).toEqual(before);
    expect(deleteGuardNames()).toEqual(DELETE_GUARD_NAMES);
    db.exec("drop trigger fixture_reset_blocker");
    await expect(resetFixtureData(env)).resolves.toEqual(FIRST_RESET_RESULT);
    expectOwnedTablesCleared();
  });

  it("preserves every non-owned table exactly", async () => {
    await seedEmployees(env);
    db.exec(
      `insert into partner (id, code, name, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('partner-sentinel', 'KH-SENTINEL', 'Khach hang giu lai', 1, 'prepaid', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('material-sentinel', 'MAT-SENTINEL', 'Mang giu lai', 'mang giu lai', 'film', 'meter', 'active', 1, 1)`,
    );
    db.exec(
      `insert into change_log (entity, entity_id, field, before, after, reason, actor_id, at) values ` +
        `('partner', 'partner-sentinel', 'name', null, 'Khach hang giu lai', 'sentinel', 'employee-accountant', 1)`,
    );
    db.exec(
      `insert into code_allocation (series, request_id, value, allocated_at) values ` +
        `('TEST', 'sentinel', 1, 1)`,
    );
    db.exec(
      `insert into import_marker (id, source, imported_at) values (1, 'sentinel', 1)`,
    );
    const user = db
      .prepare("select id from user order by id limit 1")
      .get() as { id: string };
    db.exec(
      `insert into session (id, expires_at, token, created_at, updated_at, user_id) values ` +
        `('session-sentinel', 1, 'session-token-sentinel', 1, 1, '${user.id}')`,
    );
    db.exec(
      `insert into verification (id, identifier, value, expires_at, created_at, updated_at) values ` +
        `('verification-sentinel', 'sentinel@example.invalid', 'sentinel', 1, 1, 1)`,
    );
    for (const table of PRESERVED_TABLES) {
      expect(count(table), table).toBeGreaterThan(0);
    }
    const before = snapshotTables(PRESERVED_TABLES);

    await resetFixtureData(env);

    expect(snapshotTables(PRESERVED_TABLES)).toEqual(before);
    expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
  });

  it("classifies all migrated tables as a disjoint reset and preservation boundary", () => {
    const tables = (
      db
        .prepare(
          "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name",
        )
        .all() as {
        name: string;
      }[]
    ).map((table) => table.name);
    const owned = [...RESET_OWNED_TABLES].sort();
    const preserved = [...PRESERVED_TABLES].sort();
    const preservedNames = new Set<string>(preserved);

    expect(owned).toHaveLength(39);
    expect(preserved).toHaveLength(10);
    expect(new Set(owned).size).toBe(39);
    expect(new Set(preserved).size).toBe(10);
    expect(owned.filter((table) => preservedNames.has(table))).toEqual([]);
    expect(new Set([...owned, ...preserved]).size).toBe(49);
    expect(tables).toEqual([...owned, ...preserved].sort());
    expect(tables).toHaveLength(49);
  });
});
