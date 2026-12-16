import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";

let db: DatabaseSync;

function insertHeader(input: {
  id: string;
  code: string;
  state?: string;
  isReturn?: number;
  returnAgainst?: string | null;
  returnReason?: string | null;
  photoKey?: string | null;
}): void {
  db.prepare(
    "insert into delivery (id, code, sales_order_id, state, is_return, return_against, return_reason, photo_key, created_by, created_at, updated_at) " +
      "values (?, ?, 'order-1', ?, ?, ?, ?, ?, 'accountant', 10, 10)",
  ).run(
    input.id,
    input.code,
    input.state ?? "delivery_draft",
    input.isReturn ?? 0,
    input.returnAgainst ?? null,
    input.returnReason ?? null,
    input.photoKey ?? null,
  );
}

beforeEach(() => {
  ({ db } = freshDatabase("v3-sales-delivery-schema-"));
  db.exec("pragma foreign_keys = on");
  db.exec(
    "insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values " +
      "('order-1', 'DH-2611-001', 'customer-1', 'credit', 8, 'sale', 1, 1)",
  );
  insertHeader({
    id: "px-done",
    code: "PX-2611-001",
    state: "delivery_done",
    photoKey: "media/a.jpg",
  });
});

describe("delivery schema", () => {
  it("accepts a plain note and a return that points at a done note", () => {
    expect(() =>
      insertHeader({ id: "px-draft", code: "PX-2611-002" }),
    ).not.toThrow();
    expect(() =>
      insertHeader({
        id: "px-return",
        code: "PX-2611-003",
        isReturn: 1,
        returnAgainst: "px-done",
        returnReason: "damaged",
        photoKey: "media/b.jpg",
      }),
    ).not.toThrow();
  });

  it("refuses a return without its reason or photo", () => {
    expect(() =>
      insertHeader({
        id: "px-no-reason",
        code: "PX-2611-004",
        isReturn: 1,
        returnAgainst: "px-done",
        returnReason: "",
        photoKey: "media/c.jpg",
      }),
    ).toThrow(/delivery_return_shape/);
    expect(() =>
      insertHeader({
        id: "px-no-photo",
        code: "PX-2611-005",
        isReturn: 1,
        returnAgainst: "px-done",
        returnReason: "damaged",
      }),
    ).toThrow(/delivery_return_shape/);
  });

  it("refuses a plain note that points at another note", () => {
    expect(() =>
      insertHeader({
        id: "px-plain",
        code: "PX-2611-006",
        returnAgainst: "px-done",
      }),
    ).toThrow(/delivery_return_shape/);
  });

  it("refuses an unknown state and a non-positive line quantity", () => {
    expect(() =>
      insertHeader({ id: "px-bad-state", code: "PX-2611-007", state: "done" }),
    ).toThrow(/delivery_state_allowed/);
    insertHeader({ id: "px-lines", code: "PX-2611-008" });
    expect(() =>
      db.exec(
        "insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) values " +
          "('pxl-1', 'px-lines', 'sol-1', 'product-1', 0, 9400, 10)",
      ),
    ).toThrow(/delivery_line_quantity_positive/);
  });
});
