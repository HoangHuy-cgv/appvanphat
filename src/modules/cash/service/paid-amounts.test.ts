import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Env } from "../../platform/public.ts";
import { readPaidAmountsForOrders } from "./vouchers.ts";

let db: ReturnType<typeof freshDatabase>["db"];
let env: Env;

function seedVoucher(
  id: string,
  input: {
    kind: "receive" | "pay";
    category: string;
    state: string;
    amount: number;
    orderId?: string;
    referenceType?: string;
  },
): void {
  db.exec(
    `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) values ` +
      `('${id}', '${id.toUpperCase()}', '${input.kind}', '${input.category}', 'customer-1', 'cash', 'van_phat', ${input.amount}, '${input.state}', 'director', 1, 1)`,
  );
  if (input.orderId !== undefined) {
    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
        `('line-${id}', '${id}', '${input.referenceType ?? "sales_order"}', '${input.orderId}', ${input.amount}, 1, 1)`,
    );
  }
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-paid-amounts-"));
  db.exec("pragma foreign_keys = off");
  seedVoucher("pt-1", {
    kind: "receive",
    category: "customer_receipt",
    state: "posted",
    amount: 5_000_000,
    orderId: "order-1",
  });
  seedVoucher("pc-1", {
    kind: "pay",
    category: "customer_refund",
    state: "posted",
    amount: 1_000_000,
    orderId: "order-1",
  });
  seedVoucher("pt-2", {
    kind: "receive",
    category: "customer_receipt",
    state: "posted",
    amount: 2_000_000,
    orderId: "order-2",
  });
  seedVoucher("pc-2", {
    kind: "pay",
    category: "customer_refund",
    state: "posted",
    amount: 500_000,
    orderId: "order-2",
  });
  seedVoucher("pt-draft", {
    kind: "receive",
    category: "customer_receipt",
    state: "draft",
    amount: 700_000,
    orderId: "order-1",
  });
  seedVoucher("pc-unapproved", {
    kind: "pay",
    category: "customer_refund",
    state: "unapproved",
    amount: 300_000,
    orderId: "order-2",
  });
  seedVoucher("pt-other", {
    kind: "receive",
    category: "customer_receipt",
    state: "posted",
    amount: 900_000,
    orderId: "order-1",
    referenceType: "purchase_order",
  });
  seedVoucher("pc-only", {
    kind: "pay",
    category: "customer_refund",
    state: "posted",
    amount: 100_000,
    orderId: "order-3",
  });
});

describe("readPaidAmountsForOrders", () => {
  it("nets posted receipts and refunds in one SUM(CASE WHEN) query", async () => {
    const tracked = trackQueries(env);
    const paid = await readPaidAmountsForOrders(tracked.env, [
      "order-1",
      "order-2",
      "order-3",
    ]);
    expect(tracked.log.queries).toHaveLength(1);
    expect(tracked.log.queries[0]!.sql).toMatch(/sum\s*\(\s*case\s+when/i);
    expect(tracked.log.queries[0]!.params).toBeLessThanOrEqual(100);
    expect(paid.get("order-1")).toBe(4_000_000);
    expect(paid.get("order-2")).toBe(1_500_000);
    expect(paid.get("order-3")).toBe(-100_000);
  });

  it("chunks more than 100 order IDs without exceeding D1 bind limits", async () => {
    const orderIds = [
      "order-1",
      ...Array.from({ length: 100 }, (_, index) => `ghost-${index}`),
      "order-2",
      ...Array.from({ length: 48 }, (_, index) => `ghost-b-${index}`),
    ];
    const tracked = trackQueries(env);
    const paid = await readPaidAmountsForOrders(tracked.env, orderIds);
    expect(paid.get("order-1")).toBe(4_000_000);
    expect(paid.get("order-2")).toBe(1_500_000);
    expect(tracked.log.queries.length).toBeLessThanOrEqual(2);
    expect(
      tracked.log.queries.every(
        (query) =>
          query.params <= 100 && /sum\s*\(\s*case\s+when/i.test(query.sql),
      ),
    ).toBe(true);
  });
});
