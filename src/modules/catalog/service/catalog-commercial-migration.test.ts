import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

const migrationsDirectory = path.resolve(
  import.meta.dirname,
  "../../../../drizzle",
);
const FIRST = "0032_print_tool_four_locations.sql";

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

function migratedWithLiveRows(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("pragma foreign_keys = on");
  const files = migrationFiles();
  const split = files.indexOf(FIRST);
  for (const file of files.slice(0, split)) applyInTransaction(db, file);
  db.exec(`
    insert into partner (id, code, name, is_customer, customer_payment_mode, is_supplier, created_at, updated_at)
      values ('c1', 'KH1', 'A', 1, 'prepaid', 0, 1, 1), ('c2', 'KH2', 'B', 1, 'postpaid', 0, 1, 1);
    insert into partner (id, code, name, is_customer, is_supplier, supplier_kind, supplier_payment_mode, created_at, updated_at)
      values ('s1', 'NCC1', 'Silk', 0, 1, 'silk', 'postpaid', 1, 1), ('s2', 'NCC2', 'Film', 0, 1, 'material', 'postpaid', 1, 1);
    insert into partner (id, code, name, is_customer, customer_payment_mode, is_supplier, supplier_kind, supplier_payment_mode, created_at, updated_at)
      values ('c3', 'DT3', 'C', 1, 'postpaid', 1, 'material', 'prepaid', 1, 1);
    insert into print_tool (id, code, partner_id, product, location, created_at, updated_at)
      values ('t1', 'TR1', 'c1', 'x', 'at_customer', 1, 1), ('t2', 'TR2', 'c2', 'y', 'vanphat', 1, 1);
    insert into sales_order (id, code, customer_id, payment_mode, created_at, updated_at)
      values ('o1', 'DH1', 'c2', 'postpaid', 1, 1);
    insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity, quantity_micros, spec_json, created_at, updated_at)
      values ('l1', 'o1', 'p1', 'x', 'laminated_pouch', 'rotogravure', 1, 1000000, '{}', 1, 1);
  `);
  for (const file of files.slice(split)) applyInTransaction(db, file);
  return db;
}

describe("catalog-commercial migrations on a database with live rows", () => {
  it("deletes at_customer tools and keeps the rest", () => {
    const db = migratedWithLiveRows();
    expect(
      db.prepare("select id, location from print_tool order by id").all(),
    ).toEqual([{ id: "t2", location: "vanphat" }]);
  });

  it("moves silk suppliers to credit and keeps postpaid customers and orders", () => {
    const db = migratedWithLiveRows();
    expect(
      db.prepare("select id, payment_mode as c from partner order by id").all(),
    ).toEqual([
      { id: "c1", c: "prepaid" },
      { id: "c2", c: "postpaid" },
      { id: "c3", c: "postpaid" },
      { id: "s1", c: "credit" },
      { id: "s2", c: "postpaid" },
    ]);
    expect(db.prepare("select payment_mode from sales_order").all()).toEqual([
      { payment_mode: "postpaid" },
    ]);
  });

  it("keeps child rows of rebuilt parents and leaves no foreign key violation", () => {
    const db = migratedWithLiveRows();
    expect(
      db.prepare("select id, order_id from sales_order_line").all(),
    ).toEqual([{ id: "l1", order_id: "o1" }]);
    expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
  });

  it("accepts credit and refuses the removed values", () => {
    const db = migratedWithLiveRows();
    db.exec(
      "insert into sales_order (id, code, customer_id, payment_mode, created_at, updated_at) values ('o2', 'DH2', 'c1', 'credit', 1, 1)",
    );
    expect(() =>
      db.exec(
        "insert into print_tool (id, code, partner_id, product, location, created_at, updated_at) values ('t3', 'TR3', 'c1', 'z', 'at_customer', 1, 1)",
      ),
    ).toThrow(/CHECK/);
    expect(() =>
      db.exec(
        "insert into partner (id, code, name, is_customer, is_supplier, supplier_kind, payment_mode, created_at, updated_at) values ('s3', 'NCC3', 'Silk2', 0, 1, 'silk', 'postpaid', 1, 1)",
      ),
    ).toThrow(/CHECK/);
  });
});
