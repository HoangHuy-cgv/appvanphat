import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { freshRacePair } from "../../../testing/race.ts";
import type { Role } from "../../access/public.ts";
import { createVoucherRecord, parseVoucherAmount } from "../../cash/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import { parseMicros, parsePrice } from "../../supply/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
  postBetweenCheckAndWrite: false,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return {
    ...actual,
    sessionFor: async () => holders.session,
  };
});

vi.mock("../../cash/public.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../cash/public.ts")>();
  return {
    ...actual,
    updateVoucherDraftFields: async (
      env: Parameters<typeof actual.updateVoucherDraftFields>[0],
      voucherId: Parameters<typeof actual.updateVoucherDraftFields>[1],
      patch: Parameters<typeof actual.updateVoucherDraftFields>[2],
      now: Parameters<typeof actual.updateVoucherDraftFields>[3],
      expectedUpdatedAt: Parameters<typeof actual.updateVoucherDraftFields>[4],
    ) => {
      if (holders.postBetweenCheckAndWrite) {
        holders.postBetweenCheckAndWrite = false;
        await env.DB.prepare(
          "update cash_voucher set state = 'posted', updated_at = updated_at + 10 where id = ?",
        )
          .bind(voucherId)
          .run();
      }
      return actual.updateVoucherDraftFields(
        env,
        voucherId,
        patch,
        now,
        expectedUpdatedAt,
      );
    },
  };
});

import { createFilmSale } from "./blowing-sales.ts";
import { createBlowingPayout } from "./blowing-payout.ts";
import { cancelFilmPurchase, createFilmPurchase } from "./film-trades.ts";
import { createCashRefund } from "./refunds.ts";
import {
  approveVoucher,
  createCashReceiptVoucher,
  updateDraftVoucher,
} from "./vouchers.ts";

const CUSTOMER = "partner-customer";
const TUE_NHI = "partner-tue-nhi";
const FILM = "film-blown-kg";
const SEPT = new Date("2026-09-15T03:00:00.000Z");
const NOV = new Date("2026-11-11T03:00:00.000Z");
const SEPT_SEC = Math.floor(SEPT.getTime() / 1000);
const SHARE = 45_000_000;

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function request(body: unknown, method = "POST"): Request {
  return new Request("http://local/api/money/integrity", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

type Answer = { status: number; error?: string } & Record<string, unknown>;

async function answered(response: Response): Promise<Answer> {
  return {
    status: response.status,
    ...((await response.json().catch(() => ({}))) as Record<string, unknown>),
  } as Answer;
}

function seedCore(db: DatabaseSync): void {
  db.exec("pragma foreign_keys = on");
  db.exec(
    `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
      `('${CUSTOMER}', 'DT-00327', 'Khach le', 'khach le', 1, 'prepaid', null, 0, 'active', 1, 1), ` +
      `('${TUE_NHI}', 'DT-00326', 'Tue Nhi', 'tue nhi', 1, 'prepaid', null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
      `('${FILM}', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
  );
}

function seedClose(db: DatabaseSync): void {
  db.exec(
    `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
      `('2026-09', 90000000, 0, 90000000, ${SHARE}, ${SHARE}, 'employee-director', ${SEPT_SEC})`,
  );
}

function countWhere(db: DatabaseSync, sql: string, ...args: unknown[]): number {
  const row = db.prepare(sql).get(...(args as never[])) as { total: number };
  return Number(row.total);
}

describe("money integrity audit fixes", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-integrity-"));
    seedCore(db);
    holders.postBetweenCheckAndWrite = false;
    signIn("accountant");
  });

  it("F-af22a1af78+X-f8c3ef1066: a queued payout reserves the share and blocks a second payout", async () => {
    seedClose(db);
    const first = await answered(
      await createBlowingPayout(
        env,
        request({
          month: "2026-09",
          owner: "van_phat",
          amount: SHARE,
          account: "cash",
        }),
        NOV,
      ),
    );
    expect(first.status).toBe(201);
    const second = await answered(
      await createBlowingPayout(
        env,
        request({
          month: "2026-09",
          owner: "van_phat",
          amount: 1,
          account: "cash",
        }),
        NOV,
      ),
    );
    expect(second).toMatchObject({
      status: 400,
      error: "payout_exceeds_share",
    });
    expect(countWhere(db, "select count(*) as total from cash_voucher")).toBe(
      1,
    );
  });

  it("F-af22a1af78+X-f8c3ef1066: two queued payouts of the full share cannot both be approved", async () => {
    seedClose(db);
    const actor = holders.session!.actor;
    const ids: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const stored = await createVoucherRecord(
        env,
        actor,
        {
          kind: "pay",
          category: "other",
          partnerId: null,
          employeeId: null,
          account: "cash",
          unit: "blowing_machine",
          amount: SHARE,
          state: "unapproved",
          note: "Rút lãi tháng 2026-09",
          createdBy: "employee-accountant",
          postedBy: null,
          postedAt: null,
          settlementMonth: "2026-09",
        },
        NOV,
      );
      ids.push(stored.id);
    }
    signIn("director");
    const first = await answered(
      await approveVoucher(env, request({}), ids[0]!, NOV),
    );
    const second = await answered(
      await approveVoucher(env, request({}), ids[1]!, NOV),
    );
    expect(first.status).toBe(200);
    expect(second).toMatchObject({
      status: 400,
      error: "payout_exceeds_share",
    });
    expect(
      countWhere(
        db,
        "select count(*) as total from cash_voucher where state = 'posted' and settlement_month = '2026-09'",
      ),
    ).toBe(1);
  });

  it("director payout regression: the director's normal single payout still posts", async () => {
    seedClose(db);
    signIn("director");
    const created = await answered(
      await createBlowingPayout(
        env,
        request({
          month: "2026-09",
          owner: "van_phat",
          amount: SHARE,
          account: "cash",
        }),
        NOV,
      ),
    );
    expect(created.status).toBe(201);
    expect(created.voucher).toMatchObject({ state: "posted", amount: SHARE });
  });

  it("F-3b4521f45a: a post between the draft check and the write fails the edit and keeps the approved amount", async () => {
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, created_by, posted_by, posted_at, settlement_month, created_at, updated_at) values ` +
        `('receipt-posted', 'PT-TEST-1', 'receive', 'customer_receipt', '${CUSTOMER}', null, 'cash', 'van_phat', 20000000, 'posted', null, 'employee-accountant', 'employee-accountant', ${SEPT_SEC}, null, ${SEPT_SEC}, ${SEPT_SEC}), ` +
        `('refund-draft', 'PC-TEST-1', 'pay', 'customer_refund', '${CUSTOMER}', null, 'cash', 'van_phat', 4000000, 'draft', null, 'employee-accountant', null, null, null, ${SEPT_SEC}, ${SEPT_SEC})`,
    );
    db.exec(
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
        `('refund-line', 'refund-draft', 'cash_voucher', 'receipt-posted', 4000000, ${SEPT_SEC}, ${SEPT_SEC})`,
    );
    holders.postBetweenCheckAndWrite = true;
    const edited = await answered(
      await updateDraftVoucher(
        env,
        request({ amount: 10_000_000 }, "PATCH"),
        "refund-draft",
        SEPT,
      ),
    );
    expect(edited).toMatchObject({ status: 409, error: "concurrent_edit" });
    const row = db
      .prepare(
        "select amount, state from cash_voucher where id = 'refund-draft'",
      )
      .get() as { amount: number; state: string };
    expect(Number(row.amount)).toBe(4_000_000);
    expect(row.state).toBe("posted");
    const line = db
      .prepare(
        "select allocated_amount from cash_voucher_line where id = 'refund-line'",
      )
      .get() as { allocated_amount: number };
    expect(Number(line.allocated_amount)).toBe(4_000_000);
  });

  it("F-821c15596f+X-2588f26367: amounts at or above 2^53 are refused and write no row", async () => {
    expect(() => parseVoucherAmount("9007199254740993")).toThrow(/Số tiền/);
    expect(() => parseMicros("9007199254740993", "kg")).toThrow(/safe integer/);
    expect(() => parsePrice(9_007_199_254_740_992)).toThrow(/Đơn giá/);

    const voucher = await answered(
      await createCashReceiptVoucher(
        env,
        request({
          category: "customer_receipt",
          partnerId: CUSTOMER,
          account: "cash",
          amount: "9007199254740993",
        }),
        SEPT,
      ),
    );
    expect(voucher).toMatchObject({
      status: 400,
      error: "invalid_voucher_amount",
    });

    const saleQty = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          partnerId: CUSTOMER,
          materialId: FILM,
          quantity: "9007199254740993",
          unitPrice: 10_000,
        }),
        SEPT,
      ),
    );
    expect(saleQty).toMatchObject({ status: 400, error: "invalid_film_sale" });

    const salePrice = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          partnerId: CUSTOMER,
          materialId: FILM,
          quantity: 1,
          unitPrice: "9007199254740992",
        }),
        SEPT,
      ),
    );
    expect(salePrice).toMatchObject({
      status: 400,
      error: "invalid_film_sale",
    });

    const purchase = await answered(
      await createFilmPurchase(
        env,
        request({
          seller: "tue_nhi",
          partnerId: TUE_NHI,
          materialId: FILM,
          quantity: 1,
          unitPrice: "9007199254740992",
        }),
        SEPT,
      ),
    );
    expect(purchase).toMatchObject({ status: 400, error: "invalid_film_sale" });

    expect(countWhere(db, "select count(*) as total from cash_voucher")).toBe(
      0,
    );
    expect(
      countWhere(db, "select count(*) as total from blowing_film_sale"),
    ).toBe(0);
    expect(countWhere(db, "select count(*) as total from film_purchase")).toBe(
      0,
    );
  });

  it("X-92aaa1a805: two concurrent film-purchase cancels reverse stock exactly once", async () => {
    const race = freshRacePair("v3-money-cancel-race-");
    const raceDb = race.db;
    seedCore(raceDb);
    signIn("accountant");
    const created = await answered(
      await createFilmPurchase(
        race.envA,
        request({
          seller: "tue_nhi",
          partnerId: TUE_NHI,
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        SEPT,
      ),
    );
    expect(created.status).toBe(201);
    const purchase = created.purchase as { id: string };
    const [first, second] = await Promise.all([
      cancelFilmPurchase(
        race.envA,
        request({ reason: "huy" }),
        purchase.id,
        SEPT,
      ).then(answered),
      cancelFilmPurchase(
        race.envB,
        request({ reason: "huy" }),
        purchase.id,
        SEPT,
      ).then(answered),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 400]);
    expect(
      countWhere(
        raceDb,
        "select count(*) as total from stock_ledger_entry where reference_id = ? and move = 'film_purchase_cancel'",
        purchase.id,
      ),
    ).toBe(1);
  });

  it("F-794e44e274: a refund against a never-posted receipt yields no refund credit", async () => {
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, created_by, posted_by, posted_at, settlement_month, created_at, updated_at) values ` +
        `('receipt-draft', 'PT-TEST-2', 'receive', 'customer_receipt', '${CUSTOMER}', null, 'cash', 'van_phat', 5000000, 'draft', null, 'employee-sales', null, null, null, ${SEPT_SEC}, ${SEPT_SEC})`,
    );
    const refund = await answered(
      await createCashRefund(
        env,
        request({
          partnerId: CUSTOMER,
          voucherId: "receipt-draft",
          amount: 1_000_000,
          account: "cash",
        }),
        SEPT,
      ),
    );
    expect(refund).toMatchObject({ status: 400, error: "invalid_allocation" });
    expect(
      countWhere(
        db,
        "select count(*) as total from cash_voucher where category = 'customer_refund'",
      ),
    ).toBe(0);
  });

  it("F-9702ea0847: two concurrent film-sale receipts never allocate above the sale total", async () => {
    const race = freshRacePair("v3-money-film-race-");
    const raceDb = race.db;
    seedCore(raceDb);
    signIn("accountant");
    const sale = await answered(
      await createFilmSale(
        race.envA,
        request({
          buyer: "van_phat",
          partnerId: CUSTOMER,
          materialId: FILM,
          quantity: 10,
          unitPrice: 10_000,
        }),
        SEPT,
      ),
    );
    expect(sale.status).toBe(201);
    const saleRow = sale.sale as { id: string; total: number };
    expect(saleRow.total).toBe(108_000);
    const body = {
      category: "film_sale_receipt",
      partnerId: CUSTOMER,
      account: "cash",
      unit: "blowing_machine",
      amount: 108_000,
      allocations: [
        {
          referenceType: "film_sale",
          referenceId: saleRow.id,
          allocatedAmount: 108_000,
        },
      ],
    };
    const [first, second] = await Promise.all([
      createCashReceiptVoucher(race.envA, request(body), SEPT).then(answered),
      createCashReceiptVoucher(race.envB, request(body), SEPT).then(answered),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 400]);
    const sum = raceDb
      .prepare(
        "select coalesce(sum(allocated_amount), 0) as total from cash_voucher_line where reference_type = 'film_sale' and reference_id = ?",
      )
      .get(saleRow.id) as { total: number };
    expect(Number(sum.total)).toBeLessThanOrEqual(108_000);
  });

  it("F-397a6844ce: film sale and film purchase creation write change_log rows", async () => {
    const sale = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          partnerId: CUSTOMER,
          materialId: FILM,
          quantity: 10,
          unitPrice: 10_000,
        }),
        SEPT,
      ),
    );
    expect(sale.status).toBe(201);
    const saleId = (sale.sale as { id: string }).id;
    const purchase = await answered(
      await createFilmPurchase(
        env,
        request({
          seller: "tue_nhi",
          partnerId: TUE_NHI,
          materialId: FILM,
          quantity: 5,
          unitPrice: 10_000,
        }),
        SEPT,
      ),
    );
    expect(purchase.status).toBe(201);
    const purchaseId = (purchase.purchase as { id: string }).id;
    const saleLog = db
      .prepare(
        "select field, before, after from change_log where entity = 'blowing_film_sale' and entity_id = ?",
      )
      .all(saleId);
    expect(saleLog).toEqual([
      { field: "state", before: null, after: "posted" },
    ]);
    const purchaseLog = db
      .prepare(
        "select field, before, after from change_log where entity = 'film_purchase' and entity_id = ?",
      )
      .all(purchaseId);
    expect(purchaseLog).toEqual([
      { field: "state", before: null, after: "posted" },
    ]);
  });
});
