import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Env } from "../../platform/public.ts";
import { assertStockCovers, type StockMovement } from "../../supply/public.ts";

const PIECE = 1_000_000;
const PRODUCT = "product-ngcs";

let db: DatabaseSync;
let env: Env;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-sales-delivery-stock-"));
  db.exec(
    "insert into stock_ledger_entry (id, move, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values " +
      `('stock-1', 'adjustment', '${PRODUCT}', 'van_phat', 'piece', ${1_000 * PIECE}, 'adjustment', 'seed', 'director', 1)`,
  );
});

function delivery(quantityMicros: number): StockMovement {
  return {
    move: "delivery",
    materialId: null,
    productId: PRODUCT,
    warehouse: "van_phat",
    unit: "piece",
    quantityMicros,
    referenceType: "adjustment",
    referenceId: "px-1",
    referenceLineId: "pxl-1",
  };
}

describe("delivery stock guard", () => {
  it("covers an exact delivery and refuses one that drives the balance below zero", async () => {
    await expect(
      assertStockCovers(env, [delivery(-1_000 * PIECE)]),
    ).resolves.toBeUndefined();
    await expect(
      assertStockCovers(env, [delivery(-1_001 * PIECE)]),
    ).rejects.toMatchObject({
      code: "negative_stock",
    });
  });

  it("sums lines of the same item and warehouse before deciding", async () => {
    await expect(
      assertStockCovers(env, [delivery(-600 * PIECE), delivery(-500 * PIECE)]),
    ).rejects.toMatchObject({ code: "negative_stock" });
  });
});
