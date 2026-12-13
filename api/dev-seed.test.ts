import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import type { Env } from "../src/modules/platform/public.ts";
import { createApp, type ModuleRoutes } from "./app.ts";

const discovered = import.meta.glob<ModuleRoutes>(
  "../src/modules/*/routes.ts",
  { eager: true },
);

const root = path.resolve(import.meta.dirname, "..");
let databaseSequence = 0;

function applyMigrations(db: DatabaseSync): void {
  db.exec("begin");
  for (const name of readdirSync(path.join(root, "drizzle"))
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync(path.join(root, "drizzle", name), "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) {
      const trimmed = statement.trim();
      if (trimmed !== "") db.exec(trimmed);
    }
  }
  db.exec("commit");
}

function envFor(db: DatabaseSync): Env {
  const secret = `test-secret-test-secret-test-secret-${databaseSequence}`;
  databaseSequence += 1;
  return {
    DB: {
      async batch(statements: { run(): Promise<unknown> }[]) {
        db.exec("begin");
        try {
          const results: unknown[] = [];
          for (const statement of statements)
            results.push(await statement.run());
          db.exec("commit");
          return results;
        } catch (error) {
          db.exec("rollback");
          throw error;
        }
      },
      prepare(sql: string) {
        const statement = db.prepare(sql);
        const columns = statement.columns().map((column) => column.name);
        const bound = (...params: unknown[]) => {
          const values = params as never[];
          return {
            async first<T>(): Promise<T | null> {
              return (statement.get(...values) as T | undefined) ?? null;
            },
            async run() {
              const info = statement.run(...values);
              return {
                success: true,
                meta: {
                  last_row_id: Number(info.lastInsertRowid),
                  changes: Number(info.changes),
                },
              };
            },
            async all<T>(): Promise<{ results: T[] }> {
              return { results: statement.all(...values) as T[] };
            },
            async raw() {
              return statement
                .all(...values)
                .map((row) =>
                  columns.map((name) => (row as Record<string, unknown>)[name]),
                );
            },
          };
        };
        const unbound = bound();
        return {
          bind: (...params: unknown[]) => bound(...params),
          first: unbound.first,
          run: unbound.run,
          all: unbound.all,
          raw: unbound.raw,
        };
      },
    },
    BETTER_AUTH_URL: "http://localhost",
    BETTER_AUTH_SECRET: secret,
    DEV_SEED_KEY: "test-key",
  } as unknown as Env;
}

function openDatabase(): DatabaseSync {
  const directory = mkdtempSync(path.join(os.tmpdir(), "v3-seed-"));
  const db = new DatabaseSync(path.join(directory, "seed.sqlite"));
  db.exec("pragma foreign_keys = on");
  applyMigrations(db);
  return db;
}

function count(db: DatabaseSync, table: string): number {
  return (
    db.prepare(`select count(*) as total from ${table}`).get() as {
      total: number;
    }
  ).total;
}

function expectOwnedGraphCleared(db: DatabaseSync): void {
  for (const table of [
    "sales_order",
    "sales_order_line",
    "delivery",
    "delivery_line",
    "work_order",
    "quotation",
    "quotation_line",
    "sign_in_attempt",
  ]) {
    expect(count(db, table), table).toBe(0);
  }
  expect(db.prepare("select code from print_tool order by code").all()).toEqual(
    [{ code: "G4010806" }, { code: "G5021903" }, { code: "Z437761" }],
  );
}

function seedOwnedGraph(db: DatabaseSync): void {
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, state, created_at, updated_at) values ` +
      `('order-1', 'SO-2611-001', 'customer-1', 'prepaid', 'sale', 1, 1)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
      `('order-line-1', 'order-1', 'product-1', 'Tui in', 'laminated_pouch', 'no_print', 1000000, 50000, '{}', 1, 1)`,
  );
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
    `insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, quantity_micros, state, created_by, created_at, updated_at) values ` +
      `('work-1', 'WO-2611-001', 'sales', 'order-1', 'order-line-1', 'product-1', 'Tui in', 'laminated_pouch', 'no_print', 1000000, 'ready', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into quotation (id, code, customer_id, product_group, print_type, created_by, created_at, updated_at) values ` +
      `('quote-1', 'BG-2611-001', 'customer-1', 'laminated_pouch', 'no_print', 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into quotation_line (id, quotation_id, product_name, quantity_micros, spec_json, created_at, updated_at) values ` +
      `('quote-line-1', 'quote-1', 'Tui in', 1000000, '{}', 1, 1)`,
  );
  db.exec(
    `insert into sign_in_attempt (phone, outcome, attempted_at) values ` +
      `('0912345678', 'wrong_password', 1)`,
  );
}

describe("dev seed guard", () => {
  it("refuses with 409 when the database holds real data", async () => {
    const db = openDatabase();
    db.exec(
      "insert into import_marker (id, source, imported_at) values (1, 'v1-export-2026-10-22', 0)",
    );
    const app = createApp(Object.values(discovered));
    const response = await app.request(
      "/api/dev/seed",
      { method: "POST", headers: { "x-seed-key": "test-key" } },
      envFor(db),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "real_data_present",
    });
    db.close();
  });

  it("refuses with 409 on a database holding real data even where no seed key exists", async () => {
    const db = openDatabase();
    db.exec(
      "insert into import_marker (id, source, imported_at) values (1, 'v1-export-2026-10-22', 0)",
    );
    const env = { ...envFor(db), DEV_SEED_KEY: undefined } as unknown as Env;
    const response = await appFor().request(
      "/api/dev/seed",
      { method: "POST" },
      env,
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "real_data_present",
    });
    db.close();
  });
});

describe("dev seed reset", () => {
  it("clears blowing cash, output, close, and ledger rows through the route", async () => {
    const db = openDatabase();
    db.exec(
      `insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) values ` +
        `('voucher-1', 'PC-2611-001', 'pay', 'operations', 'sacom', 'blowing_machine', 1000, 'posted', 'employee-accountant', 1, 1)`,
    );
    db.exec(
      `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
        `('2026-11', 1000, 0, 1000, 500, 500, 'employee-director', 1)`,
    );
    db.exec(
      `insert into blowing_output (id, code, material_id, quantity_micros, unit, warehouse, note, created_by, created_at) values ` +
        `('output-1', 'SL-2611-001', 'material-1', 1000000, 'kg', 'blowing_machine', null, 'employee-accountant', 1)`,
    );
    db.exec(
      `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ` +
        `('ledger-1', 'production_in', 'material-1', null, 'blowing_machine', 'kg', 1000000, 'blowing_output', 'output-1', null, 'employee-accountant', 1)`,
    );

    const response = await appFor().request(
      "/api/dev/seed",
      { method: "POST", headers: { "x-seed-key": "test-key" } },
      envFor(db),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      stockLedgerEntriesCleared: 1,
      cashDocumentsCleared: {
        voucherLines: 0,
        vouchers: 1,
        transfers: 0,
        filmSales: 0,
        monthCloses: 1,
      },
      inventoryDocumentsCleared: { adjustments: 0, outputs: 1, minStocks: 0 },
      supplierDocumentsCleared: { purchaseOrders: 0, printJobs: 0 },
    });
    for (const table of [
      "cash_voucher",
      "blowing_month_close",
      "blowing_output",
      "stock_ledger_entry",
    ]) {
      expect(count(db, table), table).toBe(0);
    }
    db.close();
  });

  it("repeatedly clears newly owned rows through the route without changing its response shape", async () => {
    const db = openDatabase();
    const app = appFor();
    const env = envFor(db);
    const request = { method: "POST", headers: { "x-seed-key": "test-key" } };
    const responseKeys = [
      "created",
      "stockLedgerEntriesCleared",
      "cashDocumentsCleared",
      "inventoryDocumentsCleared",
      "productsCleared",
      "printToolsCleared",
      "printToolsSeeded",
      "supplierDocumentsCleared",
    ].sort();
    const cleared = {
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
      supplierDocumentsCleared: { purchaseOrders: 0, printJobs: 0 },
    };
    seedOwnedGraph(db);

    const firstResponse = await app.request("/api/dev/seed", request, env);

    expect(firstResponse.status).toBe(200);
    const firstBody = (await firstResponse.json()) as Record<string, unknown>;
    expect(firstBody).toEqual({
      created: 5,
      ...cleared,
      printToolsCleared: 0,
      printToolsSeeded: 3,
    });
    expect(Object.keys(firstBody).sort()).toEqual(responseKeys);
    expectOwnedGraphCleared(db);

    seedOwnedGraph(db);
    const secondResponse = await app.request("/api/dev/seed", request, env);

    expect(secondResponse.status).toBe(200);
    const secondBody = (await secondResponse.json()) as Record<string, unknown>;
    expect(secondBody).toEqual({
      created: 0,
      ...cleared,
      printToolsCleared: 3,
      printToolsSeeded: 3,
    });
    expect(Object.keys(secondBody).sort()).toEqual(responseKeys);
    expectOwnedGraphCleared(db);
    db.close();
  });
});

function appFor() {
  return createApp(Object.values(discovered));
}
