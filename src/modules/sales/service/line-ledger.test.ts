import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { applyMigrations, envFor } from "../../../testing/db.ts";
import {
  readLineProduction,
  recordLineProductionStatement,
} from "./line-ledger.ts";

const directory = path.resolve(import.meta.dirname, "../../../../drizzle");

function files(): string[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function appliedFile(db: DatabaseSync, name: string): void {
  const source = readFileSync(path.join(directory, name), "utf8");
  for (const statement of source.split("--> statement-breakpoint")) {
    const sql = statement.trim();
    if (sql !== "") db.exec(sql);
  }
}

function through(db: DatabaseSync, last: number): void {
  for (const name of files()) {
    if (Number(name.slice(0, 4)) > last) continue;
    appliedFile(db, name);
  }
}

function only(db: DatabaseSync, number: number): void {
  const name = files().find((entry) => Number(entry.slice(0, 4)) === number);
  if (name === undefined) throw new Error(`no migration ${number}`);
  appliedFile(db, name);
}

function orderRow(
  db: DatabaseSync,
  overrides: Record<string, string | number | null> = {},
): void {
  const row = {
    id: "wo-1",
    code: "SX-2611-001",
    origin: "sales",
    sales_order_id: "order-1",
    sales_order_line_id: "line-1",
    product_id: "product-1",
    product_name: "Tui",
    product_group: "laminated_pouch",
    print_type: "rotogravure",
    route: "in_house",
    quantity_micros: 1_000_000_000,
    state: "done",
    note: null,
    rework_of_id: null,
    created_by: "employee-1",
    created_at: 10,
    approved_at: 10,
    done_at: 10,
    updated_at: 10,
    ...overrides,
  };
  const columns = Object.keys(row);
  const marks = columns.map(() => "?").join(", ");
  db.prepare(
    `insert into work_order (${columns.join(", ")}) values (${marks})`,
  ).run(...columns.map((column) => row[column as keyof typeof row]));
}

function stepRow(
  db: DatabaseSync,
  workOrderId: string,
  step: string,
  good: number,
): void {
  db.prepare(
    "insert into work_order_step (id, work_order_id, step, sequence, state, good_micros, scrap_recorded, waste_warning) " +
      "values (?, ?, ?, ?, 'done', ?, 1, 0)",
  ).run(
    `step-${workOrderId}-${step}`,
    workOrderId,
    step,
    good === 0 ? 2 : 1,
    good,
  );
}

describe("sales line ledger", () => {
  it("backfills produced and open counts from the work orders already on each line", () => {
    const db = new DatabaseSync(":memory:");
    through(db, 42);
    orderRow(db);
    stepRow(db, "wo-1", "cut", 850_000_000);
    stepRow(db, "wo-1", "fit_spout", 0);
    orderRow(db, {
      id: "wo-2",
      code: "SX-2611-002",
      state: "in_progress",
      done_at: null,
    });
    stepRow(db, "wo-2", "cut", 0);
    orderRow(db, {
      id: "wo-3",
      code: "SX-2611-003",
      origin: "stock",
      sales_order_id: null,
      sales_order_line_id: null,
      product_group: "tui_ngcs",
    });
    only(db, 43);

    const rows = db
      .prepare(
        "select sales_order_line_id, produced_micros, open_work_orders from sales_line_ledger",
      )
      .all() as {
      sales_order_line_id: string;
      produced_micros: number;
      open_work_orders: number;
    }[];
    expect(rows).toEqual([
      {
        sales_order_line_id: "line-1",
        produced_micros: 850_000_000,
        open_work_orders: 1,
      },
    ]);
  });

  it("writes one line row in the caller's batch and reads it back", async () => {
    const db = new DatabaseSync(":memory:");
    applyMigrations(db);
    const env = envFor(db);

    expect((await readLineProduction(env, ["line-1"])).size).toBe(0);

    await env.DB.batch([
      recordLineProductionStatement(env, {
        lineId: "line-1",
        counts: { producedMicros: 900_000_000, openWorkOrders: 1 },
        at: 20,
      }),
    ]);
    expect((await readLineProduction(env, ["line-1"])).get("line-1")).toEqual({
      producedMicros: 900_000_000,
      openWorkOrders: 1,
    });

    await env.DB.batch([
      recordLineProductionStatement(env, {
        lineId: "line-1",
        counts: { producedMicros: 900_000_000, openWorkOrders: 0 },
        at: 30,
      }),
    ]);
    const settled = await readLineProduction(env, ["line-1", "line-2"]);
    expect(settled.get("line-1")).toEqual({
      producedMicros: 900_000_000,
      openWorkOrders: 0,
    });
    expect(settled.has("line-2")).toBe(false);
    expect(
      db.prepare("select count(*) as n from sales_line_ledger").get(),
    ).toEqual({ n: 1 });
  });

  it("refuses a negative count", () => {
    const db = new DatabaseSync(":memory:");
    applyMigrations(db);
    expect(() =>
      db
        .prepare(
          "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-1', -1, 0, 10)",
        )
        .run(),
    ).toThrow();
  });
});
