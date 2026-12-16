import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

const directory = path.resolve(import.meta.dirname, "../../drizzle");

function files(): string[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function applyFile(db: DatabaseSync, name: string): void {
  const source = readFileSync(path.join(directory, name), "utf8");
  for (const statement of source.split("--> statement-breakpoint")) {
    const sql = statement.trim();
    if (sql !== "") db.exec(sql);
  }
}

function through(db: DatabaseSync, last: number): void {
  for (const name of files()) {
    if (Number(name.slice(0, 4)) > last) continue;
    applyFile(db, name);
  }
}

function ledger(
  db: DatabaseSync,
  input: {
    id: string;
    move: string;
    referenceType: string;
    referenceId: string;
  },
): void {
  db.exec(
    `insert into stock_ledger_entry (id, move, material_id, product_id, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ` +
      `('${input.id}', '${input.move}', 'material-1', null, 'meter', 1000000, '${input.referenceType}', '${input.referenceId}', null, 'employee-accountant', 10)`,
  );
}

describe("inventory migration", () => {
  it("backfills the warehouse from the purchase order of a receipt and defaults the rest", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 39);
    db.exec(
      "insert into purchase_order (id, code, origin, supplier_id, unit, created_by, created_at, updated_at) values ('po-1', 'PO-2611-001', 'stock', 'supplier-1', 'blowing_machine', 'employee-accountant', 1, 1)",
    );
    db.exec(
      "insert into receipt (id, code, purchase_order_id, state, posted_at, created_by, created_at, updated_at) values ('receipt-1', 'PN-2611-001', 'po-1', 'receipt_done', 5, 'employee-accountant', 5, 5)",
    );
    ledger(db, {
      id: "ledger-receipt",
      move: "receipt",
      referenceType: "receipt",
      referenceId: "receipt-1",
    });
    ledger(db, {
      id: "ledger-print",
      move: "print_writeoff",
      referenceType: "print_job",
      referenceId: "job-1",
    });
    ledger(db, {
      id: "ledger-production",
      move: "production_in",
      referenceType: "receipt",
      referenceId: "missing-receipt",
    });

    applyFile(db, "0040_inventory_stock.sql");

    const rows = db
      .prepare("select id, warehouse from stock_ledger_entry order by id")
      .all() as { id: string; warehouse: string }[];
    expect(rows).toEqual([
      { id: "ledger-print", warehouse: "van_phat" },
      { id: "ledger-production", warehouse: "van_phat" },
      { id: "ledger-receipt", warehouse: "blowing_machine" },
    ]);
  });

  it("accepts an adjustment reference and still refuses an unknown one", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 39);
    applyFile(db, "0040_inventory_stock.sql");
    db.exec(
      "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ('ledger-adjust', 'adjustment', 'material-1', null, 'van_phat', 'meter', 1000000, 'adjustment', 'adjustment-1', null, 'employee-accountant', 10)",
    );
    expect(() =>
      db.exec(
        "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ('ledger-bad', 'adjustment', 'material-1', null, 'van_phat', 'meter', 1000000, 'delivery', 'delivery-1', null, 'employee-accountant', 10)",
      ),
    ).toThrow();
  });

  it("keeps the ledger append-only after the rebuild", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 39);
    applyFile(db, "0040_inventory_stock.sql");
    applyFile(db, "0041_inventory_units.sql");
    db.exec(
      "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ('ledger-keep', 'receipt', 'material-1', null, 'van_phat', 'meter', 1000000, 'receipt', 'receipt-1', null, 'employee-accountant', 10)",
    );
    expect(() =>
      db.exec(
        "update stock_ledger_entry set quantity_micros = 2000000 where id = 'ledger-keep'",
      ),
    ).toThrow();
    expect(() =>
      db.exec("delete from stock_ledger_entry where id = 'ledger-keep'"),
    ).toThrow();
    expect(
      db
        .prepare(
          "select quantity_micros from stock_ledger_entry where id = 'ledger-keep'",
        )
        .get(),
    ).toEqual({
      quantity_micros: 1000000,
    });
  });

  it("adds a real blowing output reference and keeps both tables append-only", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 47);
    ledger(db, {
      id: "ledger-keep",
      move: "receipt",
      referenceType: "receipt",
      referenceId: "receipt-1",
    });
    applyFile(db, "0048_blowing_documents.sql");
    db.exec(
      "insert into blowing_output (id, code, material_id, quantity_micros, unit, warehouse, created_by, created_at) values " +
        "('output-1', 'SL-2609-001', 'material-1', 120500000, 'kg', 'blowing_machine', 'employee-accountant', 10)",
    );
    db.exec(
      "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values " +
        "('ledger-output', 'production_in', 'material-1', null, 'blowing_machine', 'kg', 120500000, 'blowing_output', 'output-1', null, 'employee-accountant', 10)",
    );
    expect(
      db
        .prepare("select id, warehouse from stock_ledger_entry order by id")
        .all(),
    ).toEqual([
      { id: "ledger-keep", warehouse: "van_phat" },
      { id: "ledger-output", warehouse: "blowing_machine" },
    ]);
    for (const id of ["ledger-keep", "ledger-output"]) {
      expect(() =>
        db.exec(
          `update stock_ledger_entry set quantity_micros = 1 where id = '${id}'`,
        ),
      ).toThrow();
      expect(() =>
        db.exec(`delete from stock_ledger_entry where id = '${id}'`),
      ).toThrow();
    }
    expect(() =>
      db.exec(
        "update blowing_output set quantity_micros = 1 where id = 'output-1'",
      ),
    ).toThrow();
    expect(() =>
      db.exec("delete from blowing_output where id = 'output-1'"),
    ).toThrow();
    expect(() =>
      db.exec(
        "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values " +
          "('ledger-bad', 'production_in', 'material-1', null, 'blowing_machine', 'kg', 1, 'unknown', 'output-1', null, 'employee-accountant', 10)",
      ),
    ).toThrow();
  });

  it("enforces the film sale party shape and derived amounts", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 47);
    applyFile(db, "0048_blowing_documents.sql");
    db.exec(
      "insert into partner (id, code, name, name_key, is_customer, customer_payment_mode, is_supplier, status, created_at, updated_at) values " +
        "('partner-vp', 'DT-00325', 'Van Phat', 'van phat', 1, 'prepaid', 0, 'active', 1, 1), " +
        "('partner-tn', 'DT-00326', 'Tue Nhi', 'tue nhi', 1, 'prepaid', 0, 'active', 1, 1)",
    );
    function insertSale(input: {
      id: string;
      code: string;
      buyer: "van_phat" | "tue_nhi";
      partnerId: string | null;
      quantityMicros?: number;
      unitPrice?: number;
      subtotal?: number;
      vatRate?: number;
      vatAmount?: number;
      total?: number;
    }): void {
      const quantityMicros = input.quantityMicros ?? 1_000_000;
      const unitPrice = input.unitPrice ?? 100_000;
      const subtotal = input.subtotal ?? 100_000;
      const vatAmount = input.vatAmount ?? 8_000;
      db.prepare(
        "insert into blowing_film_sale (id, code, buyer, partner_id, material_id, quantity_micros, quantity_unit, unit, unit_price, subtotal, vat_rate, vat_amount, total, state, created_by, created_at, updated_at) values (?, ?, ?, ?, 'material-1', ?, 'kg', 'blowing_machine', ?, ?, ?, ?, ?, 'posted', 'employee-accountant', 10, 10)",
      ).run(
        input.id,
        input.code,
        input.buyer,
        input.partnerId,
        quantityMicros,
        unitPrice,
        subtotal,
        input.vatRate ?? 8,
        vatAmount,
        input.total ?? subtotal + vatAmount,
      );
    }

    expect(() =>
      insertSale({
        id: "sale-vp",
        code: "BM-2609-001",
        buyer: "van_phat",
        partnerId: null,
      }),
    ).not.toThrow();
    expect(() =>
      insertSale({
        id: "sale-tn",
        code: "BM-2609-002",
        buyer: "tue_nhi",
        partnerId: "partner-tn",
      }),
    ).not.toThrow();
    expect(() =>
      insertSale({
        id: "sale-vp-partner",
        code: "BM-2609-003",
        buyer: "van_phat",
        partnerId: "partner-tn",
      }),
    ).toThrow();
    expect(() =>
      insertSale({
        id: "sale-tn-missing",
        code: "BM-2609-004",
        buyer: "tue_nhi",
        partnerId: null,
      }),
    ).toThrow();
    expect(() =>
      insertSale({
        id: "sale-vat-rate",
        code: "BM-2609-005",
        buyer: "van_phat",
        partnerId: null,
        vatRate: 10,
        vatAmount: 10_000,
        total: 110_000,
      }),
    ).toThrow();
    expect(() =>
      insertSale({
        id: "sale-vat-amount",
        code: "BM-2609-006",
        buyer: "van_phat",
        partnerId: null,
        vatAmount: 8_001,
        total: 108_001,
      }),
    ).toThrow();
    expect(() =>
      insertSale({
        id: "sale-subtotal",
        code: "BM-2609-007",
        buyer: "van_phat",
        partnerId: null,
        subtotal: 100_001,
      }),
    ).toThrow();
    expect(() =>
      insertSale({
        id: "sale-total",
        code: "BM-2609-008",
        buyer: "van_phat",
        partnerId: null,
        total: 108_001,
      }),
    ).toThrow();
    expect(
      db.prepare("select count(*) as total from blowing_film_sale").get(),
    ).toEqual({ total: 2 });
  });

  it("moves min stock onto item x warehouse and makes a pair adjustable", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 39);
    applyFile(db, "0040_inventory_stock.sql");
    db.exec(
      "insert into material (id, code, name, material_group, material_unit, kind, min_stock, status, created_at, updated_at) values " +
        "('m-resin', 'NVL-00001', 'Hat nhua', 'chemical', 'kg', 'resin', 25, 'active', 1, 1), " +
        "('m-additive', 'NVL-00003', 'Phu gia', 'chemical', 'kg', 'additive', 3, 'active', 1, 1), " +
        "('m-film', 'NVL-00002', 'Mang PE', 'film', 'meter', null, 8, 'active', 1, 1)",
    );
    db.exec(
      "insert into product (id, code, name, product_group, print_type, pouch_style, closure, features, handle_type, size_class, colour, min_stock, status, created_at, updated_at) values " +
        "('p-1', 'SP-00001', 'Tui NGCS lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'spout', '[]', 'none', 'large', 'red', 4, 'active', 1, 1)",
    );

    applyFile(db, "0041_inventory_units.sql");

    const thresholds = db
      .prepare(
        "select item_id, warehouse, min_stock from stock_min_stock order by item_id",
      )
      .all();
    expect(thresholds).toEqual([
      { item_id: "m-additive", warehouse: "blowing_machine", min_stock: 3 },
      { item_id: "m-film", warehouse: "van_phat", min_stock: 8 },
      { item_id: "m-resin", warehouse: "blowing_machine", min_stock: 25 },
      { item_id: "p-1", warehouse: "van_phat", min_stock: 4 },
    ]);
    const materialColumns = db
      .prepare("select name from pragma_table_info('material')")
      .all() as { name: string }[];
    const productColumns = db
      .prepare("select name from pragma_table_info('product')")
      .all() as { name: string }[];
    expect(materialColumns.map((column) => column.name)).not.toContain(
      "min_stock",
    );
    expect(productColumns.map((column) => column.name)).not.toContain(
      "min_stock",
    );

    db.exec(
      "insert into stock_adjustment (id, code, material_id, product_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, note, created_by, created_at) values " +
        "('a-1', 'KK-2611-001', 'm-film', 'p-1', 'van_phat', 'meter', 1000000, 2000000, 1000000, null, 'employee-accountant', 10)",
    );
    expect(
      db.prepare("select count(*) as n from stock_adjustment").get(),
    ).toEqual({ n: 1 });
  });
});
