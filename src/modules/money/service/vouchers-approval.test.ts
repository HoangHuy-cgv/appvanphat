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
  return {
    ...actual,
    sessionFor: async () => holders.session,
  };
});

import type { MoneyBoard } from "../../cash/public.ts";
import { closeBlowingMonth } from "./blowing-close.ts";
import { moneyBoard } from "./board.ts";
import { remainingRefundCredit } from "./vouchers.ts";
import {
  approveVoucher,
  cancelVoucher,
  createCashPaymentVoucher,
} from "./vouchers.ts";

const CUSTOMER = "customer-1";
const ORDER_1 = "order-1";
const SEPTEMBER = new Date("2026-09-15T03:00:00.000Z");
const OCTOBER = new Date("2026-10-05T03:00:00.000Z");

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function req(body?: unknown, method = "POST"): Request {
  return new Request("http://local/api/money/vouchers", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function readJson(response: Response) {
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...(data as object) } as {
    status: number;
    error?: string;
    voucher?: { id: string; code: string; state: string; amount: number };
  };
}

async function boardTotal(env: Env): Promise<number> {
  const body = (await (
    await moneyBoard(env, new Request("http://local/api/money/board"))
  ).json()) as MoneyBoard;
  return body.accounts.total;
}

describe("PC approval gate (Chờ duyệt)", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-pc-approval-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER}', 'DT-00001', 'Khach A', 'khach a', 1, 'prepaid', 'employee-sales', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('${ORDER_1}', 'DH-2611-001', '${CUSTOMER}', 'prepaid', 8, 'sale', 1, 1)`,
    );
  });

  it("lands an accountant PC unapproved with no totals moved, while a director PC posts at once", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 250_000,
        }),
      ),
    );
    expect(created.status).toBe(201);
    expect(created.voucher?.code).toMatch(/^PC-/);
    expect(created.voucher?.state).toBe("unapproved");
    expect(await boardTotal(env)).toBe(0);

    signIn("director");
    const direct = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 100_000,
        }),
      ),
    );
    expect(direct.status).toBe(201);
    expect(direct.voucher?.state).toBe("posted");
    expect(await boardTotal(env)).toBe(-100_000);
  });

  it("keeps an unapproved PC immutable on allocate and unlink", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 250_000,
        }),
      ),
    );
    const id = created.voucher!.id;

    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) ` +
        `values ('direct-line', '${id}', 'sales_order', '${ORDER_1}', 250000, 1, 1)`,
    );
    const { allocateVoucherToOrder, unlinkVoucherLine } =
      await import("./vouchers.ts");
    const allocated = await readJson(
      await allocateVoucherToOrder(env, req({}), id),
    );
    expect(allocated.status).toBe(400);
    expect(allocated.error).toBe("invalid_voucher_state");
    const unlinked = await readJson(
      await unlinkVoucherLine(env, req({ reason: "sua" }), "direct-line"),
    );
    expect(unlinked.status).toBe(400);
    expect(unlinked.error).toBe("invalid_voucher_state");
  });

  it("blocks the blowing month close while an unapproved blowing PC exists", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "blowing_machine",
          amount: 50_000,
        }),
        SEPTEMBER,
      ),
    );
    expect(created.voucher?.state).toBe("unapproved");

    const blocked = (await (
      await closeBlowingMonth(env, req({ month: "2026-09" }), OCTOBER)
    ).json()) as { error?: string };
    expect(blocked.error).toBe("draft_voucher_exists");

    signIn("director");
    const approved = await readJson(
      await approveVoucher(env, req(), created.voucher!.id, OCTOBER),
    );
    expect(approved.status).toBe(200);
    expect(approved.voucher?.state).toBe("posted");
    const closed = (await (
      await closeBlowingMonth(env, req({ month: "2026-09" }), OCTOBER)
    ).json()) as { close?: { month: string } };
    expect(closed.close?.month).toBe("2026-09");
  });

  it("refuses accountant and self approval, then posts on director approval and moves totals", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 250_000,
        }),
      ),
    );
    const id = created.voucher!.id;

    const byAccountant = await readJson(await approveVoucher(env, req(), id));
    expect(byAccountant.status).toBe(403);

    signIn("director", "employee-accountant");
    const selfApproved = await readJson(await approveVoucher(env, req(), id));
    expect(selfApproved.status).toBe(400);
    expect(selfApproved.error).toBe("voucher_self_approval");

    signIn("director");
    const approved = await readJson(await approveVoucher(env, req(), id));
    expect(approved.status).toBe(200);
    expect(approved.voucher?.state).toBe("posted");
    expect(await boardTotal(env)).toBe(-250_000);
  });

  it("lets only the director cancel an unapproved PC, with a required reason", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 250_000,
        }),
      ),
    );
    const id = created.voucher!.id;

    const byAccountant = await readJson(
      await cancelVoucher(env, req({ reason: "sai" }), id),
    );
    expect(byAccountant.status).toBe(403);

    signIn("director");
    const noReason = await readJson(await cancelVoucher(env, req({}), id));
    expect(noReason.status).toBe(400);
    expect(noReason.error).toBe("missing_reason");

    const cancelled = await readJson(
      await cancelVoucher(env, req({ reason: "chi sai" }), id),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.voucher?.state).toBe("cancel");
    expect(await boardTotal(env)).toBe(0);
  });

  it("counts an unapproved customer refund against the available refund credit", async () => {
    signIn("accountant");
    const receipt = await readJson(
      await (
        await import("./vouchers.ts")
      ).createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "sacom",
          amount: 1_000_000,
        }),
      ),
    );
    expect(receipt.voucher?.state).toBe("posted");

    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('refund-waiting', 'PC-2611-090', 'pay', 'customer_refund', '${CUSTOMER}', 'sacom', 'van_phat', 400000, 'unapproved', 'employee-accountant', 2, 2), ` +
        `('refund-gone', 'PC-2611-091', 'pay', 'customer_refund', '${CUSTOMER}', 'sacom', 'van_phat', 100000, 'cancel', 'employee-accountant', 3, 3); ` +
        `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) ` +
        `values ('refund-line', 'refund-waiting', 'sales_order', '${ORDER_1}', 400000, 2, 2), ` +
        `('refund-line-gone', 'refund-gone', 'sales_order', '${ORDER_1}', 100000, 3, 3);`,
    );
    const credit = await remainingRefundCredit(env, CUSTOMER, {
      referenceType: "sales_order",
      referenceId: ORDER_1,
    });
    expect(credit).toBe(600_000);
  });
});
