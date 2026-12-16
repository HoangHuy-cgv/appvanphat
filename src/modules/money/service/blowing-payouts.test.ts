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
import { closeBlowingMonth } from "./blowing-close.ts";
import { createBlowingPayout } from "./blowing-payout.ts";
import { approveVoucher, createCashPaymentVoucher } from "./vouchers.ts";

const TUE_NHI = "partner-tue-nhi";

const NOW = new Date("2026-11-11T03:00:00.000Z");
const SEPT = new Date("2026-09-15T03:00:00.000Z");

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

function payoutReq(body: unknown): Request {
  return new Request("http://local/api/money/blowing/payouts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function paymentReq(body: unknown): Request {
  return new Request("http://local/api/money/payments", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function readBody(response: Response) {
  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    close?: { result: number };
    voucher?: { id: string; code: string; state: string };
  };
  return { status: response.status, ...data };
}

type SettlementRow = {
  kind: string;
  partner_id: string | null;
  amount: number;
};

function voucherCount(db: DatabaseSync): number {
  const row = db
    .prepare("select count(*) as total from cash_voucher")
    .get() as {
    total: number;
  };
  return Number(row.total);
}

function settlementRows(db: DatabaseSync): SettlementRow[] {
  return db
    .prepare(
      "select kind, partner_id, amount from cash_voucher where settlement_month = '2026-09'",
    )
    .all() as SettlementRow[];
}

function remainingFor(
  rows: SettlementRow[],
  share: number,
  partnerId: string | null,
): number {
  let paid = 0;
  let contributed = 0;
  for (const row of rows) {
    if (row.partner_id !== partnerId) continue;
    if (row.kind === "pay") paid += Number(row.amount);
    else contributed += Number(row.amount);
  }
  return share - paid + contributed;
}

describe("blowing payouts", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-payout-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${TUE_NHI}', 'DT-00326', 'Tuệ Nhi', 'tuệ nhi', 1, 'prepaid', null, 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('film-1', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into blowing_film_sale (id, code, buyer, partner_id, material_id, quantity_micros, quantity_unit, unit, unit_price, subtotal, vat_rate, vat_amount, total, state, created_by, created_at, updated_at) values ` +
        `('sale-1', 'BM-2609-001', 'van_phat', null, 'film-1', 3000000000, 'kg', 'blowing_machine', 30000, 90000000, 8, 7200000, 97200000, 'posted', 'employee-accountant', ${Math.floor(SEPT.getTime() / 1000)}, ${Math.floor(SEPT.getTime() / 1000)})`,
    );
  });

  it("10. profit 90.000.000 pays 2.500.000 each with PC rows and the close untouched", async () => {
    signIn("accountant");
    const closed = await readBody(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);
    const fundBefore = (await blowingBoard(env)).fund;

    const first = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 2_500_000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(first.status).toBe(201);
    expect(first.voucher?.code.startsWith("PC-")).toBe(true);
    const second = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "tue_nhi",
          amount: 2_500_000,
          account: "cash",
          partnerId: TUE_NHI,
        }),
        NOW,
      ),
    );
    expect(second.status).toBe(201);
    expect(second.voucher?.code.startsWith("PC-")).toBe(true);

    signIn("director");
    expect(
      (
        await readBody(
          await approveVoucher(env, payoutReq({}), first.voucher!.id, NOW),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await readBody(
          await approveVoucher(env, payoutReq({}), second.voucher!.id, NOW),
        )
      ).status,
    ).toBe(200);

    const rows = settlementRows(db);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.kind).toBe("pay");
    }
    const stored = db
      .prepare(
        "select kind, category, unit, settlement_month, note, partner_id, amount from cash_voucher order by rowid",
      )
      .all() as {
      kind: string;
      category: string;
      unit: string;
      settlement_month: string | null;
      note: string | null;
      partner_id: string | null;
      amount: number;
    }[];
    expect(stored).toHaveLength(2);
    for (const row of stored) {
      expect(row).toMatchObject({
        kind: "pay",
        category: "other",
        unit: "blowing_machine",
        settlement_month: "2026-09",
        note: "Rút lãi tháng 2026-09",
      });
    }
    expect(stored.find((row) => row.partner_id === null)?.amount).toBe(
      2_500_000,
    );
    expect(stored.find((row) => row.partner_id === TUE_NHI)?.amount).toBe(
      2_500_000,
    );

    expect((await blowingBoard(env)).fund).toBe(fundBefore - 5_000_000);
    expect(remainingFor(rows, 45_000_000, null)).toBe(42_500_000);
    expect(remainingFor(rows, 45_000_000, TUE_NHI)).toBe(42_500_000);

    const close = db
      .prepare("select result from blowing_month_close where month = '2026-09'")
      .get() as {
      result: number;
    };
    expect(Number(close.result)).toBe(90_000_000);
  });

  it("11. loss 80.000.000 collects 40.000.000 each with PT rows and the fund back to zero", async () => {
    signIn("accountant");
    db.exec("delete from blowing_film_sale");
    const cost = await readBody(
      await createCashPaymentVoucher(
        env,
        paymentReq({
          category: "other",
          unit: "blowing_machine",
          account: "cash",
          amount: 80_000_000,
        }),
        SEPT,
      ),
    );
    expect(cost.status).toBe(201);
    signIn("director");
    expect(
      (
        await readBody(
          await approveVoucher(env, payoutReq({}), cost.voucher!.id, SEPT),
        )
      ).status,
    ).toBe(200);
    expect((await blowingBoard(env)).fund).toBe(-80_000_000);

    const closed = await readBody(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 0, cost: 80_000_000 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);

    const first = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 40_000_000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(first.status).toBe(201);
    expect(first.voucher?.code.startsWith("PT-")).toBe(true);
    const second = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "tue_nhi",
          amount: 40_000_000,
          account: "cash",
          partnerId: TUE_NHI,
        }),
        NOW,
      ),
    );
    expect(second.status).toBe(201);
    expect(second.voucher?.code.startsWith("PT-")).toBe(true);

    const stored = db
      .prepare(
        "select kind, category, unit, settlement_month, note, partner_id, amount from cash_voucher " +
          "where settlement_month = '2026-09' order by rowid",
      )
      .all() as {
      kind: string;
      category: string;
      unit: string;
      settlement_month: string | null;
      note: string | null;
      partner_id: string | null;
      amount: number;
    }[];
    expect(stored).toHaveLength(2);
    for (const row of stored) {
      expect(row).toMatchObject({
        kind: "receive",
        category: "other",
        unit: "blowing_machine",
        settlement_month: "2026-09",
        note: "Nộp bù lỗ tháng 2026-09",
      });
    }
    expect(stored.find((row) => row.partner_id === null)?.amount).toBe(
      40_000_000,
    );
    expect(stored.find((row) => row.partner_id === TUE_NHI)?.amount).toBe(
      40_000_000,
    );

    expect((await blowingBoard(env)).fund).toBe(0);

    const close = db
      .prepare("select result from blowing_month_close where month = '2026-09'")
      .get() as {
      result: number;
    };
    expect(Number(close.result)).toBe(-80_000_000);
  });

  it("12. a payout above the remaining share refuses payout_exceeds_share and writes no voucher", async () => {
    signIn("accountant");
    const closed = await readBody(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);

    const refused = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 45_000_001,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("payout_exceeds_share");
    expect(voucherCount(db)).toBe(0);
  });

  it("13. partial payouts accumulate and the last may equal the remainder", async () => {
    signIn("accountant");
    const closed = await readBody(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);

    const first = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 30_000_000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(first.status).toBe(201);
    const second = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 15_000_000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(second.status).toBe(201);
    signIn("director");
    expect(
      (
        await readBody(
          await approveVoucher(env, payoutReq({}), first.voucher!.id, NOW),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await readBody(
          await approveVoucher(env, payoutReq({}), second.voucher!.id, NOW),
        )
      ).status,
    ).toBe(200);
    expect(remainingFor(settlementRows(db), 45_000_000, null)).toBe(0);

    const refused = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 1,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("payout_exceeds_share");
    expect(voucherCount(db)).toBe(2);
  });

  it("14. a payout in a month with no close refuses month_not_closed", async () => {
    signIn("accountant");
    const refused = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 1_000_000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("month_not_closed");
    expect(voucherCount(db)).toBe(0);
  });

  it("15. sales and workshop refuse with no_permission and no voucher is written", async () => {
    signIn("accountant");
    const closed = await readBody(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);

    signIn("sales");
    const salesRefused = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "van_phat",
          amount: 1_000_000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(salesRefused.status).toBe(403);
    expect(salesRefused.error).toBe("no_permission");

    signIn("workshop_manager");
    const workshopRefused = await readBody(
      await createBlowingPayout(
        env,
        payoutReq({
          month: "2026-09",
          owner: "tue_nhi",
          amount: 1_000_000,
          account: "cash",
          partnerId: TUE_NHI,
        }),
        NOW,
      ),
    );
    expect(workshopRefused.status).toBe(403);
    expect(workshopRefused.error).toBe("no_permission");
    expect(voucherCount(db)).toBe(0);
  });

  it("concurrent director payouts: exactly one posts and the share is not overdrawn", async () => {
    signIn("accountant");
    const closed = await readBody(
      await closeBlowingMonth(
        env,
        postClose({ month: "2026-09", revenue: 90_000_000, cost: 0 }),
        NOW,
      ),
    );
    expect(closed.status).toBe(201);
    const shareRow = db
      .prepare(
        "select vp_share as share from blowing_month_close where month = '2026-09'",
      )
      .get() as { share: number };
    signIn("director");
    const body = {
      month: "2026-09",
      owner: "van_phat",
      amount: Number(shareRow.share),
      account: "cash",
    };
    const [first, second] = await Promise.all([
      createBlowingPayout(env, payoutReq(body), NOW),
      createBlowingPayout(env, payoutReq(body), NOW),
    ]);
    const results = [await readBody(first), await readBody(second)];
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(201);
    expect(statuses[1]).not.toBe(201);
    const loser = results.find((r) => r.status !== 201);
    expect(loser?.error).toBe("payout_exceeds_share");
    expect(voucherCount(db)).toBe(1);
    const rows = settlementRows(db);
    expect(remainingFor(rows, Number(shareRow.share), null)).toBe(0);
  });
});
