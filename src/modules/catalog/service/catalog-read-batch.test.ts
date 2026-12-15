import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Env } from "../../platform/public.ts";
import {
  readBomLines,
  readCatalogSnapshot,
  readPrintToolsByIds,
  readProducts,
} from "./catalog-read.ts";

let db: ReturnType<typeof freshDatabase>["db"];
let env: Env;

function seed(): void {
  db.exec("pragma foreign_keys = off");
  db.exec(
    "insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ('partner-1', 'DT-00001', 'An', 'an', 'AN FULL', 1, 'prepaid', null, 0, 'active', 1, 1)",
  );
  const insertProduct = db.prepare(
    "insert into product (id, code, name, name_key, full_name, product_group, print_type, features, handle_type, status, created_at, updated_at) values (?, ?, ?, ?, ?, 'laminated_roll', 'no_print', '[]', 'none', 'active', 1, 1)",
  );
  for (let index = 0; index < 105; index += 1) {
    const suffix = String(index).padStart(3, "0");
    insertProduct.run(
      `product-${suffix}`,
      `SP-${suffix}`,
      `Product ${index}`,
      `product ${index}`,
      `FULL Product ${index}`,
    );
  }
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ` +
      `('bom-0', 'product-000', 'material-1', 1000000, 1), ` +
      `('bom-100', 'product-100', 'material-1', 1000000, 1)`,
  );
  const insertTool = db.prepare(
    "insert into print_tool (id, code, product, location, created_at, updated_at) values (?, ?, ?, 'vanphat', 1, 1)",
  );
  insertTool.run("tool-0", "CT-000", "Tool 0");
  insertTool.run("tool-100", "CT-100", "Tool 100");
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-catalog-batch-"));
  seed();
});

describe("catalog reads above 100 IDs", () => {
  it("chunks product, BOM, and print-tool IN queries safely", async () => {
    const productIds = Array.from(
      { length: 105 },
      (_, index) => `product-${String(index).padStart(3, "0")}`,
    );
    const tracked = trackQueries(env);
    const products = await readProducts(tracked.env, productIds);
    expect(products.size).toBe(105);
    expect(products.get("product-000")?.hasBom).toBe(true);
    expect(products.get("product-100")?.hasBom).toBe(true);
    expect(products.get("product-001")?.hasBom).toBe(false);
    expect(products.get("product-000")?.name).toBe("Product 0");

    const bom = await readBomLines(tracked.env, productIds);
    expect(bom.get("product-000")).toHaveLength(1);
    expect(bom.get("product-100")).toHaveLength(1);

    const toolIds = [
      "tool-0",
      ...Array.from({ length: 100 }, (_, index) => `ghost-tool-${index}`),
      "tool-100",
    ];
    const tools = await readPrintToolsByIds(tracked.env, toolIds);
    expect(tools.size).toBe(2);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
  });

  it("reads a catalog snapshot in one batch with one partner and one product query", async () => {
    const tracked = trackQueries(env);
    const snapshot = await readCatalogSnapshot(tracked.env);
    expect(snapshot.customers.map((customer) => customer.name)).toEqual(["An"]);
    expect(snapshot.products).toHaveLength(105);
    expect(tracked.log.batches).toHaveLength(1);
    expect(tracked.log.batches[0]!.sqls).toHaveLength(3);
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
  });
});
