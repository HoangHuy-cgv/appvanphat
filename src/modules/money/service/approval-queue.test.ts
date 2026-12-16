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

import { pendingPaymentVouchers } from "../../cash/public.ts";
import { approvalQueue } from "./approval-queue.ts";
import {
  createCashPaymentVoucher,
  createCashReceiptVoucher,
} from "./voucher-drafts.ts";

const CUSTOMER = "customer-1";
const ORDER_1 = "order-1";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function req(body?: unknown, path = "/api/money/vouchers"): Request {
  return new Request(`http://local${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json().catch(() => ({}))) as Record<string, unknown>;
}

describe("mobile approval queue", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-approval-queue-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      'insert into "user" (id, name, email, email_verified, created_at, updated_at) values ' +
        "('user-accountant', 'Lan', 'a@x.invalid', 0, 0, 0), " +
        "('user-director', 'Bao', 'b@x.invalid', 0, 0, 0), " +
        "('user-sales', 'Hong', 'c@x.invalid', 0, 0, 0)",
    );
    db.exec(
      "insert into employee (id, code, name, phone, role, user_id, status, created_at) values " +
        "('employee-accountant', 'NV-00002', 'Lan', '0901000002', 'accountant', 'user-accountant', 'active', 1), " +
        "('employee-director', 'NV-00003', 'Bảo', '0901000003', 'director', 'user-director', 'active', 1), " +
        "('employee-sales', 'NV-00004', 'Hồng', '0901000004', 'sales', 'user-sales', 'active', 1)",
    );
    db.exec(
      "insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values " +
        `('${CUSTOMER}', 'DT-00001', 'Khach A', 'khach a', 1, 'prepaid', 'employee-sales', 0, 'active', 1, 1)`,
    );
    db.exec(
      "insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values " +
        `('${ORDER_1}', 'DH-2611-001', '${CUSTOMER}', 'prepaid', 8, 'sale', 1, 1)`,
    );
  });

  it("filters strictly to pay vouchers in the unapproved state", () => {
    const rows = [
      { kind: "pay", state: "unapproved", id: "pc-unapproved" },
      { kind: "pay", state: "draft", id: "pc-draft" },
      { kind: "pay", state: "posted", id: "pc-posted" },
      { kind: "receive", state: "unapproved", id: "pt-unapproved" },
    ] as const;
    const ids = pendingPaymentVouchers(
      rows.map((row) => ({
        id: row.id,
        code: row.id,
        kind: row.kind,
        category: "operations",
        partnerId: null,
        partnerName: null,
        employeeId: null,
        employeeName: null,
        account: "cash",
        unit: "van_phat",
        amount: 100,
        allocatedAmount: 0,
        unallocatedAmount: 0,
        state: row.state,
        note: null,
        createdAt: "2026-12-15T01:00:00.000Z",
        createdBy: "employee-accountant",
        updatedAt: "2026-12-15T01:00:00.000Z",
      })),
    ).map((row) => row.id);
    expect(ids).toEqual(["pc-unapproved"]);
  });

  it("director gets only unapproved PC vouchers with creator names, excluding draft PT", async () => {
    signIn("accountant");
    const pc = await bodyOf(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 150_000,
          note: "Mua văn phòng phẩm",
        }),
      ),
    );
    expect((pc.voucher as { state: string }).state).toBe("unapproved");

    signIn("director");
    const posted = await bodyOf(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 90_000,
          note: "Đã trả ngay",
        }),
      ),
    );
    expect((posted.voucher as { state: string }).state).toBe("posted");

    signIn("sales", "employee-sales");
    const draftPt = await bodyOf(
      await createCashReceiptVoucher(
        env,
        req({
          category: "customer_receipt",
          partnerId: CUSTOMER,
          account: "sacom",
          unit: "van_phat",
          amount: 100_000,
          note: "Phiếu thu nháp",
          allocations: [
            {
              referenceType: "sales_order",
              referenceId: ORDER_1,
              allocatedAmount: 100_000,
            },
          ],
        }),
      ),
    );
    expect((draftPt.voucher as { state: string }).state).toBe("draft");

    signIn("director", "employee-director");
    const response = await approvalQueue(
      env,
      new Request("http://local/api/money/approval-queue"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      count: number;
      total: number;
      vouchers: {
        id: string;
        kind: string;
        state: string;
        amount: number;
        creatorName: string | null;
      }[];
    };
    expect(body.count).toBe(1);
    expect(body.total).toBe(150_000);
    expect(body.vouchers).toHaveLength(1);
    expect(body.vouchers[0]).toMatchObject({
      id: (pc.voucher as { id: string }).id,
      kind: "pay",
      state: "unapproved",
      creatorName: "Lan",
    });
  });

  it("refuses unauthenticated callers with 401", async () => {
    holders.session = null;
    const response = await approvalQueue(
      env,
      new Request("http://local/api/money/approval-queue"),
    );
    expect(response.status).toBe(401);
  });

  it("returns creatorName null when voucher creator is not in employees", async () => {
    signIn("accountant", "employee-unknown");
    const created = await bodyOf(
      await createCashPaymentVoucher(
        env,
        req({
          category: "operations",
          account: "cash",
          unit: "van_phat",
          amount: 120_000,
          note: "Chi ngoài danh sách",
        }),
      ),
    );
    expect((created.voucher as { state: string }).state).toBe("unapproved");

    signIn("director", "employee-director");
    const response = await approvalQueue(
      env,
      new Request("http://local/api/money/approval-queue"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      vouchers: { id: string; creatorName: string | null }[];
    };
    expect(body.vouchers).toHaveLength(1);
    expect(body.vouchers[0]).toMatchObject({
      id: (created.voucher as { id: string }).id,
      creatorName: null,
    });
  });

  it("refuses accountant and sales callers with 403", async () => {
    for (const caller of [
      ["accountant", "employee-accountant"],
      ["sales", "employee-sales"],
      ["workshop_manager", "employee-workshop"],
    ] as const) {
      signIn(caller[0], caller[1]);
      const response = await approvalQueue(
        env,
        new Request("http://local/api/money/approval-queue"),
      );
      expect(response.status, caller[0]).toBe(403);
    }
  });
});
