import type { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Env } from "../../platform/public.ts";
import { readStockLedgerRows, readStockPeriodTotals } from "./stock.ts";

let db: DatabaseSync;
let env: Env;

function seedLedger(): void {
  db.exec(
    "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values " +
      "('l-1', 'adjustment', null, 'product-1', 'van_phat', 'piece', 100, 'adjustment', 'kk-1', null, 'director', 10), " +
      "('l-2', 'adjustment', null, 'product-1', 'van_phat', 'piece', 50, 'adjustment', 'kk-2', null, 'director', 20), " +
      "('l-3', 'adjustment', null, 'product-1', 'van_phat', 'piece', -30, 'adjustment', 'kk-3', null, 'director', 30), " +
      "('l-4', 'adjustment', null, 'product-2', 'van_phat', 'piece', 40, 'adjustment', 'kk-4', null, 'director', 25), " +
      "('l-5', 'adjustment', null, 'product-2', 'van_phat', 'piece', 10, 'adjustment', 'kk-5', null, 'director', 40), " +
      "('l-6', 'adjustment', null, 'product-1', 'blowing_machine', 'piece', 7, 'adjustment', 'kk-6', null, 'director', 15)",
  );
}

function legacyPeriodTotals(
  fromSeconds: number,
  toSeconds: number,
): {
  materialId: string | null;
  productId: string | null;
  warehouse: string;
  unit: string;
  openingMicros: number;
  inMicros: number;
  outMicros: number;
}[] {
  const rows = db
    .prepare(
      "select material_id, product_id, warehouse, max(unit) as unit, " +
        "coalesce(sum(case when created_at < ? then quantity_micros else 0 end), 0) as opening, " +
        "coalesce(sum(case when created_at >= ? and created_at < ? and quantity_micros > 0 then quantity_micros else 0 end), 0) as in_qty, " +
        "coalesce(sum(case when created_at >= ? and created_at < ? and quantity_micros < 0 then -quantity_micros else 0 end), 0) as out_qty " +
        "from stock_ledger_entry group by material_id, product_id, warehouse",
    )
    .all(fromSeconds, fromSeconds, toSeconds, fromSeconds, toSeconds) as {
    material_id: string | null;
    product_id: string | null;
    warehouse: string;
    unit: string;
    opening: number;
    in_qty: number;
    out_qty: number;
  }[];
  return rows.map((row) => ({
    materialId: row.material_id,
    productId: row.product_id,
    warehouse: row.warehouse,
    unit: row.unit,
    openingMicros: Number(row.opening),
    inMicros: Number(row.in_qty),
    outMicros: Number(row.out_qty),
  }));
}

function explain(sql: string): string {
  const rows = db.prepare(`explain query plan ${sql}`).all() as {
    detail: string;
  }[];
  return rows.map((row) => row.detail).join("\n");
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-stock-index-"));
  seedLedger();
});

describe("stock ledger created_at indexes", () => {
  it("keeps period totals identical to the legacy query across period bounds", async () => {
    for (const [fromSeconds, toSeconds] of [
      [0, 15],
      [15, 35],
      [21, 31],
      [31, 100],
    ] as const) {
      expect(await readStockPeriodTotals(env, fromSeconds, toSeconds)).toEqual(
        legacyPeriodTotals(fromSeconds, toSeconds),
      );
    }
  });

  it("runs period totals and stock card reads through indexed created_at bounds", async () => {
    const totalsTracked = trackQueries(env);
    await readStockPeriodTotals(totalsTracked.env, 15, 35);
    const totalsQuery = totalsTracked.log.queries.find((query) =>
      /from stock_ledger_entry/.test(query.sql),
    );
    expect(totalsQuery).toBeDefined();
    const totalsPlan = explain(totalsQuery!.sql);
    expect(totalsPlan).toMatch(
      /SEARCH stock_ledger_entry USING INDEX stock_ledger_entry_created/,
    );
    expect(totalsPlan).not.toMatch(/\bSCAN stock_ledger_entry\b/);

    const cardTracked = trackQueries(env);
    const rows = await readStockLedgerRows(cardTracked.env, {
      materialId: null,
      productId: "product-1",
      warehouse: "van_phat",
      from: new Date(15 * 1000),
      to: new Date(35 * 1000),
    });
    expect(rows.map((row) => row.id)).toEqual(["l-2", "l-3"]);
    const cardQuery = cardTracked.log.queries.find((query) =>
      /from stock_ledger_entry/.test(query.sql),
    );
    expect(cardQuery).toBeDefined();
    const cardPlan = explain(cardQuery!.sql);
    expect(cardPlan).toMatch(
      /SEARCH stock_ledger_entry USING INDEX stock_ledger_entry_warehouse_item_created/,
    );
    expect(cardPlan).not.toMatch(/\bSCAN stock_ledger_entry\b/);
  });

  it("adds indexes without rebuilding stock_ledger_entry or changing its columns", () => {
    const indexes = db
      .prepare("pragma index_list('stock_ledger_entry')")
      .all() as { name: string }[];
    expect(indexes.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        "stock_ledger_entry_warehouse_item_created",
        "stock_ledger_entry_created",
        "stock_ledger_entry_warehouse",
        "stock_ledger_entry_item",
      ]),
    );
    const columns = db
      .prepare("pragma table_info('stock_ledger_entry')")
      .all() as { name: string }[];
    expect(columns.map((row) => row.name)).toEqual([
      "id",
      "move",
      "material_id",
      "product_id",
      "warehouse",
      "unit",
      "quantity_micros",
      "reference_type",
      "reference_id",
      "reference_line_id",
      "created_by",
      "created_at",
    ]);
  });
});
