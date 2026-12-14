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

import { createCashRefund } from "./refunds.ts";
import { createCashReceiptVoucher, updateDraftVoucher } from "./vouchers.ts";

const SELLER = "employee-sales";
const CUSTOMER = "customer-1";
const ORDER_1 = "order-1";
const ORDER_2 = "order-2";
const SUPPLIER = "supplier-1";
const PO_1 = "po-1";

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
    voucher?: { id: string };
  };
}

describe("draft voucher allocation change_log snapshots", () => {
  let db: DatabaseSync;
  let env: Env;

  function allocationLogs(voucherId: string): {
    before: string | null;
    after: string | null;
  }[] {
    return db
      .prepare(
        "select before, after from change_log where entity_id = ? and field = 'allocation' order by rowid",
      )
      .all(voucherId) as { before: string | null; after: string | null }[];
  }

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-alloc-log-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER}', 'DT-00001', 'Khach A', 'khach a', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, supplier_kind, status, created_at, updated_at) values ` +
        `('${SUPPLIER}', 'DT-00009', 'NCC Vai', 'ncc vai', 0, 'postpaid', 1, 'material', 'active', 1, 1)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('${ORDER_1}', 'DH-2611-001', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1), ` +
        `('${ORDER_2}', 'DH-2611-002', '${CUSTOMER}', 'prepaid', 8, 'draft', 1, 1)`,
    );
    db.exec(
      `insert into purchase_order (id, code, origin, supplier_id, unit, vat_rate, invoiced, invoice_number, created_by, created_at, updated_at) values ` +
        `('${PO_1}', 'PO-2611-001', 'stock', '${SUPPLIER}', 'van_phat', 8, 0, null, 'employee-accountant', 1, 1)`,
    );
    db.exec(
      `insert into purchase_order_line (id, purchase_order_id, position, kind, material_id, name, unit, quantity_micros, unit_price, created_at, updated_at) values ` +
        `('pol-1', '${PO_1}', 1, 'plain_film', 'm1', 'PET 12', 'meter', 1000000000, 5000, 1, 1)`,
    );
  });

  it("records exact before/after snapshots on multi-order receipt edit, in canonical order", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 500_000,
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
            allocations: [
              {
                referenceType: "sales_order",
                referenceId: ORDER_2,
                allocatedAmount: 200_000,
              },
              {
                referenceType: "sales_order",
                referenceId: ORDER_1,
                allocatedAmount: 300_000,
              },
            ],
          },
          "PATCH",
        ),
        drafted.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);

    const logs = allocationLogs(drafted.voucher!.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.before).toBe(`["sales_order:${ORDER_1}:500000"]`);
    expect(logs[0]?.after).toBe(
      `["sales_order:${ORDER_1}:300000","sales_order:${ORDER_2}:200000"]`,
    );
  });

  it("distinguishes empty from allocated when filling an unallocated draft", async () => {
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('recv-empty', 'PT-2611-100', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'van_phat', 400000, 'draft', 'employee-accountant', 5, 5)`,
    );

    signIn("accountant");
    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req(
          {
            allocations: [
              {
                referenceType: "sales_order",
                referenceId: ORDER_1,
                allocatedAmount: 400_000,
              },
            ],
          },
          "PATCH",
        ),
        "recv-empty",
      ),
    );
    expect(edited.status).toBe(200);

    const logs = allocationLogs("recv-empty");
    expect(logs).toHaveLength(1);
    expect(logs[0]?.before).toBe("[]");
    expect(logs[0]?.after).toBe(`["sales_order:${ORDER_1}:400000"]`);
  });

  it("distinguishes allocated from empty when clearing a draft", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 500_000,
        }),
      ),
    );
    expect(drafted.status).toBe(201);

    signIn("accountant");
    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req({ allocations: [] }, "PATCH"),
        drafted.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);

    const logs = allocationLogs(drafted.voucher!.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.before).toBe(`["sales_order:${ORDER_1}:500000"]`);
    expect(logs[0]?.after).toBe("[]");
  });

  it("records exact refund target and amount on customer_refund draft edit", async () => {
    signIn("accountant");
    await createCashReceiptVoucher(
      env,
      req({
        partnerId: CUSTOMER,
        orderId: ORDER_1,
        account: "cash",
        amount: 500_000,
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
          amount: 100_000,
        }),
      ),
    );
    expect(refund.status).toBe(201);

    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req({ amount: 150_000 }, "PATCH"),
        refund.voucher!.id,
      ),
    );
    expect(edited.status).toBe(200);

    const logs = allocationLogs(refund.voucher!.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.before).toBe(`["sales_order:${ORDER_1}:100000"]`);
    expect(logs[0]?.after).toBe(`["sales_order:${ORDER_1}:150000"]`);
  });

  it("writes no allocation row when allocations are unchanged", async () => {
    signIn("sales", SELLER);
    const drafted = await readJson(
      await createCashReceiptVoucher(
        env,
        req({
          partnerId: CUSTOMER,
          orderId: ORDER_1,
          account: "cash",
          amount: 500_000,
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

    expect(allocationLogs(drafted.voucher!.id)).toHaveLength(0);
  });

  it("records exact before/after snapshots for supplier_payment drafts", async () => {
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) ` +
        `values ('sup-draft', 'PC-2611-100', 'pay', 'supplier_payment', '${SUPPLIER}', 'cash', 'van_phat', 500000, 'draft', 'employee-accountant', 5, 5); ` +
        `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) ` +
        `values ('sup-line-1', 'sup-draft', 'purchase_order', '${PO_1}', 300000, 5, 5);`,
    );

    signIn("accountant");
    const edited = await readJson(
      await updateDraftVoucher(
        env,
        req(
          {
            allocations: [
              {
                referenceType: "purchase_order",
                referenceId: PO_1,
                allocatedAmount: 500_000,
              },
            ],
          },
          "PATCH",
        ),
        "sup-draft",
      ),
    );
    expect(edited.status).toBe(200);

    const logs = allocationLogs("sup-draft");
    expect(logs).toHaveLength(1);
    expect(logs[0]?.before).toBe(`["purchase_order:${PO_1}:300000"]`);
    expect(logs[0]?.after).toBe(`["purchase_order:${PO_1}:500000"]`);
  });
});
