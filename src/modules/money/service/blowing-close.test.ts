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

import { blowingBoard } from "./blowing.ts";
import { closeBlowingMonth, readBlowingClose } from "./blowing-close.ts";
import {
  approveVoucher,
  allocateVoucherToOrder,
  cancelVoucher,
  createCashReceiptVoucher,
  unlinkVoucherLine,
} from "./vouchers.ts";

const SELLER = "employee-sales";
const CUSTOMER = "customer-1";
const ORDER_1 = "order-1";

const NOW = new Date("2026-11-11T03:00:00.000Z");
const SEPT = new Date("2026-09-15T03:00:00.000Z");
const SEPT_EPOCH = Math.floor(Date.parse("2026-09-20T03:00:00.000Z") / 1000);

type CloseBody = {
  month: string;
  revenue: number;
  cost: number;
  result: number;
  vpShare: number;
  tnShare: number;
  closedBy: string;
  closedAt: string;
};

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function postClose(body: unknown): Request {
  return new Request("http://local/api/money/blowing/close", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function getClose(month: string | null): Request {
  const url =
    month === null
      ? "http://local/api/money/blowing/close"
      : `http://local/api/money/blowing/close?month=${month}`;
  return new Request(url, { method: "GET" });
}

function voucherReq(body?: unknown, method = "POST"): Request {
  return new Request("http://local/api/money/vouchers", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function readClose(response: Response) {
  const data = (await response.json().catch(() => ({}))) as {
    close?: CloseBody;
    error?: string;
  };
  return { status: response.status, ...data };
}

async function readVoucher(response: Response) {
  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    voucher?: { id: string; state: string; lines: { id: string }[] };
  };
  return { status: response.status, ...data };
}

function voucherCount(db: DatabaseSync): number {
  const row = db
    .prepare("select count(*) as total from cash_voucher")
    .get() as {
    total: number;
  };
  return Number(row.total);
}

function seedSaleTotal(db: DatabaseSync, subtotal: number): void {
  const vat = Math.round((subtotal * 8) / 100);
  db.prepare(
    "update blowing_film_sale set quantity_micros = 1000000, unit_price = ?, subtotal = ?, vat_amount = ?, total = ? where id = 'sale-1'",
  ).run(subtotal, subtotal, vat, subtotal + vat);
}

function seedCost(
  db: DatabaseSync,
  amount: number,
  id: string,
  code: string,
): void {
  db.prepare(
    "insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) values " +
      "(?, ?, 'pay', 'operations', 'cash', 'blowing_machine', ?, 'posted', 'employee-accountant', ?, ?)",
  ).run(id, code, amount, SEPT_EPOCH, SEPT_EPOCH);
}

describe("blowing month close", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-close-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER}', 'DT-00001', 'Khach A', 'khach a', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('${ORDER_1}', 'DH-2609-001', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1)`,
    );
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('film-1', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into blowing_film_sale (id, code, buyer, partner_id, material_id, quantity_micros, quantity_unit, unit, unit_price, subtotal, vat_rate, vat_amount, total, state, created_by, created_at, updated_at) values ` +
        `('sale-1', 'BM-2609-001', 'van_phat', null, 'film-1', 3000000000, 'kg', 'blowing_machine', 30000, 90000000, 8, 7200000, 97200000, 'posted', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH})`,
    );
  });

  it("profit 90.000.000 stores the split, creates no voucher, and leaves the fund unchanged", async () => {
    signIn("accountant");
    const seeded = await readVoucher(
      await createCashReceiptVoucher(
        env,
        voucherReq({
          category: "other",
          account: "cash",
          amount: 1_000_000,
          unit: "blowing_machine",
        }),
        SEPT,
      ),
    );
    expect(seeded.status).toBe(201);
    const fundBefore = (await blowingBoard(env)).fund;
    const rowsBefore = voucherCount(db);

    const closed = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({
      month: "2026-09",
      revenue: 90_000_000,
      cost: 0,
      result: 90_000_000,
      vpShare: 45_000_000,
      tnShare: 45_000_000,
      closedBy: "employee-accountant",
    });
    expect(Number.isNaN(Date.parse(closed.close?.closedAt ?? ""))).toBe(false);

    expect((await blowingBoard(env)).fund).toBe(fundBefore);
    expect(voucherCount(db)).toBe(rowsBefore);

    const fetched = await readClose(
      await readBlowingClose(env, getClose("2026-09")),
    );
    expect(fetched.status).toBe(200);
    expect(fetched.close).toEqual(closed.close);
  });

  it("profit 90.000.001 gives Van Phat the odd dong", async () => {
    signIn("accountant");
    seedSaleTotal(db, 90_000_001);
    const closed = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_001, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({
      result: 90_000_001,
      vpShare: 45_000_001,
      tnShare: 45_000_000,
    });
  });

  it("loss 80.000.000 stores negative shares", async () => {
    signIn("accountant");
    db.exec("delete from blowing_film_sale");
    seedCost(db, 80_000_000, "cost-80m", "PC-2609-920");
    const closed = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 0, cost: 80_000_000 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({
      result: -80_000_000,
      vpShare: -40_000_000,
      tnShare: -40_000_000,
    });
  });

  it("loss 80.000.001 gives Van Phat the odd dong", async () => {
    signIn("accountant");
    db.exec("delete from blowing_film_sale");
    seedCost(db, 80_000_001, "cost-80m-odd", "PC-2609-921");
    const closed = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 0, cost: 80_000_001 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({
      result: -80_000_001,
      vpShare: -40_000_001,
      tnShare: -40_000_000,
    });
  });

  it("result 0 still writes the close row and locks the month", async () => {
    signIn("accountant");
    db.exec(
      `insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) values ` +
        `('cost-1', 'PC-2609-900', 'pay', 'operations', 'cash', 'blowing_machine', 90000000, 'posted', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH})`,
    );
    const closed = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 3_000_000, cost: 3_000_000 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({ result: 0, vpShare: 0, tnShare: 0 });

    const created = await readVoucher(
      await createCashReceiptVoucher(
        env,
        voucherReq({
          category: "other",
          account: "cash",
          amount: 10_000,
          unit: "blowing_machine",
        }),
        SEPT,
      ),
    );
    expect(created.status).toBe(400);
    expect(created.error).toBe("settled_month_locked");
  });

  it("the second close refuses already_settled", async () => {
    signIn("accountant");
    const first = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(first.status).toBe(201);
    const second = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 1, cost: 0 }),
        NOW,
      ),
    );
    expect(second.status).toBe(400);
    expect(second.error).toBe("already_settled");
  });

  it("the current month and malformed month refuse invalid_month while typed totals are ignored", async () => {
    signIn("accountant");
    for (const month of [
      "2026-11",
      "2026-12",
      "2026-13",
      "sep-2026",
      "0000-01",
      "",
    ]) {
      const refused = await readClose(
        await closeBlowingMonth(
          env,
          postClose({ month, revenue: 1, cost: 0 }),
          NOW,
        ),
      );
      expect(refused.status).toBe(400);
      expect(refused.error).toBe("invalid_month");
    }
    const ignored = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: -1, cost: "not-a-number" }),
        NOW,
      ),
    );
    expect(ignored.status).toBe(201);
    expect(ignored.close).toMatchObject({ revenue: 90_000_000, cost: 0 });

    const missing = await readClose(
      await readBlowingClose(env, getClose(null)),
    );
    expect(missing.status).toBe(400);
    expect(missing.error).toBe("invalid_month");
    const stored = await readClose(
      await readBlowingClose(env, getClose("2026-09")),
    );
    expect(stored.status).toBe(200);
    expect(stored.close).toEqual(ignored.close);
    const unclosed = await readClose(
      await readBlowingClose(env, getClose("2026-08")),
    );
    expect(unclosed.status).toBe(404);
    expect(unclosed.error).toBe("month_not_closed");
  });

  it("a draft blowing voucher in the month refuses draft_voucher_exists", async () => {
    signIn("accountant");
    db.exec(
      `insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) values ` +
        `('draft-1', 'PC-2609-901', 'pay', 'other', 'cash', 'blowing_machine', 500_000, 'draft', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH})`,
    );
    const refused = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("draft_voucher_exists");
  });

  it("create, post, cancel, and unlink in the closed month refuse settled_month_locked", async () => {
    signIn("accountant");
    const posted = await readVoucher(
      await createCashReceiptVoucher(
        env,
        voucherReq({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 4_000_000,
          unit: "blowing_machine",
        }),
        SEPT,
      ),
    );
    expect(posted.status).toBe(201);
    const voucherId = posted.voucher?.id ?? "";

    const closed = await readClose(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);

    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) values ` +
        `('draft-9', 'PT-2609-902', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'blowing_machine', 2_000_000, 'draft', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH})`,
    );

    const created = await readVoucher(
      await createCashReceiptVoucher(
        env,
        voucherReq({
          category: "other",
          account: "cash",
          amount: 10_000,
          unit: "blowing_machine",
        }),
        SEPT,
      ),
    );
    expect(created.status).toBe(400);
    expect(created.error).toBe("settled_month_locked");

    const approved = await readVoucher(
      await approveVoucher(env, voucherReq(), "draft-9", SEPT),
    );
    expect(approved.status).toBe(400);
    expect(approved.error).toBe("settled_month_locked");

    const cancelled = await readVoucher(
      await cancelVoucher(
        env,
        voucherReq({ reason: "sai thang" }),
        voucherId,
        SEPT,
      ),
    );
    expect(cancelled.status).toBe(400);
    expect(cancelled.error).toBe("settled_month_locked");

    const line = db
      .prepare("select id from cash_voucher_line where cash_voucher_id = ?")
      .get(voucherId) as { id: string };
    const unlinked = await readVoucher(
      await unlinkVoucherLine(
        env,
        voucherReq({ reason: "sai thang" }),
        line.id,
      ),
    );
    expect(unlinked.status).toBe(400);
    expect(unlinked.error).toBe("settled_month_locked");

    const stored = db
      .prepare("select state from cash_voucher where id = ?")
      .get(voucherId) as {
      state: string;
    };
    expect(stored.state).toBe("posted");
    const remaining = db
      .prepare(
        "select count(*) as total from cash_voucher_line where cash_voucher_id = ?",
      )
      .get(voucherId) as { total: number };
    expect(Number(remaining.total)).toBe(1);
  });

  it("costs exactly the four separate expense vouchers and excludes cancelled, other-unit, and settlement payments", async () => {
    signIn("accountant");
    db.exec(
      `insert into cash_voucher (id, code, kind, category, employee_id, account, unit, amount, state, settlement_month, note, created_by, created_at, updated_at) values ` +
        `('expense-plastic', 'PC-2609-910', 'pay', 'raw_material_purchase', null, 'cash', 'blowing_machine', 200000, 'posted', null, 'Chi nhựa Máy thổi', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH}), ` +
        `('expense-electricity', 'PC-2609-911', 'pay', 'operations', null, 'cash', 'blowing_machine', 100000, 'posted', null, 'Chi điện Máy thổi', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH}), ` +
        `('expense-water', 'PC-2609-912', 'pay', 'operations', null, 'cash', 'blowing_machine', 50000, 'posted', null, 'Chi nước Máy thổi', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH}), ` +
        `('expense-salary', 'PC-2609-913', 'pay', 'salary', 'employee-salary', 'cash', 'blowing_machine', 300000, 'posted', null, 'Chi lương Máy thổi', 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH}), ` +
        `('expense-cancel', 'PC-2609-914', 'pay', 'operations', null, 'cash', 'blowing_machine', 999, 'cancel', null, null, 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH}), ` +
        `('expense-vp', 'PC-2609-915', 'pay', 'operations', null, 'cash', 'van_phat', 999, 'posted', null, null, 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH}), ` +
        `('expense-settlement', 'PC-2609-916', 'pay', 'other', null, 'cash', 'blowing_machine', 999, 'posted', '2026-09', null, 'employee-accountant', ${SEPT_EPOCH}, ${SEPT_EPOCH})`,
    );
    const closed = await readClose(
      await closeBlowingMonth(env, postClose({ month: "2026-09" }), NOW),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({
      revenue: 90_000_000,
      cost: 650_000,
      result: 89_350_000,
    });
    expect(
      db
        .prepare(
          "select count(*) as total from cash_voucher where id like 'expense-%' and state = 'posted' and unit = 'blowing_machine' and settlement_month is null",
        )
        .get(),
    ).toEqual({ total: 4 });
  });

  it("allocation on a posted blowing voucher refuses settled_month_locked", async () => {
    signIn("accountant");
    const posted = await readVoucher(
      await createCashReceiptVoucher(
        env,
        voucherReq({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 4_000_000,
          unit: "blowing_machine",
        }),
        SEPT,
      ),
    );
    expect(posted.status).toBe(201);
    const voucherId = posted.voucher?.id ?? "";
    expect(
      (
        await readClose(
          await closeBlowingMonth(env, postClose({ month: "2026-09" }), NOW),
        )
      ).status,
    ).toBe(201);
    const allocated = await readVoucher(
      await allocateVoucherToOrder(
        env,
        voucherReq({ orderId: ORDER_1, allocatedAmount: 1_000_000 }),
        voucherId,
      ),
    );
    expect(allocated).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      db
        .prepare(
          "select count(*) as total from cash_voucher_line where cash_voucher_id = ?",
        )
        .get(voucherId),
    ).toEqual({ total: 1 });
  });

  it("closes a month with no source documents as zero", async () => {
    signIn("accountant");
    db.exec("delete from blowing_film_sale");
    const closed = await readClose(
      await closeBlowingMonth(env, postClose({ month: "2026-09" }), NOW),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({
      revenue: 0,
      cost: 0,
      result: 0,
      vpShare: 0,
      tnShare: 0,
    });
  });
});
