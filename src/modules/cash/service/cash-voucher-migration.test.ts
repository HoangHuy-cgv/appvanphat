import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

const migrationsDirectory = path.resolve(
  import.meta.dirname,
  "../../../../drizzle",
);
const FIRST = "0036_cash_supplier_refund.sql";

function migrationFiles(): string[] {
  return readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

function applyInTransaction(db: DatabaseSync, file: string): void {
  db.exec("begin");
  try {
    db.exec(readFileSync(path.join(migrationsDirectory, file), "utf8"));
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

function migratedWithLiveVouchers(stopBefore = ""): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("pragma foreign_keys = on");
  const files = migrationFiles();
  const split = files.indexOf(FIRST);
  for (const file of files.slice(0, split)) applyInTransaction(db, file);
  db.exec(`
    insert into cash_voucher (id, code, kind, category, partner_id, account, amount, state, note, created_by, created_at, updated_at)
      values ('v1', 'PT-2611-001', 'receive', 'other', 's1', 'cash', 500000, 'posted', 'hoàn tiền', 'u1', 1, 1),
             ('v2', 'PC-2611-001', 'pay', 'operations', null, 'acb', 300000, 'posted', null, 'u1', 2, 2),
             ('v3', 'PT-2611-002', 'receive', 'customer_receipt', 'c1', 'sacom', 900000, 'draft', null, 'u1', 3, 3);
    insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at)
      values ('l1', 'v3', 'sales_order', 'o1', 900000, 3, 3);
  `);
  for (const file of files.slice(split)) {
    if (stopBefore !== "" && file >= stopBefore) break;
    applyInTransaction(db, file);
  }
  return db;
}

function migratedWithLiveScrap(): DatabaseSync {
  const db = migratedWithLiveVouchers("0057_cash_voucher_unapproved.sql");
  db.exec(`
    insert into material (id, code, name, created_at, updated_at)
      values ('m1', 'NVL-00001', 'Vụn', 4, 4);
    insert into stock_adjustment (id, code, material_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, created_by, created_at)
      values ('a1', 'KK-00001', 'm1', 'van_phat', 'kg', 0, 1000000, 1000000, 'u1', 4);
    insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at)
      values ('v4', 'PT-2611-003', 'receive', 'scrap_sale', 'cash', 'van_phat', 50000, 'posted', 'u1', 4, 4);
    insert into scrap_sale (id, stock_adjustment_id, cash_voucher_id, material_id, warehouse, quantity_micros, amount, state, created_by, created_at, updated_at)
      values ('s1', 'a1', 'v4', 'm1', 'van_phat', 1000000, 50000, 'posted', 'u1', 5, 5);
  `);
  applyInTransaction(db, "0057_cash_voucher_unapproved.sql");
  return db;
}

describe("0036 cash voucher rebuild on a database with live vouchers", () => {
  it("keeps every voucher, its code, and its lines, with no foreign key violation", () => {
    const db = migratedWithLiveVouchers();
    expect(
      db
        .prepare(
          "select id, code, category, partner_id, amount, state from cash_voucher order by id",
        )
        .all(),
    ).toEqual([
      {
        id: "v1",
        code: "PT-2611-001",
        category: "other",
        partner_id: "s1",
        amount: 500000,
        state: "posted",
      },
      {
        id: "v2",
        code: "PC-2611-001",
        category: "operations",
        partner_id: null,
        amount: 300000,
        state: "posted",
      },
      {
        id: "v3",
        code: "PT-2611-002",
        category: "customer_receipt",
        partner_id: "c1",
        amount: 900000,
        state: "draft",
      },
    ]);
    expect(
      db
        .prepare(
          "select id, cash_voucher_id, allocated_amount from cash_voucher_line",
        )
        .all(),
    ).toEqual([{ id: "l1", cash_voucher_id: "v3", allocated_amount: 900000 }]);
    expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
  });

  it("accepts supplier_refund with a partner and refuses it without one", () => {
    const db = migratedWithLiveVouchers();
    db.exec(
      "insert into cash_voucher (id, code, kind, category, partner_id, account, amount, state, created_by, created_at, updated_at) values ('v4', 'PT-2611-003', 'receive', 'supplier_refund', 's1', 'cash', 100, 'posted', 'u1', 4, 4)",
    );
    expect(() =>
      db.exec(
        "insert into cash_voucher (id, code, kind, category, account, amount, state, created_by, created_at, updated_at) values ('v5', 'PT-2611-004', 'receive', 'supplier_refund', 'cash', 100, 'posted', 'u1', 5, 5)",
      ),
    ).toThrow(/CHECK/);
    expect(() =>
      db.exec(
        "insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ('l2', 'missing', 'sales_order', 'o1', 1, 1, 1)",
      ),
    ).toThrow(/FOREIGN KEY/);
  });
});

describe("0057 cash voucher unapproved rebuild with live lines and scrap sales", () => {
  it("keeps vouchers, allocation lines, and scrap sales with no foreign key violation", () => {
    const db = migratedWithLiveScrap();
    expect(
      db.prepare("select id, code, state from cash_voucher order by id").all(),
    ).toEqual([
      { id: "v1", code: "PT-2611-001", state: "posted" },
      { id: "v2", code: "PC-2611-001", state: "posted" },
      { id: "v3", code: "PT-2611-002", state: "draft" },
      { id: "v4", code: "PT-2611-003", state: "posted" },
    ]);
    expect(
      db.prepare("select id, cash_voucher_id from cash_voucher_line").all(),
    ).toEqual([{ id: "l1", cash_voucher_id: "v3" }]);
    expect(
      db.prepare("select id, cash_voucher_id, state from scrap_sale").all(),
    ).toEqual([{ id: "s1", cash_voucher_id: "v4", state: "posted" }]);
    expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
  });

  it("accepts unapproved and refuses an unknown state", () => {
    const db = migratedWithLiveScrap();
    db.exec(
      "insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) values ('v5', 'PC-2611-002', 'pay', 'operations', 'cash', 'van_phat', 100, 'unapproved', 'u1', 6, 6)",
    );
    expect(
      db.prepare("select state from cash_voucher where id = 'v5'").get(),
    ).toEqual({ state: "unapproved" });
    expect(() =>
      db.exec(
        "insert into cash_voucher (id, code, kind, category, account, amount, state, created_by, created_at, updated_at) values ('v6', 'PC-2611-003', 'pay', 'operations', 'cash', 100, 'bogus', 'u1', 6, 6)",
      ),
    ).toThrow(/CHECK/);
  });
});
