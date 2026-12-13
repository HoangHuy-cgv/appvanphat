import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return { ...actual, sessionFor: async () => holders.session };
});

import {
  approveToolCharge,
  cancelToolCharge,
  createToolCharge,
  updateToolCharge,
} from "./tool-charges.ts";
import { loadOrderView } from "./orders.ts";

const NOW = new Date("2026-09-15T03:00:00.000Z");
const ORDER = "order-1";
const CUSTOMER = "customer-1";
const TOOL = "tool-1";
const LINE = "line-1";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${employeeId}`, phone: null, name: employeeId },
    role,
    employeeId,
  };
}

function request(body: unknown = {}, method = "POST"): Request {
  return new Request("http://local/api/sales/orders/order-1/tool-charges", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function answered(
  response: Response,
): Promise<Record<string, unknown> & { status: number; error?: string }> {
  return {
    status: response.status,
    ...((await response.json().catch(() => ({}))) as Record<string, unknown>),
  };
}

let env: Env;
let db: DatabaseSync;

function seedOrder(): void {
  db.exec(
    `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
      `('${CUSTOMER}', 'DT-00001', 'An Nhien', 'an nhien', 1, 'postpaid', 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into print_tool (id, code, partner_id, product, location, created_at, updated_at) values ` +
      `('${TOOL}', 'TR-0001', '${CUSTOMER}', 'Tui An Nhien', 'vanphat', 1, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, invoiced, cylinder_quantity, cylinder_unit_price, plate_fee, created_at, updated_at) values ` +
      `('${ORDER}', 'DH-2611-001', '${CUSTOMER}', 'postpaid', 8, 'sale', 0, 0, 0, 0, 1, 1)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
      `('${LINE}', '${ORDER}', 'product-1', 'Tui An Nhien', 'laminated_pouch', 'rotogravure', 1000000000, 5000, '{}', 1, 1)`,
  );
}

function markDelivered(): void {
  db.exec(
    `insert into delivery (id, code, sales_order_id, state, is_return, created_by, created_at, updated_at) values ` +
      `('delivery-1', 'PX-2609-001', '${ORDER}', 'delivery_draft', 0, 'accountant', 1, 1)`,
  );
  db.exec(
    `insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) values ` +
      `('delivery-line-1', 'delivery-1', '${LINE}', 'product-1', 1000000000, 5000, 1)`,
  );
  db.exec(
    `update delivery set state = 'delivery_done' where id = 'delivery-1'`,
  );
}

function markPaid(amount: number): void {
  db.exec(
    `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values ` +
      `('pt-1', 'PT-2609-001', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'van_phat', ${amount}, 'posted', 'director', 'director', 1, 1, 1)`,
  );
  db.exec(
    `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
      `('cvl-1', 'pt-1', 'sales_order', '${ORDER}', ${amount}, 1, 1)`,
  );
}

function closeMonth(month: string): void {
  db.exec(
    `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
      `('${month}', 0, 0, 0, 0, 0, 'director', 1)`,
  );
}

async function amountToCollect(): Promise<number> {
  const view = await loadOrderView(env, ORDER);
  if (view === null) throw new Error("order view missing");
  return view.amountToCollect;
}

async function createCharge(
  amount = 1_000_000,
): Promise<Record<string, unknown> & { status: number; error?: string }> {
  return answered(
    await createToolCharge(
      env,
      request({ amount, printToolId: TOOL, note: "Trục mới phát sinh" }),
      ORDER,
      NOW,
    ),
  );
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-tool-charge-"));
  db.exec("pragma foreign_keys = on");
  seedOrder();
  signIn("accountant");
});

describe("post-sale tool charge service", () => {
  it("keeps a draft out of money and lets a different approver add it to the order and receivable", async () => {
    const created = await createCharge();
    expect(created.status).toBe(201);
    expect((created.charge as { code: string }).code).toMatch(/^TC-\d{4}-001$/);
    expect(created.charge).toMatchObject({
      amount: 1_000_000,
      vatRate: 8,
      vatAmount: 80_000,
      total: 1_080_000,
      state: "draft",
      chargeMonth: "2026-09",
    });

    expect(await amountToCollect()).toBe(5_400_000);

    const self = await answered(
      await approveToolCharge(
        env,
        request(),
        ORDER,
        String((created.charge as { id: string }).id),
        NOW,
      ),
    );
    expect(self).toMatchObject({ status: 400, error: "self_approval" });

    signIn("director");
    const approved = await answered(
      await approveToolCharge(
        env,
        request(),
        ORDER,
        String((created.charge as { id: string }).id),
        NOW,
      ),
    );
    expect(approved.status).toBe(200);
    expect(approved.charge).toMatchObject({
      state: "approved",
      approvedBy: "employee-director",
    });

    const view = await loadOrderView(env, ORDER);
    expect(view?.toolChargeAmount).toBe(1_000_000);
    expect(view?.amountToCollect).toBe(6_480_000);
    expect(view?.orderReceivable).toBe(6_480_000);
    expect(view?.completed).toBe(false);
  });

  it("refuses every write after approval and names a missing charge", async () => {
    const created = await createCharge();
    const chargeId = String((created.charge as { id: string }).id);
    signIn("director");
    expect(
      (
        await answered(
          await approveToolCharge(env, request(), ORDER, chargeId, NOW),
        )
      ).status,
    ).toBe(200);

    expect(
      await answered(
        await updateToolCharge(
          env,
          request({ amount: 2_000_000 }, "PATCH"),
          ORDER,
          chargeId,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "invalid_tool_charge_state" });
    expect(
      await answered(
        await cancelToolCharge(
          env,
          request({ reason: "Sai giá" }),
          ORDER,
          chargeId,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "invalid_tool_charge_state" });
    expect(
      await answered(
        await approveToolCharge(env, request(), ORDER, chargeId, NOW),
      ),
    ).toMatchObject({ status: 400, error: "invalid_tool_charge_state" });
    expect(
      await answered(
        await cancelToolCharge(
          env,
          request({ reason: "Sai giá" }),
          ORDER,
          "missing",
          NOW,
        ),
      ),
    ).toMatchObject({ status: 404, error: "tool_charge_not_found" });
  });

  it("cancels only a draft, with a reason", async () => {
    const created = await createCharge();
    const chargeId = String((created.charge as { id: string }).id);
    expect(
      await answered(
        await cancelToolCharge(
          env,
          request({ reason: "" }),
          ORDER,
          chargeId,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "missing_reason" });

    const cancelled = await answered(
      await cancelToolCharge(
        env,
        request({ reason: "Khách đổi trục" }),
        ORDER,
        chargeId,
        NOW,
      ),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.charge).toMatchObject({ state: "cancel" });
    expect(await amountToCollect()).toBe(5_400_000);
  });

  it("refuses a settled charge month for create, approve, and cancel", async () => {
    closeMonth("2026-09");
    expect(await createCharge()).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });

    db.exec("delete from blowing_month_close");
    const created = await createCharge();
    const chargeId = String((created.charge as { id: string }).id);
    closeMonth("2026-09");

    signIn("director");
    expect(
      await answered(
        await approveToolCharge(env, request(), ORDER, chargeId, NOW),
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await answered(
        await cancelToolCharge(
          env,
          request({ reason: "Sai" }),
          ORDER,
          chargeId,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
  });

  it("refuses create and approve once the order is completed", async () => {
    const created = await createCharge();
    const firstId = String((created.charge as { id: string }).id);
    signIn("director");
    expect(
      (
        await answered(
          await approveToolCharge(env, request(), ORDER, firstId, NOW),
        )
      ).status,
    ).toBe(200);

    signIn("accountant");
    const second = await createCharge(250_000);
    expect(second.status).toBe(201);
    const secondId = String((second.charge as { id: string }).id);

    markDelivered();
    markPaid(6_480_000);
    const completed = await loadOrderView(env, ORDER);
    expect(completed?.completed).toBe(true);

    signIn("director");
    expect(
      await answered(
        await approveToolCharge(env, request(), ORDER, secondId, NOW),
      ),
    ).toMatchObject({ status: 400, error: "invalid_order_state" });
    expect(await createCharge()).toMatchObject({
      status: 400,
      error: "invalid_order_state",
    });
  });

  it("refuses a draft order and a missing print tool", async () => {
    db.exec(`update sales_order set state = 'draft' where id = '${ORDER}'`);
    expect(await createCharge()).toMatchObject({
      status: 400,
      error: "invalid_order_state",
    });

    db.exec(`update sales_order set state = 'sale' where id = '${ORDER}'`);
    expect(
      await answered(
        await createToolCharge(
          env,
          request({ amount: 1_000, printToolId: "missing" }),
          ORDER,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "invalid_tool_charge" });
    expect(await createCharge(0)).toMatchObject({
      status: 400,
      error: "invalid_tool_charge",
    });
  });
});

describe("optimistic locking on tool charge edits", () => {
  function storedUpdatedAt(chargeId: string): string {
    const row = db
      .prepare(
        "select updated_at as updatedAt from sales_tool_charge where id = ?",
      )
      .get(chargeId) as {
      updatedAt: number;
    };
    return new Date(row.updatedAt * 1000).toISOString();
  }

  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    const created = await createCharge();
    expect(created.status).toBe(201);
    const chargeId = String((created.charge as { id: string }).id);
    const fresh = storedUpdatedAt(chargeId);

    signIn("accountant");
    const saved = await answered(
      await updateToolCharge(
        env,
        request({ amount: 2_000_000, updatedAt: fresh }, "PATCH"),
        ORDER,
        chargeId,
        NOW,
      ),
    );
    expect(saved.status).toBe(200);

    db.prepare("update sales_tool_charge set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      chargeId,
    );
    const stale = await answered(
      await updateToolCharge(
        env,
        request({ amount: 3_000_000, updatedAt: fresh }, "PATCH"),
        ORDER,
        chargeId,
        NOW,
      ),
    );
    expect(stale).toMatchObject({ status: 409, error: "concurrent_edit" });

    const legacy = await answered(
      await updateToolCharge(
        env,
        request({ amount: 4_000_000 }, "PATCH"),
        ORDER,
        chargeId,
        NOW,
      ),
    );
    expect(legacy.status).toBe(200);
  });
});
