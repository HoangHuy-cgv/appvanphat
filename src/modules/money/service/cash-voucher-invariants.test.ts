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

import { hoChiMinhMonth } from "../../cash/public.ts";
import { closeBlowingMonth } from "./blowing-close.ts";
import { createCashRefund } from "./refunds.ts";
import {
  allocateVoucherToOrder,
  approveVoucher,
  cancelVoucher,
  createCashPaymentVoucher,
  createCashReceiptVoucher,
  getVoucher,
  unlinkVoucherLine,
} from "./vouchers.ts";

const SELLER = "employee-sales";
const CUSTOMER = "customer-1";
const ORDER_1 = "order-1";
const ORDER_2 = "order-2";
const SUPPLIER = "supplier-1";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function req(body?: unknown): Request {
  return new Request("http://local/api/money/vouchers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function answered(response: Response | Promise<Response>) {
  const resolved = await response;
  const data = (await resolved.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: resolved.status, ...(data as object) } as {
    status: number;
    error?: string;
    voucher?: {
      id: string;
      state: string;
      allocatedAmount: number;
      lines: { id: string }[];
    };
    close?: {
      month: string;
      revenue: number;
      cost: number;
      result: number;
      vpShare: number;
      tnShare: number;
    };
  };
}

async function nonCancelRefundTotal(env: Env): Promise<number> {
  const row = await env.DB.prepare(
    "select coalesce(sum(cvl.allocated_amount), 0) as total " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cv.kind = 'pay' and cv.category = 'customer_refund' and cv.state <> 'cancel'",
  ).first<{ total: number }>();
  return Number(row?.total ?? 0);
}

function supplierPaidTotal(db: DatabaseSync): number {
  const row = db
    .prepare(
      "select coalesce(sum(l.allocated_amount), 0) as total from cash_voucher_line l " +
        "join cash_voucher v on v.id = l.cash_voucher_id " +
        "where l.reference_type = 'purchase_order' and l.reference_id = 'po-1' and v.state <> 'cancel'",
    )
    .get() as { total: number };
  return Number(row.total);
}

describe("cash voucher invariants under concurrent operations", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-cash-invariants-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER}', 'DT-00001', 'Khach A', 'khach a', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, is_supplier, supplier_kind, payment_mode, status, created_at, updated_at) values ` +
        `('${SUPPLIER}', 'DT-00002', 'NCC Mang', 'ncc mang', 0, 1, 'material', 'postpaid', 'active', 1, 1)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('${ORDER_1}', 'DH-2611-001', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1), ` +
        `('${ORDER_2}', 'DH-2611-002', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1)`,
    );
    db.exec(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ` +
        `('user-accountant', 'Le Thi Ke Toan', 'accountant@x.invalid', 0, 0, 0)`,
    );
    db.exec(
      `insert into employee (id, code, name, phone, role, user_id, status, created_at) values ` +
        `('employee-accountant', 'NV-00003', 'Le Thi Ke Toan', '0901000002', 'accountant', 'user-accountant', 'active', 0)`,
    );
    db.exec(
      `insert into purchase_order (id, code, origin, supplier_id, unit, vat_rate, invoiced, invoice_number, created_by, created_at, updated_at) values ` +
        `('po-1', 'PO-2611-001', 'stock', '${SUPPLIER}', 'van_phat', 8, 1, 'HD-2611-001', 'employee-accountant', 1, 1)`,
    );
    db.exec(
      `insert into purchase_order_line (id, purchase_order_id, position, kind, material_id, name, unit, quantity_micros, unit_price, created_at, updated_at) values ` +
        `('pol-1', 'po-1', 1, 'plain_film', 'm1', 'PET 12', 'meter', 1000000000, 5000, 1, 1)`,
    );
  });

  it("lets exactly one of two concurrent approvals post an unapproved payment", async () => {
    signIn("accountant");
    const created = await answered(
      createCashPaymentVoucher(
        env,
        req({ category: "operations", account: "cash", amount: 250_000 }),
      ),
    );
    expect(created.status).toBe(201);
    const id = created.voucher!.id;

    signIn("director");
    const [first, second] = await Promise.all([
      answered(approveVoucher(env, req(), id)),
      answered(approveVoucher(env, req(), id)),
    ]);
    const wins = [first, second].filter((r) => r.status === 200);
    expect(wins).toHaveLength(1);
    expect([first, second].find((r) => r.status !== 200)?.error).toBe(
      "concurrent_edit",
    );

    signIn("accountant");
    const view = await answered(getVoucher(env, req(), id));
    expect(view.voucher?.state).toBe("posted");
    const posted = db
      .prepare(
        "select count(*) as n from change_log where entity_id = ? and field = 'state' and after = 'posted'",
      )
      .get(id) as { n: number };
    expect(posted.n).toBe(1);
  });

  it("lets exactly one of a concurrent approve and cancel win on an unapproved payment", async () => {
    signIn("accountant");
    const created = await answered(
      createCashPaymentVoucher(
        env,
        req({ category: "operations", account: "cash", amount: 250_000 }),
      ),
    );
    const id = created.voucher!.id;

    signIn("director");
    const [approved, cancelled] = await Promise.all([
      answered(approveVoucher(env, req(), id)),
      answered(cancelVoucher(env, req({ reason: "trung phieu" }), id)),
    ]);
    const wins = [approved, cancelled].filter((r) => r.status === 200);
    expect(wins).toHaveLength(1);
    expect([approved, cancelled].find((r) => r.status !== 200)?.error).toBe(
      "concurrent_edit",
    );

    signIn("accountant");
    const view = await answered(getVoucher(env, req(), id));
    expect(["posted", "cancel"]).toContain(view.voucher?.state);
  });

  it("keeps concurrent refunds within the overpaid credit", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 10_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);

    const [first, second] = await Promise.all([
      answered(
        createCashRefund(
          env,
          req({
            partnerId: CUSTOMER,
            orderId: ORDER_1,
            account: "cash",
            amount: 6_000_000,
          }),
        ),
      ),
      answered(
        createCashRefund(
          env,
          req({
            partnerId: CUSTOMER,
            orderId: ORDER_1,
            account: "cash",
            amount: 6_000_000,
          }),
        ),
      ),
    ]);
    expect(
      [first, second].filter((r) => r.status === 201).length,
    ).toBeLessThanOrEqual(1);
    expect(await nonCancelRefundTotal(env)).toBeLessThanOrEqual(10_000_000);
  });

  it("approves the second tranche while the credit still covers it", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 10_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);
    const first = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 6_000_000,
        }),
      ),
    );
    const second = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 4_000_000,
        }),
      ),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    signIn("director");
    const posted = await answered(
      approveVoucher(env, req(), first.voucher!.id),
    );
    expect(posted.status).toBe(200);
    const secondTranche = await answered(
      approveVoucher(env, req(), second.voucher!.id),
    );
    expect(secondTranche.status).toBe(200);
    expect(await nonCancelRefundTotal(env)).toBe(10_000_000);

    signIn("accountant");
    const pastCredit = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1,
        }),
      ),
    );
    expect(pastCredit.status).toBe(400);
    expect(pastCredit.error).toBe("over_refund_exceeds_credit");
  });

  it("lets a posted refund free its own amount for the next tranche", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 10_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);
    const first = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 6_000_000,
        }),
      ),
    );
    expect(first.status).toBe(201);

    signIn("director");
    expect(
      (await answered(approveVoucher(env, req(), first.voucher!.id))).status,
    ).toBe(200);

    signIn("accountant");
    const second = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 4_000_000,
        }),
      ),
    );
    expect(second.status).toBe(201);
    const over = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 5_000_000,
        }),
      ),
    );
    expect(over.status).toBe(400);
    expect(over.error).toBe("over_refund_exceeds_credit");

    signIn("director");
    expect(
      (await answered(approveVoucher(env, req(), second.voucher!.id))).status,
    ).toBe(200);
    expect(await nonCancelRefundTotal(env)).toBe(10_000_000);

    signIn("accountant");
    const drained = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1,
        }),
      ),
    );
    expect(drained.status).toBe(400);
    expect(drained.error).toBe("over_refund_exceeds_credit");
  });

  it("keeps concurrent second-tranche refunds within the remaining credit", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 10_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);
    const first = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 6_000_000,
        }),
      ),
    );
    expect(first.status).toBe(201);

    signIn("director");
    expect(
      (await answered(approveVoucher(env, req(), first.voucher!.id))).status,
    ).toBe(200);

    signIn("accountant");
    const [second, third] = await Promise.all([
      answered(
        createCashRefund(
          env,
          req({
            partnerId: CUSTOMER,
            orderId: ORDER_1,
            account: "cash",
            amount: 4_000_000,
          }),
        ),
      ),
      answered(
        createCashRefund(
          env,
          req({
            partnerId: CUSTOMER,
            orderId: ORDER_1,
            account: "cash",
            amount: 4_000_000,
          }),
        ),
      ),
    ]);
    expect(
      [second, third].filter((r) => r.status === 201).length,
    ).toBeLessThanOrEqual(1);
    expect(await nonCancelRefundTotal(env)).toBeLessThanOrEqual(10_000_000);
  });

  it("keeps concurrent allocations within the voucher amount", async () => {
    signIn("accountant");
    const receipt = await answered(
      createCashReceiptVoucher(
        env,
        req({ partnerId: CUSTOMER, account: "cash", amount: 10_000_000 }),
      ),
    );
    expect(receipt.voucher?.state).toBe("posted");
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_2}'`);

    const [first, second] = await Promise.all([
      answered(
        allocateVoucherToOrder(
          env,
          req({ orderId: ORDER_2, allocatedAmount: 6_000_000 }),
          receipt.voucher!.id,
        ),
      ),
      answered(
        allocateVoucherToOrder(
          env,
          req({ orderId: ORDER_2, allocatedAmount: 6_000_000 }),
          receipt.voucher!.id,
        ),
      ),
    ]);
    expect([first, second].filter((r) => r.status === 200)).toHaveLength(1);

    const view = await answered(getVoucher(env, req(), receipt.voucher!.id));
    expect(view.voucher?.allocatedAmount).toBeLessThanOrEqual(10_000_000);
  });

  it("lets exactly one of a receipt allocation and a refund reservation consume the same funds", async () => {
    signIn("accountant");
    const receipt = await answered(
      createCashReceiptVoucher(
        env,
        req({ partnerId: CUSTOMER, account: "cash", amount: 10_000_000 }),
      ),
    );
    expect(receipt.status).toBe(201);
    const id = receipt.voucher!.id;
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_2}'`);

    const [allocation, refund] = await Promise.all([
      answered(
        allocateVoucherToOrder(
          env,
          req({ orderId: ORDER_2, allocatedAmount: 6_000_000 }),
          id,
        ),
      ),
      answered(
        createCashRefund(
          env,
          req({
            partnerId: CUSTOMER,
            voucherId: id,
            account: "cash",
            amount: 6_000_000,
          }),
        ),
      ),
    ]);
    expect([allocation.status, refund.status].sort()).toEqual(
      allocation.status === 200 ? [200, 400] : [201, 400],
    );
    expect(allocation.status === 200 ? refund.error : allocation.error).toBe(
      allocation.status === 200
        ? "over_refund_exceeds_credit"
        : "allocation_exceeds_amount",
    );

    const view = await answered(getVoucher(env, req(), id));
    expect(view.voucher).toMatchObject({
      allocatedAmount: allocation.status === 200 ? 6_000_000 : 0,
      unallocatedAmount: 4_000_000,
    });
    expect(await nonCancelRefundTotal(env)).toBe(
      refund.status === 201 ? 6_000_000 : 0,
    );
  });

  it("keeps concurrent supplier allocations within the document payable", async () => {
    signIn("director");
    const payment = await answered(
      createCashPaymentVoucher(
        env,
        req({
          category: "supplier_payment",
          partnerId: SUPPLIER,
          account: "cash",
          amount: 10_000_000,
        }),
      ),
    );
    expect(payment.voucher?.state).toBe("posted");

    signIn("accountant");
    await Promise.all([
      answered(
        allocateVoucherToOrder(
          env,
          req({
            referenceType: "purchase_order",
            referenceId: "po-1",
            allocatedAmount: 4_000_000,
          }),
          payment.voucher!.id,
        ),
      ),
      answered(
        allocateVoucherToOrder(
          env,
          req({
            referenceType: "purchase_order",
            referenceId: "po-1",
            allocatedAmount: 4_000_000,
          }),
          payment.voucher!.id,
        ),
      ),
    ]);
    expect(supplierPaidTotal(db)).toBeLessThanOrEqual(5_400_000);
  });

  it("lets exactly one of two concurrent unlinks of the same line win", async () => {
    signIn("accountant");
    const receipt = await answered(
      createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 5_000_000,
        }),
      ),
    );
    const lineId = receipt.voucher!.lines[0]!.id;

    const [first, second] = await Promise.all([
      answered(unlinkVoucherLine(env, req({ reason: "sua" }), lineId)),
      answered(unlinkVoucherLine(env, req({ reason: "sua" }), lineId)),
    ]);
    expect([first, second].filter((r) => r.status === 200)).toHaveLength(1);
    expect([first, second].find((r) => r.status !== 200)?.status).toBe(404);
  });

  it("refuses to approve a blowing voucher after its month closed", async () => {
    const sept = Math.floor(Date.parse("2026-09-15T03:00:00.000Z") / 1000);
    db.exec(
      `insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) values ` +
        `('blowing-pending', 'PC-2609-901', 'pay', 'operations', 'cash', 'blowing_machine', 100000, 'unapproved', 'employee-accountant', ${sept}, ${sept})`,
    );
    db.exec(
      `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
        `('2026-09', 0, 0, 0, 0, 0, 'employee-accountant', ${sept})`,
    );

    signIn("director");
    const late = await answered(approveVoucher(env, req(), "blowing-pending"));
    expect(late.status).toBe(400);
    expect(late.error).toBe("settled_month_locked");
  });

  it("lets exactly one of two concurrent closes of the same month win", async () => {
    const oct = new Date("2026-10-05T03:00:00.000Z");
    signIn("accountant");
    const [first, second] = await Promise.all([
      answered(closeBlowingMonth(env, req({ month: "2026-08" }), oct)),
      answered(closeBlowingMonth(env, req({ month: "2026-08" }), oct)),
    ]);
    expect([first, second].filter((r) => r.status === 201)).toHaveLength(1);
    const loser = [first, second].find((r) => r.status !== 201);
    expect(loser?.error).toBe("already_settled");
  });

  it("closes the month with the same revenue and cost the board reports", async () => {
    const sept = new Date("2026-09-15T03:00:00.000Z");
    const oct = new Date("2026-10-05T03:00:00.000Z");
    db.exec(
      `insert into blowing_film_sale (id, code, buyer, partner_id, material_id, quantity_micros, quantity_unit, unit, unit_price, subtotal, vat_rate, vat_amount, total, state, created_by, created_at, updated_at) values ` +
        `('sale-odd', 'BM-2609-090', 'van_phat', null, 'film-1', 1000000, 'kg', 'blowing_machine', 100, 100, 8, 8, 108, 'posted', 'employee-accountant', ${Math.floor(sept.getTime() / 1000)}, ${Math.floor(sept.getTime() / 1000)})`,
    );
    signIn("accountant");
    const cost = await answered(
      createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "blowing_machine",
          amount: 7,
        }),
        sept,
      ),
    );
    expect(cost.status).toBe(201);
    signIn("director");
    expect(
      (await answered(approveVoucher(env, req(), cost.voucher!.id, sept)))
        .status,
    ).toBe(200);

    signIn("accountant");
    const closed = await answered(
      closeBlowingMonth(env, req({ month: "2026-09" }), oct),
    );
    expect(closed.status).toBe(201);
    expect(closed.close).toMatchObject({
      month: "2026-09",
      revenue: 100,
      cost: 7,
      result: 93,
      vpShare: 47,
      tnShare: 46,
    });
  });

  it("computes the ICT close month in SQL exactly like the app", async () => {
    const stamps = [
      "2026-08-31T16:59:59Z",
      "2026-08-31T17:00:00Z",
      "2026-08-31T17:00:01Z",
      "2026-09-30T16:59:59Z",
      "2026-09-30T17:00:00Z",
      "2026-10-01T02:00:00Z",
      "2026-12-31T17:00:00Z",
      "2027-01-01T16:59:59Z",
    ];
    for (const iso of stamps) {
      const sec = Math.floor(Date.parse(iso) / 1000);
      const row = await env.DB.prepare(
        "select strftime('%Y-%m', datetime(?, 'unixepoch', '+7 hours')) as month",
      )
        .bind(sec)
        .first<{ month: string }>();
      expect(row?.month).toBe(hoChiMinhMonth(new Date(sec * 1000)));
    }
  });

  async function overpayOrderOneForDirector(): Promise<void> {
    signIn("accountant");
    const receipt = await answered(
      createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 10_000_000,
        }),
      ),
    );
    expect(receipt.status).toBe(201);
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);
  }

  function directorRefund(amount: number, target = { orderId: ORDER_1 }) {
    signIn("director");
    return answered(
      createCashRefund(
        env,
        req({ partnerId: CUSTOMER, account: "cash", amount, ...target }),
      ),
    );
  }

  it("lets a director directly refund more than half the credit in one posting", async () => {
    await overpayOrderOneForDirector();
    const refund = await directorRefund(7_000_000);
    expect(refund.status).toBe(201);
    expect(refund.voucher?.state).toBe("posted");
    expect(await nonCancelRefundTotal(env)).toBe(7_000_000);
  });

  it("lets a director directly refund the full credit in one posting", async () => {
    await overpayOrderOneForDirector();
    const refund = await directorRefund(10_000_000);
    expect(refund.status).toBe(201);
    expect(refund.voucher?.state).toBe("posted");
    expect(await nonCancelRefundTotal(env)).toBe(10_000_000);
  });

  it("lets a director refund in tranches that sum to the credit, then refuses the next dong", async () => {
    await overpayOrderOneForDirector();
    const first = await directorRefund(7_000_000);
    expect(first.status).toBe(201);
    const second = await directorRefund(3_000_000);
    expect(second.status).toBe(201);
    expect(await nonCancelRefundTotal(env)).toBe(10_000_000);
    const over = await directorRefund(1);
    expect(over.status).toBe(400);
    expect(over.error).toBe("over_refund_exceeds_credit");
  });

  it("refuses a director direct refund past the credit and leaves no voucher behind", async () => {
    await overpayOrderOneForDirector();
    const before = db
      .prepare("select count(*) as n from cash_voucher")
      .get() as { n: number };
    const over = await directorRefund(10_000_001);
    expect(over.status).toBe(400);
    expect(over.error).toBe("over_refund_exceeds_credit");
    const after = db
      .prepare("select count(*) as n from cash_voucher")
      .get() as { n: number };
    expect(Number(after.n)).toBe(Number(before.n));
  });

  it("lets a director directly refund a whole unallocated receipt", async () => {
    signIn("accountant");
    const receipt = await answered(
      createCashReceiptVoucher(
        env,
        req({ partnerId: CUSTOMER, account: "cash", amount: 10_000_000 }),
      ),
    );
    expect(receipt.status).toBe(201);
    const id = receipt.voucher!.id;
    signIn("director");
    const refund = await answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          voucherId: id,
          account: "cash",
          amount: 10_000_000,
        }),
      ),
    );
    expect(refund.status).toBe(201);
    expect(refund.voucher?.state).toBe("posted");
  });

  it("keeps two concurrent director direct refunds within the credit", async () => {
    await overpayOrderOneForDirector();
    const [first, second] = await Promise.all([
      directorRefund(7_000_000),
      directorRefund(7_000_000),
    ]);
    expect(
      [first, second].filter((r) => r.status === 201).length,
    ).toBeLessThanOrEqual(1);
    const loser = [first, second].find((r) => r.status !== 201);
    if (loser) expect(loser.error).toBe("over_refund_exceeds_credit");
    expect(await nonCancelRefundTotal(env)).toBeLessThanOrEqual(10_000_000);
  });

  it("keeps a director direct refund racing a staff draft within the credit", async () => {
    await overpayOrderOneForDirector();
    signIn("accountant");
    const staffDraft = answered(
      createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 7_000_000,
        }),
      ),
    );
    const [director, staff] = await Promise.all([
      directorRefund(7_000_000),
      staffDraft,
    ]);
    expect(
      [director, staff].filter((r) => r.status === 201).length,
    ).toBeLessThanOrEqual(1);
    expect(await nonCancelRefundTotal(env)).toBeLessThanOrEqual(10_000_000);
  });
});
