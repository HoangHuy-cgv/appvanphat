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

import {
  listOrderVouchers,
  listUnallocatedCustomerReceipts,
  applyDraftVoucherEdit,
  hoChiMinhMonth,
  parsePageQuery,
  readPaidAmountsForOrders,
} from "../../cash/public.ts";
import { createCashRefund, listRefundTargets } from "./refunds.ts";
import {
  allocateVoucherToOrder,
  approveVoucher,
  cancelVoucher,
  createCashPaymentVoucher,
  createCashReceiptVoucher,
  getVoucher,
  listVoucherPage,
  listVouchersRoute,
  unlinkVoucherLine,
  updateDraftVoucher,
} from "./vouchers.ts";

const SELLER = "employee-sales";
const OTHER_SELLER = "employee-sales-2";
const CUSTOMER = "customer-1";
const OTHER_CUSTOMER = "customer-2";
const ORDER_1 = "order-1";
const ORDER_2 = "order-2";
const ORDER_CANCEL = "order-cancel";
const INERT_SUPPLIER = "supplier-inactive";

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
    voucher?: {
      id: string;
      code: string;
      state: string;
      category: string;
      partnerId: string | null;
      partnerName: string | null;
      partnerLegalName: string | null;
      employeeId: string | null;
      employeeName: string | null;
      createdByName: string | null;
      postedByName: string | null;
      amount: number;
      allocatedAmount: number;
      unallocatedAmount: number;
      history: {
        actorId: string;
        field: string;
        before: string | null;
        after: string | null;
        reason: string | null;
      }[];
      lines: {
        id: string;
        referenceId: string;
        referenceCode: string | null;
        allocatedAmount: number;
      }[];
    };
  };
}

describe("money voucher service (Stage 3 PT receipts & allocations)", () => {
  let db: DatabaseSync;
  let env: Env;

  function insertInactiveSupplier(): void {
    db.exec(
      "insert into partner (id, code, name, name_key, is_customer, is_supplier, supplier_kind, payment_mode, status, created_at, updated_at) " +
        `values ('${INERT_SUPPLIER}', 'DT-00011', 'NCC Nghi', 'ncc nghi', 0, 1, 'material', 'postpaid', 'inactive', 1, 1)`,
    );
  }

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER}', 'DT-00001', 'Khach A', 'khach a', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1), ` +
        `('${OTHER_CUSTOMER}', 'DT-00002', 'Khach B', 'khach b', 1, 'prepaid', '${OTHER_SELLER}', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('${ORDER_1}', 'DH-2611-001', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1), ` +
        `('${ORDER_2}', 'DH-2611-002', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1), ` +
        `('${ORDER_CANCEL}', 'DH-2611-003', '${CUSTOMER}', 'prepaid', 8, 'cancel', 1, 1)`,
    );
    db.exec(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ` +
        `('user-accountant', 'Le Thi Ke Toan', 'accountant@x.invalid', 0, 0, 0), ` +
        `('user-payee', 'Tran Van Nhan Vien', 'payee@x.invalid', 0, 0, 0)`,
    );
    db.exec(
      `insert into employee (id, code, name, phone, role, user_id, status, created_at) values ` +
        `('employee-accountant', 'NV-00003', 'Le Thi Ke Toan', '0901000002', 'accountant', 'user-accountant', 'active', 0), ` +
        `('employee-payee', 'NV-00010', 'Tran Van Nhan Vien', '0901000010', 'sales', 'user-payee', 'active', 0)`,
    );
  });

  it("lets sales draft a PT receipt on own order without counting as paid until accountant approves", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "sacom",
          amount: 5_000_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);
    expect(drafted.voucher?.code).toMatch(/^PT-\d{4}-\d{3}$/);
    expect(drafted.voucher?.state).toBe("draft");

    const paidDraft = await readPaidAmountsForOrders(env, [ORDER_1]);
    expect(paidDraft.get(ORDER_1) ?? 0).toBe(0);
    expect((await listOrderVouchers(env, ORDER_1)).length).toBe(1);

    const salesApprove = await readJson(
      await approveVoucher(env, req(), drafted.voucher!.id),
    );
    expect(salesApprove.status).toBe(403);

    signIn("accountant");
    const approved = await readJson(
      await approveVoucher(env, req(), drafted.voucher!.id),
    );
    expect(approved.status).toBe(200);
    expect(approved.voucher?.state).toBe("posted");
    const paidAfter = await readPaidAmountsForOrders(env, [ORDER_1]);
    expect(paidAfter.get(ORDER_1)).toBe(5_000_000);
  });

  it("lets sales cancel only own draft PT and blocks sales from cancelling posted PT", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 2_000_000,
        }),
      ),
    );
    const otherSalesCancel = (() => {
      signIn("sales", OTHER_SELLER);
      return cancelVoucher(env, req(), drafted.voucher!.id);
    })();
    expect((await readJson(await otherSalesCancel)).status).toBe(403);

    signIn("sales", SELLER);
    const cancelled = await readJson(
      await cancelVoucher(env, req(), drafted.voucher!.id),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.voucher?.state).toBe("cancel");
  });

  it("refuses approving a draft PT whose target order was subsequently cancelled", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "acb",
          amount: 1_000_000,
        }),
      ),
    );
    db.exec(`update sales_order set state = 'cancel' where id = '${ORDER_1}'`);

    signIn("accountant");
    const approved = await readJson(
      await approveVoucher(env, req(), drafted.voucher!.id),
    );
    expect(approved.status).toBe(400);
    expect(approved.error).toBe("invalid_order_state");
  });

  it("allows accountant to unlink and reallocate unallocated advance between customer orders", async () => {
    signIn("accountant");
    const posted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          account: "vietcom",
          amount: 10_000_000,
          allocations: [
            {
              referenceType: "sales_order",
              referenceId: ORDER_1,
              allocatedAmount: 6_000_000,
            },
          ],
        }),
      ),
    );
    expect(posted.status).toBe(201);
    expect(posted.voucher?.state).toBe("posted");
    expect(posted.voucher?.unallocatedAmount).toBe(4_000_000);
    expect((await listUnallocatedCustomerReceipts(env, CUSTOMER)).length).toBe(
      1,
    );

    const allocated = await readJson(
      await allocateVoucherToOrder(
        env,
        req({ orderId: ORDER_2, allocatedAmount: 4_000_000 }),
        posted.voucher!.id,
      ),
    );
    expect(allocated.status).toBe(200);
    expect(allocated.voucher?.unallocatedAmount).toBe(0);

    const line1 = allocated.voucher!.lines.find(
      (line) => line.referenceId === ORDER_1,
    )!;
    const noReason = await readJson(
      await unlinkVoucherLine(env, req({}), line1.id),
    );
    expect(noReason.status).toBe(400);
    expect(noReason.error).toBe("missing_reason");

    const unlinked = await readJson(
      await unlinkVoucherLine(
        env,
        req({ reason: "chuyen sang don khac" }),
        line1.id,
      ),
    );
    expect(unlinked.status).toBe(200);
    expect(unlinked.voucher?.unallocatedAmount).toBe(6_000_000);
    const paid = await readPaidAmountsForOrders(env, [ORDER_1, ORDER_2]);
    expect(paid.get(ORDER_1) ?? 0).toBe(0);
    expect(paid.get(ORDER_2)).toBe(4_000_000);
  });

  it("blocks workshop_manager and out-of-book sales from money routes", async () => {
    signIn("workshop_manager");
    expect(
      (
        await readJson(
          await createCashReceiptVoucher(
            env,
            req({
              partnerId: CUSTOMER,
              orderId: ORDER_1,
              account: "cash",
              amount: 1_000_000,
            }),
          ),
        )
      ).status,
    ).toBe(403);

    signIn("sales", SELLER);
    expect(
      (
        await readJson(
          await createCashReceiptVoucher(
            env,
            req({
              partnerId: OTHER_CUSTOMER,
              orderId: ORDER_1,
              account: "cash",
              amount: 1_000_000,
            }),
          ),
        )
      ).status,
    ).toBe(403);
  });

  it("creates a scrap sale receipt with no partner and no allocation", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          category: "scrap_sale",
          account: "cash",
          amount: 1_000_000,
          note: "Bán phế liệu",
        }),
      ),
    );
    expect(created.status).toBe(201);
    expect(created.voucher?.category).toBe("scrap_sale");
    expect(created.voucher?.partnerId).toBeNull();
    expect(created.voucher?.state).toBe("posted");
    expect(created.voucher?.lines).toEqual([]);

    signIn("sales", SELLER);
    expect(
      (
        await readJson(
          await createCashReceiptVoucher(
            env,
            req({ category: "scrap_sale", account: "cash", amount: 1_000_000 }),
          ),
        )
      ).status,
    ).toBe(403);

    signIn("accountant");
    const withPartner = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          category: "scrap_sale",
          partnerId: CUSTOMER,
          account: "cash",
          amount: 1_000_000,
        }),
      ),
    );
    expect(withPartner.status).toBe(400);
    expect(withPartner.error).toBe("invalid_partner");
  });

  it("creates a Thu khác receipt with an optional partner and never allocates", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashReceiptVoucher(
        env,
        req({ category: "other", account: "cash", amount: 200_000 }),
      ),
    );
    expect(created.status).toBe(201);
    expect(created.voucher?.category).toBe("other");
    expect(created.voucher?.partnerId).toBeNull();
    expect(created.voucher?.lines).toEqual([]);

    signIn("sales", SELLER);
    expect(
      (
        await readJson(
          await createCashReceiptVoucher(
            env,
            req({ category: "other", account: "cash", amount: 1 }),
          ),
        )
      ).status,
    ).toBe(403);
  });

  it("creates every new receipt category with its own party rule", async () => {
    signIn("accountant");
    const receipt = async (body: Record<string, unknown>) =>
      readJson(
        await createCashReceiptVoucher(
          env,
          req({ account: "cash", amount: 100_000, ...body }),
        ),
      );

    const advance = await receipt({
      category: "advance_return",
      employeeId: "employee-payee",
    });
    expect(advance.status).toBe(201);
    expect(advance.voucher?.category).toBe("advance_return");
    expect(advance.voucher?.employeeName).toBe("Tran Van Nhan Vien");
    expect(advance.voucher?.partnerId).toBeNull();
    expect(
      (await receipt({ category: "advance_return" })).voucher?.employeeId,
    ).toBeNull();
    expect(
      (await receipt({ category: "advance_return", partnerId: CUSTOMER }))
        .error,
    ).toBe("invalid_partner");
    expect(
      (await receipt({ category: "advance_return", employeeId: "nobody" }))
        .error,
    ).toBe("invalid_employee");

    const interest = await receipt({
      category: "bank_interest",
      account: "vietcom",
    });
    expect(interest.status).toBe(201);
    expect(interest.voucher?.state).toBe("posted");
    expect(
      (await receipt({ category: "bank_interest", partnerId: CUSTOMER })).error,
    ).toBe("invalid_partner");
    expect(
      (await receipt({ category: "scrap_sale", employeeId: "employee-payee" }))
        .error,
    ).toBe("invalid_employee");
    expect((await receipt({ category: "salary" })).error).toBe(
      "invalid_category",
    );
    expect(
      (await receipt({ partnerId: CUSTOMER, employeeId: "employee-payee" }))
        .error,
    ).toBe("invalid_employee");

    signIn("sales", SELLER);
    expect((await receipt({ category: "bank_interest" })).status).toBe(403);
  });

  it("records a supplier cash refund as NCC hoàn tiền with the supplier required", async () => {
    db.exec(
      "insert into partner (id, code, name, name_key, is_customer, is_supplier, supplier_kind, payment_mode, status, created_at, updated_at) " +
        "values ('supplier-1', 'DT-00009', 'NCC A', 'ncc a', 0, 1, 'material', 'postpaid', 'active', 1, 1)",
    );
    signIn("accountant");
    const receipt = async (body: Record<string, unknown>) =>
      readJson(
        await createCashReceiptVoucher(
          env,
          req({
            account: "cash",
            amount: 100_000,
            category: "supplier_refund",
            ...body,
          }),
        ),
      );

    const refund = await receipt({ partnerId: "supplier-1" });
    expect(refund.status).toBe(201);
    expect(refund.voucher?.category).toBe("supplier_refund");
    expect(refund.voucher?.partnerId).toBe("supplier-1");
    expect(refund.voucher?.state).toBe("posted");
    expect(refund.voucher?.lines).toEqual([]);
    expect((await receipt({})).error).toBe("invalid_partner");
    expect((await receipt({ partnerId: CUSTOMER })).error).toBe(
      "invalid_partner",
    );
    expect(
      (await receipt({ partnerId: "supplier-1", employeeId: "employee-payee" }))
        .error,
    ).toBe("invalid_employee");

    signIn("sales", SELLER);
    expect((await receipt({ partnerId: "supplier-1" })).status).toBe(403);
  });

  it("refuses an inactive supplier on a supplier payment", async () => {
    insertInactiveSupplier();
    signIn("accountant");

    const payment = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "supplier_payment",
          partnerId: INERT_SUPPLIER,
          account: "cash",
          amount: 100_000,
        }),
      ),
    );
    expect(payment.status).toBe(400);
    expect(payment.error).toBe("invalid_partner");
  });

  it("refuses an inactive supplier on a supplier refund and an optional partner payment", async () => {
    insertInactiveSupplier();
    signIn("accountant");

    const refund = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          category: "supplier_refund",
          partnerId: INERT_SUPPLIER,
          account: "cash",
          amount: 100_000,
        }),
      ),
    );
    expect(refund.status).toBe(400);
    expect(refund.error).toBe("invalid_partner");

    const optional = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          partnerId: INERT_SUPPLIER,
          account: "cash",
          amount: 100_000,
        }),
      ),
    );
    expect(optional.status).toBe(400);
    expect(optional.error).toBe("invalid_partner");
  });

  it("refuses to post a draft refund after the customer was deactivated", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 5_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);
    const refund = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 500_000,
        }),
      ),
    );
    expect(refund.status).toBe(201);
    expect(refund.voucher?.state).toBe("draft");
    db.exec(`update partner set status = 'inactive' where id = '${CUSTOMER}'`);

    signIn("director");
    const approved = await readJson(
      await approveVoucher(env, req(), refund.voucher!.id),
    );
    expect(approved.status).toBe(400);
    expect(approved.error).toBe("invalid_partner");
  });

  it("refuses allocations and customer refunds on a dual-role partner supplier_refund receipt", async () => {
    const dualPartner = "dual-partner-1";
    const dualOrder = "order-dual-1";
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, supplier_kind, status, created_at, updated_at) values ` +
        `('${dualPartner}', 'DT-00010', 'Doi Tac Hai Vai', 'doi tac hai vai', 1, 'postpaid', '${SELLER}', 1, 'material', 'active', 1, 1)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('${dualOrder}', 'DH-2611-010', '${dualPartner}', 'postpaid', 8, 'sale', 1, 1)`,
    );

    signIn("accountant");
    const withAlloc = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          category: "supplier_refund",
          partnerId: dualPartner,
          account: "cash",
          amount: 500_000,
          allocations: [
            {
              referenceType: "sales_order",
              referenceId: dualOrder,
              allocatedAmount: 500_000,
            },
          ],
        }),
      ),
    );
    expect(withAlloc.status).toBe(400);
    expect(withAlloc.error).toBe("invalid_allocation");

    const supplierRefund = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          category: "supplier_refund",
          partnerId: dualPartner,
          account: "cash",
          amount: 500_000,
        }),
      ),
    );
    expect(supplierRefund.status).toBe(201);
    expect(supplierRefund.voucher?.state).toBe("posted");

    const allocated = await readJson(
      await allocateVoucherToOrder(
        env,
        req({ orderId: dualOrder, allocatedAmount: 200_000 }),
        supplierRefund.voucher!.id,
      ),
    );
    expect(allocated.status).toBe(400);
    expect(allocated.error).toBe("invalid_voucher_state");

    const refundAttempt = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: dualPartner,
          voucherId: supplierRefund.voucher!.id,
          account: "cash",
          amount: 200_000,
        }),
      ),
    );
    expect(refundAttempt.status).toBe(400);
    expect(refundAttempt.error).toBe("invalid_allocation");

    expect(await listUnallocatedCustomerReceipts(env, dualPartner)).toEqual([]);
    expect(await listRefundTargets(env, dualPartner)).toEqual([]);
    expect(
      (await readPaidAmountsForOrders(env, [dualOrder])).get(dualOrder) ?? 0,
    ).toBe(0);
  });

  it("reads a voucher detail with the referenced order code", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          account: "cash",
          amount: 5_000_000,
          allocations: [
            {
              referenceType: "sales_order",
              referenceId: ORDER_1,
              allocatedAmount: 5_000_000,
            },
          ],
        }),
      ),
    );
    const detail = await readJson(
      await getVoucher(env, req(undefined, "GET"), created.voucher!.id),
    );
    expect(detail.status).toBe(200);
    expect(detail.voucher?.lines[0]?.referenceCode).toBe("DH-2611-001");
    expect(detail.voucher?.partnerName).toBe("Khach A");
  });

  it("names the employee, creator and poster from their employee ids", async () => {
    signIn("accountant");
    const receipt = await readJson(
      await createCashReceiptVoucher(
        env,
        req({ partnerId: CUSTOMER, account: "cash", amount: 2_000_000 }),
      ),
    );
    expect(receipt.status).toBe(201);
    expect(receipt.voucher?.createdByName).toBe("Le Thi Ke Toan");
    if (receipt.voucher?.state === "posted") {
      expect(receipt.voucher.postedByName).toBe("Le Thi Ke Toan");
    }

    const salary = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "salary",
          employeeId: "employee-payee",
          account: "cash",
          unit: "van_phat",
          amount: 5_000_000,
        }),
      ),
    );
    expect(salary.status).toBe(201);
    expect(salary.voucher?.employeeName).toBe("Tran Van Nhan Vien");
    expect(salary.voucher?.createdByName).toBe("Le Thi Ke Toan");
  });

  it("paginates the ledger history", async () => {
    signIn("accountant");
    for (const amount of [1_000_000, 2_000_000, 3_000_000]) {
      const created = await readJson(
        await createCashReceiptVoucher(
          env,
          req({ partnerId: CUSTOMER, account: "cash", amount }),
        ),
      );
      expect(created.status).toBe(201);
    }
    const page = await listVoucherPage(
      env,
      "receive",
      "all",
      "",
      parsePageQuery(new URLSearchParams("page=1&limit=2")),
    );
    expect(page.total).toBe(3);
    expect(page.rows).toHaveLength(2);
    expect(page.pages).toBe(2);
  });

  it("carries the partner legal name on the detail", async () => {
    db.exec(
      `update partner set full_name = 'Công ty TNHH Khách A' where id = '${CUSTOMER}'`,
    );
    signIn("accountant");
    const receipt = await readJson(
      await createCashReceiptVoucher(
        env,
        req({ partnerId: CUSTOMER, account: "cash", amount: 5_000_000 }),
      ),
    );
    const detail = await readJson(
      await getVoucher(env, req(undefined, "GET"), receipt.voucher!.id),
    );
    expect(detail.voucher?.partnerLegalName).toBe("Công ty TNHH Khách A");

    const scrap = await readJson(
      await createCashReceiptVoucher(
        env,
        req({ category: "scrap_sale", account: "cash", amount: 1_000_000 }),
      ),
    );
    const scrapDetail = await readJson(
      await getVoucher(env, req(undefined, "GET"), scrap.voucher!.id),
    );
    expect(scrapDetail.voucher?.partnerLegalName).toBeNull();
  });

  it("filters the ledger by time span before paginating", async () => {
    signIn("accountant");
    for (const amount of [1_000_000, 2_000_000, 3_000_000, 4_000_000]) {
      const created = await readJson(
        await createCashReceiptVoucher(
          env,
          req({ partnerId: CUSTOMER, account: "cash", amount }),
        ),
      );
      expect(created.status).toBe(201);
    }
    const stamps: [number, string][] = [
      [1_000_000, "2026-11-11T05:00:00Z"],
      [2_000_000, "2026-11-11T05:00:00Z"],
      [3_000_000, "2026-11-08T05:00:00Z"],
      [4_000_000, "2026-10-01T05:00:00Z"],
    ];
    for (const [amount, iso] of stamps) {
      db.exec(
        `update cash_voucher set created_at = ${Math.floor(Date.parse(iso) / 1000)} where amount = ${amount}`,
      );
    }
    const now = new Date("2026-11-11T05:00:00Z");
    const firstPage = parsePageQuery(new URLSearchParams("page=1&limit=20"));
    const totals: Record<string, number> = {};
    for (const span of ["today", "week", "month", "all"] as const) {
      const page = await listVoucherPage(
        env,
        "receive",
        "all",
        "",
        firstPage,
        span,
        now,
      );
      totals[span] = page.total;
    }
    expect(totals).toEqual({ today: 2, week: 3, month: 3, all: 4 });

    const weekPage1 = await listVoucherPage(
      env,
      "receive",
      "all",
      "",
      parsePageQuery(new URLSearchParams("page=1&limit=2")),
      "week",
      now,
    );
    expect(weekPage1.total).toBe(3);
    expect(weekPage1.rows).toHaveLength(2);
    expect(weekPage1.pages).toBe(2);

    const weekPage2 = await listVoucherPage(
      env,
      "receive",
      "all",
      "",
      parsePageQuery(new URLSearchParams("page=2&limit=2")),
      "week",
      now,
    );
    expect(weekPage2.rows).toHaveLength(1);
  });

  it("refuses an unknown ledger span on the route", async () => {
    signIn("accountant");
    const refused = await readJson(
      await listVouchersRoute(
        env,
        new Request("http://local/api/money/ledger?kind=receive&span=year", {
          method: "GET",
        }),
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("invalid_span");
  });

  it("refuses blowing payment and refund creates in a settled month", async () => {
    signIn("accountant");
    const receipt = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          account: "cash",
          unit: "blowing_machine",
          amount: 5_000_000,
        }),
      ),
    );
    expect(receipt.status).toBe(201);
    const month = hoChiMinhMonth(new Date());
    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        `('${month}', 0, 0, 0, 0, 0, 'employee-director', ${Math.floor(Date.now() / 1000)})`,
    );
    const before = db
      .prepare("select count(*) as total from cash_voucher")
      .get();

    const payment = await readJson(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "blowing_machine",
          amount: 100_000,
        }),
      ),
    );
    expect(payment).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const refund = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          voucherId: receipt.voucher!.id,
          account: "cash",
          unit: "blowing_machine",
          amount: 100_000,
        }),
      ),
    );
    expect(refund).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      db.prepare("select count(*) as total from cash_voucher").get(),
    ).toEqual(before);
  });

  it("lists an overpaid order and an unallocated receipt as refund targets", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 5_000_000,
      }),
    );
    await createCashReceiptVoucher(
      env,
      req({ partnerId: CUSTOMER, account: "cash", amount: 2_000_000 }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);

    const targets = await listRefundTargets(env, CUSTOMER);
    const orderTarget = targets.find((target) => target.kind === "order");
    const receiptTarget = targets.find((target) => target.kind === "receipt");
    expect(orderTarget).toMatchObject({
      code: "DH-2611-001",
      credit: 5_000_000,
    });
    expect(receiptTarget).toMatchObject({ credit: 2_000_000 });
    expect(receiptTarget?.code).toMatch(/^PT-/);
  });

  it("refunds an overpaid order and refuses a refund past the credit", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 5_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);

    const refund = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 5_000_000,
        }),
      ),
    );
    expect(refund.status).toBe(201);
    expect(refund.voucher?.category).toBe("customer_refund");
    expect(refund.voucher?.state).toBe("draft");
    expect(refund.voucher?.lines[0]?.referenceCode).toBe("DH-2611-001");

    signIn("director");
    const posted = await readJson(
      await approveVoucher(env, req(), refund.voucher!.id),
    );
    expect(posted.status).toBe(200);
    expect(
      (await readPaidAmountsForOrders(env, [ORDER_1])).get(ORDER_1) ?? 0,
    ).toBe(0);

    signIn("accountant");
    const over = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1,
        }),
      ),
    );
    expect(over.status).toBe(400);
    expect(over.error).toBe("over_refund_exceeds_credit");
  });

  it("refuses the second refund draft while the first one reserves the credit", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 5_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);

    const first = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 3_000_000,
        }),
      ),
    );
    const second = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 3_000_000,
        }),
      ),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(400);
    expect(second.error).toBe("over_refund_exceeds_credit");
    expect((await readPaidAmountsForOrders(env, [ORDER_1])).get(ORDER_1)).toBe(
      5_000_000,
    );

    signIn("director");
    expect(
      (await readJson(await approveVoucher(env, req(), first.voucher!.id)))
        .status,
    ).toBe(200);
    expect((await readPaidAmountsForOrders(env, [ORDER_1])).get(ORDER_1)).toBe(
      2_000_000,
    );
  });

  it("refuses a zero and a fractional receipt amount as invalid_voucher_amount", async () => {
    signIn("accountant");
    for (const amount of [0, 1.5]) {
      const refused = await readJson(
        await createCashReceiptVoucher(
          env,
          req({ partnerId: CUSTOMER, account: "cash", amount }),
        ),
      );
      expect(refused.status).toBe(400);
      expect(refused.error).toBe("invalid_voucher_amount");
    }
    const count = db
      .prepare("select count(*) as n from cash_voucher")
      .get() as { n: number };
    expect(Number(count.n)).toBe(0);
  });

  it("refuses an allocation above the receipt amount on create", async () => {
    signIn("accountant");
    const overAllocated = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          account: "cash",
          amount: 1_000_000,
          allocations: [
            {
              referenceType: "sales_order",
              referenceId: ORDER_1,
              allocatedAmount: 1_500_000,
            },
          ],
        }),
      ),
    );
    expect(overAllocated.status).toBe(400);
    expect(overAllocated.error).toBe("allocation_exceeds_amount");
    const afterRefusal = db
      .prepare("select count(*) as n from cash_voucher")
      .get() as { n: number };
    expect(Number(afterRefusal.n)).toBe(0);
  });

  it("lets only a director approve a customer refund draft", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 5_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);
    const refund = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 5_000_000,
        }),
      ),
    );
    expect(refund.status).toBe(201);
    expect(refund.voucher?.state).toBe("draft");

    signIn("accountant");
    const accountantPost = await readJson(
      await approveVoucher(env, req(), refund.voucher!.id),
    );
    expect(accountantPost.status).toBe(403);
    expect(accountantPost.error).toBe("no_permission_refund");
    const stored = db
      .prepare("select state from cash_voucher where id = ?")
      .get(refund.voucher!.id) as { state: string };
    expect(stored.state).toBe("draft");

    signIn("director");
    const directorPost = await readJson(
      await approveVoucher(env, req(), refund.voucher!.id),
    );
    expect(directorPost.status).toBe(200);
    expect(directorPost.voucher?.state).toBe("posted");
  });

  it("refuses a refund that names neither an order nor a receipt", async () => {
    signIn("accountant");
    const refused = await readJson(
      await createCashRefund(
        env,
        req({ partnerId: CUSTOMER, account: "cash", amount: 1_000_000 }),
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("refund_target_missing");
    const count = db
      .prepare(
        "select count(*) as n from cash_voucher where category = 'customer_refund'",
      )
      .get() as { n: number };
    expect(Number(count.n)).toBe(0);
  });

  it("creates every manual payment category and refuses a party the category does not take", async () => {
    signIn("accountant");
    const pay = async (body: Record<string, unknown>) =>
      readJson(
        await createCashPaymentVoucher(
          env,
          req({ account: "cash", amount: 100_000, ...body }),
        ),
      );

    for (const category of [
      "raw_material_purchase",
      "tools_purchase",
      "machinery_purchase",
      "operations",
      "logistics",
      "office_expense",
      "other",
    ]) {
      const withPartner = await pay({ category, partnerId: CUSTOMER });
      expect(withPartner.status).toBe(201);
      expect(withPartner.voucher?.category).toBe(category);
      expect(withPartner.voucher?.partnerId).toBe(CUSTOMER);
      expect((await pay({ category })).status).toBe(201);
      expect(
        (await pay({ category, employeeId: "employee-payee" })).error,
      ).toBe("invalid_employee");
    }
    for (const category of [
      "tax_payment",
      "social_insurance",
      "loan_interest",
    ]) {
      const created = await pay({ category });
      expect(created.status).toBe(201);
      expect(created.voucher?.partnerId).toBeNull();
      expect(created.voucher?.employeeId).toBeNull();
      expect((await pay({ category, partnerId: CUSTOMER })).error).toBe(
        "invalid_partner",
      );
      expect(
        (await pay({ category, employeeId: "employee-payee" })).error,
      ).toBe("invalid_employee");
    }

    const advance = await pay({
      category: "staff_advance",
      employeeId: "employee-payee",
    });
    expect(advance.status).toBe(201);
    expect(advance.voucher?.employeeName).toBe("Tran Van Nhan Vien");
    expect(
      (await pay({ category: "staff_advance" })).voucher?.employeeId,
    ).toBeNull();
    expect(
      (await pay({ category: "staff_advance", partnerId: CUSTOMER })).error,
    ).toBe("invalid_partner");

    expect((await pay({ category: "salary" })).error).toBe("invalid_employee");
    expect(
      (
        await pay({
          category: "salary",
          employeeId: "employee-payee",
          partnerId: CUSTOMER,
        })
      ).error,
    ).toBe("invalid_partner");
    expect(
      (await pay({ category: "supplier_payment", partnerId: CUSTOMER })).error,
    ).toBe("invalid_partner");
    expect((await pay({ category: "supplier_payment" })).error).toBe(
      "invalid_partner",
    );
    expect((await pay({ category: "bank_interest" })).error).toBe(
      "invalid_category",
    );
    expect((await pay({ category: "cash_transfer" })).error).toBe(
      "invalid_category",
    );
  });

  it("creates a Chi khác payment and keeps the refund category on its own flow", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashPaymentVoucher(
        env,
        req({ category: "other", account: "cash", amount: 100_000 }),
      ),
    );
    expect(created.status).toBe(201);
    expect(created.voucher?.category).toBe("other");
    expect(created.voucher?.state).toBe("unapproved");

    signIn("director");
    const approved = await readJson(
      await approveVoucher(env, req(), created.voucher!.id),
    );
    expect(approved.status).toBe(200);
    expect(approved.voucher?.state).toBe("posted");

    const refund = await readJson(
      await createCashPaymentVoucher(
        env,
        req({ category: "customer_refund", account: "cash", amount: 100_000 }),
      ),
    );
    expect(refund.status).toBe(400);
    expect(refund.error).toBe("invalid_category");

    signIn("sales", SELLER);
    expect(
      (
        await readJson(
          await createCashPaymentVoucher(
            env,
            req({ category: "other", account: "cash", amount: 1 }),
          ),
        )
      ).status,
    ).toBe(403);
  });
  it("refuses an account outside the supported set and writes no voucher", async () => {
    signIn("accountant");
    const before = (
      db.prepare("select count(*) as total from cash_voucher").get() as {
        total: number;
      }
    ).total;
    const refused = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "bogus",
          amount: 5_000_000,
        }),
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("invalid_account");
    const after = (
      db.prepare("select count(*) as total from cash_voucher").get() as {
        total: number;
      }
    ).total;
    expect(after).toBe(before);
  });

  it("refuses a voucher list whose kind is neither receive nor pay", async () => {
    signIn("accountant");
    const refused = await listVouchersRoute(
      env,
      new Request("http://local/api/money/vouchers?kind=bogus"),
    );
    const body = (await refused.json()) as { error?: string };
    expect(refused.status).toBe(400);
    expect(body.error).toBe("invalid_kind");
  });

  it("refuses to read a voucher id that names no voucher", async () => {
    signIn("accountant");
    const refused = await readJson(
      await getVoucher(env, req(undefined, "GET"), "voucher-missing"),
    );
    expect(refused.status).toBe(404);
    expect(refused.error).toBe("voucher_not_found");
  });

  it("refuses a direct money cancel of a scrap-sale PT with scrap_sale_linked", async () => {
    signIn("accountant");
    const created = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          category: "scrap_sale",
          account: "cash",
          unit: "van_phat",
          amount: 100000,
        }),
      ),
    );
    expect(created.status).toBe(201);
    expect(created.voucher?.state).toBe("posted");
    const direct = await readJson(
      await cancelVoucher(
        env,
        req({ reason: "huy truc tiep" }),
        created.voucher!.id,
      ),
    );
    expect(direct).toMatchObject({ status: 400, error: "scrap_sale_linked" });
  });
});

describe("draft voucher edits (PATCH /api/money/vouchers/:id)", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-draft-edit-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER}', 'DT-00001', 'Khach A', 'khach a', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1), ` +
        `('${OTHER_CUSTOMER}', 'DT-00002', 'Khach B', 'khach b', 1, 'prepaid', '${OTHER_SELLER}', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('${ORDER_1}', 'DH-2611-001', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1), ` +
        `('${ORDER_2}', 'DH-2611-002', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1)`,
    );
  });

  it("lets sales edit own draft PT amount, allocation and note, staying draft with per-field change log", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1_000_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);
    expect(drafted.voucher?.state).toBe("draft");
    const code = drafted.voucher!.code;

    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req(
          {
            amount: 1_200_000,
            note: "thu them",
            allocations: [
              {
                referenceType: "sales_order",
                referenceId: ORDER_1,
                allocatedAmount: 1_200_000,
              },
            ],
          },
          "PATCH",
        ),
        drafted.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);
    expect(edited.voucher?.state).toBe("draft");
    expect(edited.voucher?.code).toBe(code);
    expect(edited.voucher?.amount).toBe(1_200_000);
    expect(edited.voucher?.allocatedAmount).toBe(1_200_000);
    const fields = (edited.voucher?.history ?? []).map((entry) => entry.field);
    expect(fields).toContain("amount");
    expect(fields).toContain("note");
    expect(fields).toContain("allocation");

    signIn("accountant");
    const posted = await readJson(
      await approveVoucher(env, req(), drafted.voucher!.id),
    );
    expect(posted.status).toBe(200);
  });

  it("refuses another sales rep, a unit switch away from van_phat, and production_manager", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1_000_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);

    signIn("sales", OTHER_SELLER);
    const foreign = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 1_200_000 }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(foreign.status).toBe(403);

    signIn("sales", SELLER);
    const switched = await readJson(
      await updateDraftVoucher(
        env,
        req({ unit: "blowing_machine" }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(switched.status).toBe(403);

    signIn("workshop_manager");
    const refused = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 1_200_000 }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(refused.status).toBe(403);
  });

  it("lets accountant edit a sales-created draft, then refuses edits once posted, unapproved, or cancelled", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 5_000_000,
        }),
      ),
    );
    expect(drafted.voucher?.state).toBe("draft");

    signIn("accountant");
    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 6_000_000 }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);
    expect(edited.voucher?.amount).toBe(6_000_000);

    const posted = await readJson(
      await approveVoucher(env, req(), drafted.voucher!.id),
    );
    expect(posted.status).toBe(200);
    const postedRefused = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 7_000_000 }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(postedRefused).toMatchObject({
      status: 400,
      error: "voucher_not_editable",
    });

    const payment = await readJson(
      await createCashPaymentVoucher(
        env,
        req({ category: "operations", account: "cash", amount: 250_000 }),
      ),
    );
    expect(payment.voucher?.state).toBe("unapproved");
    const unapprovedRefused = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 300_000 }, "PATCH"),
        payment.voucher!.id,
      ),
    );
    expect(unapprovedRefused).toMatchObject({
      status: 400,
      error: "voucher_not_editable",
    });

    signIn("director");
    const cancelled = await readJson(
      await cancelVoucher(
        env,
        req({ reason: "huy vi nham" }),
        payment.voucher!.id,
      ),
    );
    expect(cancelled.voucher?.state).toBe("cancel");
    const cancelledRefused = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 300_000 }, "PATCH"),
        payment.voucher!.id,
      ),
    );
    expect(cancelledRefused).toMatchObject({
      status: 400,
      error: "voucher_not_editable",
    });
  });

  it("rejects stale updatedAt with concurrent_edit and accepts a fresh token", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1_000_000,
        }),
      ),
    );
    const row = db
      .prepare("select updated_at as updatedAt from cash_voucher where id = ?")
      .get(drafted.voucher!.id) as { updatedAt: number };
    const fresh = new Date(row.updatedAt * 1000).toISOString();

    signIn("accountant");
    const saved = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 1_100_000, updatedAt: fresh }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(saved.status).toBe(200);

    db.prepare("update cash_voucher set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      drafted.voucher!.id,
    );
    const stale = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 1_200_000, updatedAt: fresh }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(stale).toMatchObject({ status: 409, error: "concurrent_edit" });
  });

  it("refuses a scrap_sale-linked draft with scrap_sale_linked", async () => {
    db.exec(
      `insert into cash_voucher (id, code, kind, category, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('scrap-draft-1', 'PT-2699-001', 'receive', 'scrap_sale', 'cash', 'van_phat', 100000, 'draft', 'employee-accountant', 1, 1)`,
    );
    signIn("accountant");
    const refused = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 200_000 }, "PATCH"),
        "scrap-draft-1",
      ),
    );
    expect(refused).toMatchObject({ status: 400, error: "scrap_sale_linked" });
  });

  it("refuses shrinking the amount below existing allocations and a settled-month draft", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 5_000_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);

    signIn("accountant");
    const shrunk = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 4_000_000 }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(shrunk).toMatchObject({
      status: 400,
      error: "allocation_exceeds_amount",
    });

    db.exec(`update cash_voucher set settlement_month = '2026-11'`);
    const settled = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 9_000_000 }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(settled).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
  });

  it("edits a customer_refund draft only up to the remaining credit", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 5_000_000,
      }),
    );
    db.exec(`update sales_order set state = 'sale' where id = '${ORDER_1}'`);
    const refund = await readJson(
      await createCashRefund(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 3_000_000,
        }),
      ),
    );
    expect(refund.voucher?.state).toBe("draft");

    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 4_000_000 }, "PATCH"),
        refund.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);
    expect(edited.voucher?.amount).toBe(4_000_000);
    const refundLine = db
      .prepare(
        "select allocated_amount as allocatedAmount from cash_voucher_line where cash_voucher_id = ?",
      )
      .get(refund.voucher!.id) as { allocatedAmount: number };
    expect(Number(refundLine.allocatedAmount)).toBe(4_000_000);

    const over = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 6_000_000 }, "PATCH"),
        refund.voucher!.id,
      ),
    );
    expect(over).toMatchObject({
      status: 400,
      error: "over_refund_exceeds_credit",
    });
  });

  it("ignores immutable identity fields on draft edit", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1_000_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);

    signIn("accountant");
    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req(
          {
            amount: 1_100_000,
            code: "PT-9999-001",
            kind: "pay",
            category: "supplier_payment",
            partnerId: OTHER_CUSTOMER,
          },
          "PATCH",
        ),
        drafted.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);
    const row = db
      .prepare(
        "select code, kind, category, partner_id as partnerId, amount from cash_voucher where id = ?",
      )
      .get(drafted.voucher!.id) as {
      code: string;
      kind: string;
      category: string;
      partnerId: string | null;
      amount: number;
    };
    expect(row.amount).toBe(1_100_000);
    expect(row.code).toBe(drafted.voucher!.code);
    expect(row.kind).toBe("receive");
    expect(row.category).toBe("customer_receipt");
    expect(row.partnerId).toBe(CUSTOMER);
  });

  it("keeps header and lines atomic when approve lands at the batch boundary", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1_000_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);
    const voucherId = drafted.voucher!.id;

    signIn("accountant");
    const editNow = new Date();
    const approveNow = new Date(editNow.getTime() + 60_000);
    const database = env.DB as unknown as {
      batch: (statements: unknown[]) => Promise<unknown[]>;
    };
    const innerBatch = database.batch;
    let approveStatus: number | null = null;
    database.batch = async (statements: unknown[]) => {
      if (approveStatus === null) {
        approveStatus = (
          await approveVoucher(env, req(), voucherId, approveNow)
        ).status;
      }
      return innerBatch(statements);
    };

    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req(
          {
            amount: 500_000,
            allocations: [
              {
                referenceType: "sales_order",
                referenceId: ORDER_1,
                allocatedAmount: 500_000,
              },
            ],
          },
          "PATCH",
        ),
        voucherId,
        editNow,
      ),
    );
    expect(approveStatus).toBe(200);
    expect(edited).toMatchObject({ status: 409, error: "concurrent_edit" });

    const row = db
      .prepare("select amount, state from cash_voucher where id = ?")
      .get(voucherId) as { amount: number; state: string };
    const lineSum = Number(
      (
        db
          .prepare(
            "select coalesce(sum(allocated_amount), 0) as total from cash_voucher_line where cash_voucher_id = ?",
          )
          .get(voucherId) as { total: number }
      ).total,
    );
    expect(row.state).toBe("posted");
    expect(row.amount).toBe(1_000_000);
    expect(lineSum).toBe(1_000_000);
    expect(row.amount).toBe(lineSum);
    const amountLogs = Number(
      (
        db
          .prepare(
            "select count(*) as total from change_log where entity_id = ? and field = 'amount'",
          )
          .get(voucherId) as { total: number }
      ).total,
    );
    expect(amountLogs).toBe(0);
  });

  it("posts a consistent voucher when the edit commits before approve", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 1_000_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);

    signIn("accountant");
    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req(
          {
            amount: 500_000,
            allocations: [
              {
                referenceType: "sales_order",
                referenceId: ORDER_1,
                allocatedAmount: 500_000,
              },
            ],
          },
          "PATCH",
        ),
        drafted.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);
    const posted = await readJson(
      await approveVoucher(env, req(), drafted.voucher!.id),
    );
    expect(posted.status).toBe(200);
    expect(posted.voucher?.amount).toBe(500_000);
    expect(posted.voucher?.allocatedAmount).toBe(500_000);
  });

  it("refuses a switch to blowing_machine when the ICT month closed mid-race", async () => {
    const createdAt = Math.floor(Date.UTC(2026, 10, 15, 0, 0, 0) / 1000);
    const month = hoChiMinhMonth(new Date(createdAt * 1000));
    const seen = createdAt + 3600;
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('race-blowing-1', 'PT-2699-101', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'van_phat', 1000000, 'draft', 'employee-accountant', ${createdAt}, ${seen})`,
    );
    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) ` +
        `values ('race-blowing-line-1', 'race-blowing-1', 'sales_order', '${ORDER_1}', 1000000, ${seen}, ${seen})`,
    );
    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        `('${month}', 0, 0, 0, 0, 0, 'employee-director', ${seen})`,
    );
    const moved = await applyDraftVoucherEdit(
      env,
      "race-blowing-1",
      { amount: 1000000, account: "cash", unit: "blowing_machine", note: null },
      { mode: "keep" },
      [{ field: "unit", before: "van_phat", after: "blowing_machine" }],
      "user-accountant",
      new Date((seen + 5) * 1000),
      new Date(seen * 1000),
    );
    expect(moved).toBe(false);
    const row = db
      .prepare("select unit, amount from cash_voucher where id = ?")
      .get("race-blowing-1") as { unit: string; amount: number };
    expect(row.unit).toBe("van_phat");
    expect(row.amount).toBe(1000000);
    const lineCount = (
      db
        .prepare(
          "select count(*) as total from cash_voucher_line where cash_voucher_id = ?",
        )
        .get("race-blowing-1") as { total: number }
    ).total;
    expect(lineCount).toBe(1);
    const logCount = (
      db
        .prepare("select count(*) as total from change_log where entity_id = ?")
        .get("race-blowing-1") as { total: number }
    ).total;
    expect(logCount).toBe(0);
  });

  it("advances updated_at strictly monotonically on same-second edits", async () => {
    const createdAt = Math.floor(Date.UTC(2026, 10, 15, 0, 0, 0) / 1000);
    const seen = createdAt + 3600;
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('race-same-second-1', 'PT-2699-102', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'van_phat', 1000000, 'draft', 'employee-accountant', ${createdAt}, ${seen})`,
    );
    const first = await applyDraftVoucherEdit(
      env,
      "race-same-second-1",
      { amount: 1100000, account: "cash", unit: "van_phat", note: null },
      { mode: "keep" },
      [{ field: "amount", before: "1000000", after: "1100000" }],
      "user-accountant",
      new Date(seen * 1000),
      new Date(seen * 1000),
    );
    expect(first).toBe(true);
    const afterFirst = db
      .prepare(
        "select amount, updated_at as updatedAt from cash_voucher where id = ?",
      )
      .get("race-same-second-1") as { amount: number; updatedAt: number };
    expect(afterFirst.amount).toBe(1100000);
    expect(afterFirst.updatedAt).toBe(seen + 1);
    const second = await applyDraftVoucherEdit(
      env,
      "race-same-second-1",
      { amount: 1200000, account: "cash", unit: "van_phat", note: null },
      { mode: "keep" },
      [{ field: "amount", before: "1100000", after: "1200000" }],
      "user-accountant",
      new Date(seen * 1000),
      new Date(seen * 1000),
    );
    expect(second).toBe(false);
    const afterSecond = db
      .prepare(
        "select amount, updated_at as updatedAt from cash_voucher where id = ?",
      )
      .get("race-same-second-1") as { amount: number; updatedAt: number };
    expect(afterSecond.amount).toBe(1100000);
    expect(afterSecond.updatedAt).toBe(seen + 1);
  });

  it("writes zero lines or change log when the header CAS loses in the same second", async () => {
    const createdAt = Math.floor(Date.UTC(2026, 10, 15, 0, 0, 0) / 1000);
    const month = hoChiMinhMonth(new Date(createdAt * 1000));
    const seen = createdAt + 3600;
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('race-guard-1', 'PT-2699-103', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'blowing_machine', 1000000, 'draft', 'employee-accountant', ${createdAt}, ${seen})`,
    );
    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) ` +
        `values ('race-guard-line-1', 'race-guard-1', 'sales_order', '${ORDER_1}', 1000000, ${seen}, ${seen})`,
    );
    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        `('${month}', 0, 0, 0, 0, 0, 'employee-director', ${seen})`,
    );
    const moved = await applyDraftVoucherEdit(
      env,
      "race-guard-1",
      { amount: 900000, account: "cash", unit: "blowing_machine", note: null },
      {
        mode: "replace",
        lines: [
          {
            referenceType: "sales_order",
            referenceId: ORDER_1,
            allocatedAmount: 900000,
          },
        ],
      },
      [{ field: "amount", before: "1000000", after: "900000" }],
      "user-accountant",
      new Date(seen * 1000),
      new Date(seen * 1000),
    );
    expect(moved).toBe(false);
    const row = db
      .prepare("select amount from cash_voucher where id = ?")
      .get("race-guard-1") as { amount: number };
    expect(row.amount).toBe(1000000);
    const lines = db
      .prepare(
        "select id, allocated_amount as allocatedAmount from cash_voucher_line where cash_voucher_id = ?",
      )
      .all("race-guard-1") as { id: string; allocatedAmount: number }[];
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      id: "race-guard-line-1",
      allocatedAmount: 1000000,
    });
    const logCount = (
      db
        .prepare("select count(*) as total from change_log where entity_id = ?")
        .get("race-guard-1") as { total: number }
    ).total;
    expect(logCount).toBe(0);
  });

  it("blocks a same-second stale loser from overwriting the winner's replace lines and change_log", async () => {
    const createdAt = Math.floor(Date.UTC(2026, 10, 15, 0, 0, 0) / 1000);
    const seen = createdAt + 3600;
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('race-winner-loser-1', 'PT-2699-104', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'van_phat', 1000000, 'draft', 'employee-accountant', ${createdAt}, ${seen})`,
    );
    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) ` +
        `values ('race-wl-line-0', 'race-winner-loser-1', 'sales_order', '${ORDER_1}', 1000000, ${seen}, ${seen})`,
    );
    const at = new Date(seen * 1000);
    const expected = new Date(seen * 1000);
    const winner = await applyDraftVoucherEdit(
      env,
      "race-winner-loser-1",
      { amount: 1100000, account: "cash", unit: "van_phat", note: null },
      {
        mode: "replace",
        lines: [
          {
            referenceType: "sales_order",
            referenceId: ORDER_1,
            allocatedAmount: 1100000,
          },
        ],
      },
      [{ field: "amount", before: "1000000", after: "1100000" }],
      "user-accountant",
      at,
      expected,
    );
    expect(winner).toBe(true);
    const loser = await applyDraftVoucherEdit(
      env,
      "race-winner-loser-1",
      { amount: 1200000, account: "cash", unit: "van_phat", note: null },
      {
        mode: "replace",
        lines: [
          {
            referenceType: "sales_order",
            referenceId: ORDER_1,
            allocatedAmount: 1200000,
          },
        ],
      },
      [{ field: "amount", before: "1000000", after: "1200000" }],
      "user-accountant",
      at,
      expected,
    );
    expect(loser).toBe(false);
    const row = db
      .prepare(
        "select amount, updated_at as updatedAt from cash_voucher where id = ?",
      )
      .get("race-winner-loser-1") as { amount: number; updatedAt: number };
    expect(row.amount).toBe(1100000);
    expect(row.updatedAt).toBe(seen + 1);
    const lines = db
      .prepare(
        "select allocated_amount as allocatedAmount from cash_voucher_line where cash_voucher_id = ?",
      )
      .all("race-winner-loser-1") as { allocatedAmount: number }[];
    expect(lines).toHaveLength(1);
    expect(lines[0]!.allocatedAmount).toBe(1100000);
    const logs = db
      .prepare(
        "select field, before, after from change_log where entity_id = ? order by rowid",
      )
      .all("race-winner-loser-1") as {
      field: string;
      before: string | null;
      after: string | null;
    }[];
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      field: "amount",
      before: "1000000",
      after: "1100000",
    });
  });

  it("writes zero change_log rows for a same-second stale loser in keep mode", async () => {
    const createdAt = Math.floor(Date.UTC(2026, 10, 15, 0, 0, 0) / 1000);
    const seen = createdAt + 3600;
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('race-winner-loser-2', 'PT-2699-105', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'van_phat', 1000000, 'draft', 'employee-accountant', ${createdAt}, ${seen})`,
    );
    const at = new Date(seen * 1000);
    const expected = new Date(seen * 1000);
    const winner = await applyDraftVoucherEdit(
      env,
      "race-winner-loser-2",
      { amount: 1100000, account: "cash", unit: "van_phat", note: null },
      { mode: "keep" },
      [{ field: "amount", before: "1000000", after: "1100000" }],
      "user-accountant",
      at,
      expected,
    );
    expect(winner).toBe(true);
    const loser = await applyDraftVoucherEdit(
      env,
      "race-winner-loser-2",
      { amount: 1200000, account: "cash", unit: "van_phat", note: "stale" },
      { mode: "keep" },
      [
        { field: "amount", before: "1000000", after: "1200000" },
        { field: "note", before: null, after: "stale" },
      ],
      "user-accountant",
      at,
      expected,
    );
    expect(loser).toBe(false);
    const row = db
      .prepare(
        "select amount, note, updated_at as updatedAt from cash_voucher where id = ?",
      )
      .get("race-winner-loser-2") as {
      amount: number;
      note: string | null;
      updatedAt: number;
    };
    expect(row.amount).toBe(1100000);
    expect(row.note).toBe(null);
    expect(row.updatedAt).toBe(seen + 1);
    const logCount = (
      db
        .prepare("select count(*) as total from change_log where entity_id = ?")
        .get("race-winner-loser-2") as { total: number }
    ).total;
    expect(logCount).toBe(1);
  });

  it("writes zero line updates for a same-second stale loser in refund mode", async () => {
    const createdAt = Math.floor(Date.UTC(2026, 10, 15, 0, 0, 0) / 1000);
    const seen = createdAt + 3600;
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('race-winner-loser-3', 'PT-2699-106', 'pay', 'customer_refund', '${CUSTOMER}', 'cash', 'van_phat', 1000000, 'draft', 'employee-accountant', ${createdAt}, ${seen})`,
    );
    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) ` +
        `values ('race-wl-refund-1', 'race-winner-loser-3', 'cash_voucher', 'race-winner-loser-3', 1000000, ${seen}, ${seen})`,
    );
    const at = new Date(seen * 1000);
    const expected = new Date(seen * 1000);
    const winner = await applyDraftVoucherEdit(
      env,
      "race-winner-loser-3",
      { amount: 900000, account: "cash", unit: "van_phat", note: null },
      { mode: "refund", lineId: "race-wl-refund-1", amount: 900000 },
      [{ field: "amount", before: "1000000", after: "900000" }],
      "user-accountant",
      at,
      expected,
    );
    expect(winner).toBe(true);
    const loser = await applyDraftVoucherEdit(
      env,
      "race-winner-loser-3",
      { amount: 800000, account: "cash", unit: "van_phat", note: null },
      { mode: "refund", lineId: "race-wl-refund-1", amount: 800000 },
      [{ field: "amount", before: "1000000", after: "800000" }],
      "user-accountant",
      at,
      expected,
    );
    expect(loser).toBe(false);
    const row = db
      .prepare(
        "select amount, updated_at as updatedAt from cash_voucher where id = ?",
      )
      .get("race-winner-loser-3") as { amount: number; updatedAt: number };
    expect(row.amount).toBe(900000);
    expect(row.updatedAt).toBe(seen + 1);
    const line = db
      .prepare(
        "select allocated_amount as allocatedAmount from cash_voucher_line where id = ?",
      )
      .get("race-wl-refund-1") as { allocatedAmount: number };
    expect(line.allocatedAmount).toBe(900000);
    const logs = db
      .prepare("select after from change_log where entity_id = ?")
      .all("race-winner-loser-3") as { after: string | null }[];
    expect(logs).toHaveLength(1);
    expect(logs[0]!.after).toBe("900000");
  });
});
