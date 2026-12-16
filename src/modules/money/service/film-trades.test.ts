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
  cancelFilmSale,
  createFilmSale,
  updateFilmSale,
} from "./blowing-sales.ts";
import { readFilmSaleRecord } from "../../cash/public.ts";
import {
  cancelFilmPurchase,
  createFilmPurchase,
  syncFilmPurchaseForSale,
} from "./film-trades.ts";
import {
  blowingInternalDebtsBySeller,
  blowingReceivablesByPartner,
} from "./receivables.ts";
import { createCashReceiptVoucher } from "./vouchers.ts";

const NOW = new Date("2026-09-15T03:00:00.000Z");
const LATER = new Date("2026-10-20T03:00:00.000Z");
const FILM = "film-blown-kg";
const PARTNER = "partner-tue-nhi";
const CUSTOMER = "partner-customer";
const AT = Math.floor(NOW.getTime() / 1000);

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function request(body: unknown, method = "POST"): Request {
  return new Request("http://local/api/money/blowing/trades", {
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

function drainStock(db: DatabaseSync, micros: number): void {
  db.prepare(
    "insert into stock_ledger_entry (id, move, material_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ('drain-1', 'issue', ?, 'van_phat', 'kg', ?, 'film_purchase', 'drain', 'employee-accountant', ?)",
  ).run(FILM, -micros, AT);
}

function stockSummary(db: DatabaseSync, referenceId: string) {
  return db
    .prepare(
      "select move, count(*) as rows, sum(quantity_micros) as quantity from stock_ledger_entry where reference_id = ? group by move order by move",
    )
    .all(referenceId);
}

describe("film trade documents", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-film-trades-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('${FILM}', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('${PARTNER}', 'DT-00326', 'Tuệ Nhi', 'tuệ nhi', 1, 'prepaid', 0, 'active', 1, 1), ` +
        `('${CUSTOMER}', 'DT-00327', 'Khach le', 'khach le', 1, 'prepaid', 0, 'active', 1, 1)`,
    );
    signIn("accountant");
  });

  it("copies a Vạn Phát sale into one purchase and one stock receipt, then follows edit and cancel", async () => {
    const created = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          materialId: FILM,
          quantity: 100,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const sale = created.sale as { id: string; code: string };

    expect(
      db
        .prepare(
          "select seller, partner_id, film_sale_id, material_id, quantity_micros, unit_price, subtotal, vat_rate, vat_amount, total, warehouse, state from film_purchase",
        )
        .all(),
    ).toEqual([
      {
        seller: "blowing_machine",
        partner_id: null,
        film_sale_id: sale.id,
        material_id: FILM,
        quantity_micros: 100_000_000,
        unit_price: 10_000,
        subtotal: 1_000_000,
        vat_rate: 8,
        vat_amount: 80_000,
        total: 1_080_000,
        warehouse: "van_phat",
        state: "posted",
      },
    ]);
    const purchase = db
      .prepare("select id, created_at from film_purchase")
      .get() as {
      id: string;
      created_at: number;
    };
    expect(purchase.created_at).toBe(AT);
    expect(stockSummary(db, purchase.id)).toEqual([
      { move: "receipt", rows: 1, quantity: 100_000_000 },
    ]);
    const copyAgain = await answered(
      await createFilmPurchase(
        env,
        request({ seller: "blowing_machine", filmSaleId: sale.id }),
        NOW,
      ),
    );
    expect(copyAgain.status).toBe(200);
    expect(stockSummary(db, purchase.id)).toEqual([
      { move: "receipt", rows: 1, quantity: 100_000_000 },
    ]);

    const edited = await answered(
      await updateFilmSale(
        env,
        request(
          {
            buyer: "van_phat",
            materialId: FILM,
            quantity: 200,
            unitPrice: 11_000,
            reason: "gia moi",
          },
          "PATCH",
        ),
        sale.id,
        LATER,
      ),
    );
    expect(edited.status).toBe(200);
    expect(
      db
        .prepare(
          "select quantity_micros, unit_price, subtotal, vat_amount, total, state from film_purchase",
        )
        .get(),
    ).toEqual({
      quantity_micros: 200_000_000,
      unit_price: 11_000,
      subtotal: 2_200_000,
      vat_amount: 176_000,
      total: 2_376_000,
      state: "posted",
    });
    expect(stockSummary(db, purchase.id)).toEqual([
      { move: "film_purchase_cancel", rows: 1, quantity: -100_000_000 },
      { move: "receipt", rows: 2, quantity: 300_000_000 },
    ]);

    const cancelled = await answered(
      await cancelFilmSale(env, request({ reason: "huy ban" }), sale.id, LATER),
    );
    expect(cancelled.status).toBe(200);
    expect(db.prepare("select state from film_purchase").get()).toEqual({
      state: "cancel",
    });
    expect(stockSummary(db, purchase.id)).toEqual([
      { move: "film_purchase_cancel", rows: 2, quantity: -300_000_000 },
      { move: "receipt", rows: 2, quantity: 300_000_000 },
    ]);
    expect(
      db
        .prepare("select sum(quantity_micros) as total from stock_ledger_entry")
        .get(),
    ).toEqual({ total: 0 });
  });

  it("records a Tuệ Nhi sale to Vạn Phát directly, requires her partner, and reverses its receipt on cancel", async () => {
    const missing = await answered(
      await createFilmPurchase(
        env,
        request({
          seller: "tue_nhi",
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(missing).toMatchObject({ status: 400, error: "invalid_partner" });

    const created = await answered(
      await createFilmPurchase(
        env,
        request({
          seller: "tue_nhi",
          partnerId: PARTNER,
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    expect(created.purchase).toMatchObject({
      seller: "tue_nhi",
      partnerId: PARTNER,
      partnerName: "Tuệ Nhi",
      filmSaleId: null,
      quantity: 50,
      subtotal: 500_000,
      vat: 40_000,
      total: 540_000,
      state: "posted",
    });
    expect(
      db
        .prepare("select seller, partner_id, film_sale_id from film_purchase")
        .get(),
    ).toEqual({
      seller: "tue_nhi",
      partner_id: PARTNER,
      film_sale_id: null,
    });
    const purchase = db.prepare("select id from film_purchase").get() as {
      id: string;
    };
    expect(stockSummary(db, purchase.id)).toEqual([
      { move: "receipt", rows: 1, quantity: 50_000_000 },
    ]);

    const cancelled = await answered(
      await cancelFilmPurchase(
        env,
        request({ reason: "huy mua" }),
        purchase.id,
        LATER,
      ),
    );
    expect(cancelled.status).toBe(200);
    expect(db.prepare("select state from film_purchase").get()).toEqual({
      state: "cancel",
    });
    expect(
      db
        .prepare("select sum(quantity_micros) as total from stock_ledger_entry")
        .get(),
    ).toEqual({ total: 0 });
  });

  it("records van_phat resell and tue_nhi resell without a purchase copy and without moving stock", async () => {
    const resell = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          partnerId: CUSTOMER,
          materialId: FILM,
          quantity: 25,
          unitPrice: 12_000,
        }),
        NOW,
      ),
    );
    expect(resell.status).toBe(201);
    expect(resell.sale).toMatchObject({
      buyer: "van_phat",
      partnerId: CUSTOMER,
      partnerName: "Khach le",
      subtotal: 300_000,
      vat: 24_000,
      total: 324_000,
      state: "posted",
    });

    const channel = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "tue_nhi",
          partnerId: CUSTOMER,
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(channel.status).toBe(201);
    expect(channel.sale).toMatchObject({
      buyer: "tue_nhi",
      partnerId: CUSTOMER,
      partnerName: "Khach le",
      subtotal: 500_000,
      state: "posted",
    });

    expect(
      db.prepare("select count(*) as total from film_purchase").get(),
    ).toEqual({ total: 0 });
    expect(
      db.prepare("select count(*) as total from stock_ledger_entry").get(),
    ).toEqual({ total: 0 });
  });

  it("creates a blowing receivable for a credit partner sale and clears it with a film sale receipt", async () => {
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('partner-credit', 'DT-00328', 'Cong no', 'cong no', 1, 'credit', 0, 'active', 1, 1)`,
    );
    const created = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          partnerId: "partner-credit",
          materialId: FILM,
          quantity: 25,
          unitPrice: 12_000,
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const sale = created.sale as { id: string; code: string };

    const prepaid = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "tue_nhi",
          partnerId: CUSTOMER,
          materialId: FILM,
          quantity: 10,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(prepaid.status).toBe(201);

    let board = await blowingReceivablesByPartner(env);
    expect(board.total).toBe(324_000);
    expect(board.partners).toEqual([
      expect.objectContaining({
        partnerId: "partner-credit",
        channel: "van_phat",
        totalBilled: 324_000,
        totalPaid: 0,
        receivable: 324_000,
      }),
    ]);

    const foreign = await answered(
      await createCashReceiptVoucher(
        env,
        request({
          category: "film_sale_receipt",
          partnerId: CUSTOMER,
          account: "cash",
          unit: "blowing_machine",
          amount: 100_000,
          allocations: [
            {
              referenceType: "film_sale",
              referenceId: sale.id,
              allocatedAmount: 100_000,
            },
          ],
        }),
      ),
    );
    expect(foreign).toMatchObject({ status: 400, error: "invalid_allocation" });

    const over = await answered(
      await createCashReceiptVoucher(
        env,
        request({
          category: "film_sale_receipt",
          partnerId: "partner-credit",
          account: "cash",
          unit: "blowing_machine",
          amount: 400_000,
          allocations: [
            {
              referenceType: "film_sale",
              referenceId: sale.id,
              allocatedAmount: 400_000,
            },
          ],
        }),
      ),
    );
    expect(over).toMatchObject({
      status: 400,
      error: "allocation_exceeds_payable",
    });

    const receipt = await answered(
      await createCashReceiptVoucher(
        env,
        request({
          category: "film_sale_receipt",
          partnerId: "partner-credit",
          account: "cash",
          unit: "blowing_machine",
          amount: 324_000,
          allocations: [
            {
              referenceType: "film_sale",
              referenceId: sale.id,
              allocatedAmount: 324_000,
            },
          ],
        }),
      ),
    );
    expect(receipt.status).toBe(201);
    board = await blowingReceivablesByPartner(env);
    expect(board.total).toBe(0);
    expect(board.partners).toEqual([]);
  });

  it("refuses every film trade write in a settled blowing month", async () => {
    const sale = (
      await answered(
        await createFilmSale(
          env,
          request({
            buyer: "van_phat",
            materialId: FILM,
            quantity: 100,
            unitPrice: 10_000,
          }),
          NOW,
        ),
      )
    ).sale as { id: string };
    const purchase = (
      await answered(
        await createFilmPurchase(
          env,
          request({
            seller: "tue_nhi",
            partnerId: PARTNER,
            materialId: FILM,
            quantity: 50,
            unitPrice: 10_000,
          }),
          NOW,
        ),
      )
    ).purchase as { id: string };
    const customerSale = (
      await answered(
        await createFilmSale(
          env,
          request({
            buyer: "van_phat",
            partnerId: CUSTOMER,
            materialId: FILM,
            quantity: 25,
            unitPrice: 12_000,
          }),
          NOW,
        ),
      )
    ).sale as { id: string };
    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        "('2026-09', 0, 0, 0, 0, 0, 'employee-director', 1)",
    );

    expect(
      await answered(
        await createFilmSale(
          env,
          request({
            buyer: "van_phat",
            materialId: FILM,
            quantity: 1,
            unitPrice: 1,
          }),
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await answered(
        await createFilmPurchase(
          env,
          request({
            seller: "tue_nhi",
            partnerId: PARTNER,
            materialId: FILM,
            quantity: 1,
            unitPrice: 1,
          }),
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await answered(
        await createFilmSale(
          env,
          request({
            buyer: "tue_nhi",
            partnerId: CUSTOMER,
            materialId: FILM,
            quantity: 1,
            unitPrice: 1,
          }),
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await answered(
        await cancelFilmSale(env, request({ reason: "huy" }), sale.id, NOW),
      ),
    ).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      await answered(
        await cancelFilmPurchase(
          env,
          request({ reason: "huy" }),
          purchase.id,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await answered(
        await cancelFilmSale(
          env,
          request({ reason: "huy" }),
          customerSale.id,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      db
        .prepare(
          "select count(*) as total from film_purchase where state = 'posted'",
        )
        .get(),
    ).toEqual({ total: 2 });
    expect(
      db.prepare("select count(*) as total from stock_ledger_entry").get(),
    ).toEqual({ total: 2 });
  });

  it("routes two-tier debts: seller owes May thoi, credit customer owes seller", async () => {
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('partner-credit', 'DT-00328', 'Cong no', 'cong no', 1, 'credit', 0, 'active', 1, 1)`,
    );
    const internal = await answered(
      await createFilmSale(
        env,
        request({
          seller: "van_phat",
          customerId: null,
          materialId: FILM,
          quantity: 100,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(internal.status).toBe(201);
    const resell = await answered(
      await createFilmSale(
        env,
        request({
          seller: "van_phat",
          customerId: "partner-credit",
          materialId: FILM,
          quantity: 25,
          unitPrice: 12_000,
        }),
        NOW,
      ),
    );
    expect(resell.status).toBe(201);
    const tn = await answered(
      await createFilmSale(
        env,
        request({
          seller: "tue_nhi",
          customerId: "partner-credit",
          materialId: FILM,
          quantity: 10,
          unitPrice: 11_000,
        }),
        NOW,
      ),
    );
    expect(tn.status).toBe(201);

    const debts = await blowingInternalDebtsBySeller(env, "2026-09");
    expect(debts.total).toBe(1_080_000 + 324_000 + 118_800);
    expect(debts.sellers).toEqual([
      expect.objectContaining({
        seller: "van_phat",
        total: 1_080_000 + 324_000,
      }),
      expect.objectContaining({ seller: "tue_nhi", total: 118_800 }),
    ]);
    const vp = debts.sellers.find((entry) => entry.seller === "van_phat");
    expect(vp?.sales.map((sale) => sale.customerName)).toContain(
      "Vạn Phát (nội bộ)",
    );

    const receivables = await blowingReceivablesByPartner(env);
    expect(receivables.total).toBe(324_000 + 118_800);
  });

  it("scopes tier-1 internal debts to the selected month only", async () => {
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('partner-credit', 'DT-00328', 'Cong no', 'cong no', 1, 'credit', 0, 'active', 1, 1)`,
    );
    const sept = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          materialId: FILM,
          quantity: 100,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(sept.status).toBe(201);
    const oct = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        LATER,
      ),
    );
    expect(oct.status).toBe(201);
    const cancelled = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "tue_nhi",
          customerId: "partner-credit",
          materialId: FILM,
          quantity: 10,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(cancelled.status).toBe(201);
    const cancelId = (cancelled.sale as { id: string }).id;
    expect(
      await answered(
        await cancelFilmSale(
          env,
          request({ reason: "huy" }, "POST"),
          cancelId,
          NOW,
        ),
      ),
    ).toMatchObject({ status: 200 });

    const septDebts = await blowingInternalDebtsBySeller(env, "2026-09");
    expect(septDebts.total).toBe(1_080_000);
    expect(septDebts.sellers).toEqual([
      expect.objectContaining({ seller: "van_phat", total: 1_080_000 }),
    ]);

    const octDebts = await blowingInternalDebtsBySeller(env, "2026-10");
    expect(octDebts.total).toBe(540_000);
    expect(octDebts.sellers).toEqual([
      expect.objectContaining({ seller: "van_phat", total: 540_000 }),
    ]);
  });

  it("restores the purchase to posted when the sync reversal append is rejected", async () => {
    const created = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          materialId: FILM,
          quantity: 100,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const saleId = (created.sale as { id: string }).id;
    const purchase = db.prepare("select id from film_purchase").get() as {
      id: string;
    };
    drainStock(db, 60_000_000);
    const sale = await readFilmSaleRecord(env, saleId);
    expect(sale).not.toBeNull();
    const session = holders.session;
    expect(session).not.toBeNull();
    await expect(
      syncFilmPurchaseForSale(
        env,
        { ...sale!, state: "cancel" },
        session!.actor,
        session!.employeeId,
        LATER,
      ),
    ).rejects.toThrow();
    expect(db.prepare("select state from film_purchase").get()).toEqual({
      state: "posted",
    });
    expect(stockSummary(db, purchase.id)).toEqual([
      { move: "receipt", rows: 1, quantity: 100_000_000 },
    ]);
    expect(
      db
        .prepare("select sum(quantity_micros) as total from stock_ledger_entry")
        .get(),
    ).toEqual({ total: 40_000_000 });
  });

  it("restores the purchase to posted when the cancel reversal append is rejected", async () => {
    const created = await answered(
      await createFilmPurchase(
        env,
        request({
          seller: "tue_nhi",
          partnerId: PARTNER,
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const purchase = db.prepare("select id from film_purchase").get() as {
      id: string;
    };
    drainStock(db, 30_000_000);
    await expect(
      cancelFilmPurchase(
        env,
        request({ reason: "huy mua" }),
        purchase.id,
        LATER,
      ),
    ).rejects.toThrow();
    expect(db.prepare("select state from film_purchase").get()).toEqual({
      state: "posted",
    });
    expect(stockSummary(db, purchase.id)).toEqual([
      { move: "receipt", rows: 1, quantity: 50_000_000 },
    ]);
    expect(
      db
        .prepare("select sum(quantity_micros) as total from stock_ledger_entry")
        .get(),
    ).toEqual({ total: 20_000_000 });
  });
});
