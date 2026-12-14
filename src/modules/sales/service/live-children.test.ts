import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Env } from "../../platform/public.ts";
import { liveChildrenForSalesOrders } from "./live-children.ts";

let db: DatabaseSync;
let env: Env;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-sales-live-children-"));
  db.exec("pragma foreign_keys = on");
  db.exec(
    "insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values " +
      "('order-1', 'DH-2611-001', 'customer-1', 'credit', 8, 'sale', 1, 1), " +
      "('order-2', 'DH-2611-002', 'customer-1', 'credit', 8, 'sale', 2, 2)",
  );
  db.exec(
    "insert into delivery (id, code, sales_order_id, state, is_return, created_by, created_at, updated_at) values " +
      "('px-1', 'PX-2611-001', 'order-1', 'delivery_draft', 0, 'accountant', 10, 10), " +
      "('px-2', 'PX-2611-002', 'order-1', 'delivery_done', 0, 'accountant', 20, 20), " +
      "('px-3', 'PX-2611-003', 'order-1', 'cancel', 0, 'accountant', 30, 30), " +
      "('px-4', 'PX-2611-004', 'order-2', 'delivery_draft', 0, 'accountant', 40, 40)",
  );
});

describe("live delivery children", () => {
  it("lists draft and done notes newest-first and ignores a cancelled note", async () => {
    const children = await liveChildrenForSalesOrders(env, [
      "order-1",
      "order-2",
    ]);
    expect(children.get("order-1")).toEqual([
      { kind: "delivery", id: "px-2", code: "PX-2611-002", at: 20_000 },
      { kind: "delivery", id: "px-1", code: "PX-2611-001", at: 10_000 },
    ]);
    expect(children.get("order-2")?.map((child) => child.code)).toEqual([
      "PX-2611-004",
    ]);
  });
});
