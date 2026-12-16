import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("../../access/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../access/public.ts")>(
    "../../access/public.ts",
  );
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

import {
  cancelScrapSale,
  createScrapSale,
  listScrapSales,
} from "./scrap-sales.ts";

const NOW = new Date("2026-09-15T03:00:00.000Z");
const SCRAP = "scrap-kg-trim";
const FILM = "film-plain-kg";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function signOut(): void {
  holders.session = null;
}

function request(body: unknown, method = "POST"): Request {
  return new Request("http://local/api/inventory/scrap-sales", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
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

describe("scrap sale paired stock and voucher", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-scrap-sale-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('${SCRAP}', 'NVL-00901', 'Phe lieu mang', 'phe lieu mang', 'scrap', 'kg', 'active', 1, 1), ` +
        `('${FILM}', 'NVL-00902', 'Mang goc', 'mang goc', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ` +
        `('ledger-van-phat', 'adjustment', '${SCRAP}', null, 'van_phat', 'kg', 100000000, 'adjustment', 'seed-van-phat', null, 'employee-director', 1), ` +
        `('ledger-blowing', 'adjustment', '${SCRAP}', null, 'blowing_machine', 'kg', 50000000, 'adjustment', 'seed-blowing', null, 'employee-director', 1)`,
    );
    signIn("accountant");
  });

  it("creates a paired KK adjustment and posted PT in van_phat and drops stock by the sold kilograms", async () => {
    const created = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "van_phat",
          quantity: 30,
          amount: 150000,
          account: "cash",
          note: "Ban phe",
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const sale = created.sale as {
      id: string;
      stockCode: string;
      voucherCode: string;
      quantity: number;
      amount: number;
      state: string;
    };
    expect(sale.stockCode).toMatch(/^KK-\d{4}-\d{3}$/);
    expect(sale.voucherCode).toMatch(/^PT-\d{4}-\d{3}$/);
    expect(sale.quantity).toBe(30);
    expect(sale.amount).toBe(150000);
    expect(sale.state).toBe("posted");

    expect(
      db
        .prepare(
          "select sum(quantity_micros) as total from stock_ledger_entry where material_id = ? and warehouse = 'van_phat'",
        )
        .get(SCRAP),
    ).toEqual({ total: 70_000_000 });
    const adjustment = db
      .prepare(
        "select code, book_quantity_micros, actual_quantity_micros, delta_micros from stock_adjustment where id = (select stock_adjustment_id from scrap_sale where id = ?)",
      )
      .get(sale.id) as {
      code: string;
      book_quantity_micros: number;
      actual_quantity_micros: number;
      delta_micros: number;
    };
    expect(adjustment.code).toBe(sale.stockCode);
    expect(adjustment).toMatchObject({
      book_quantity_micros: 100_000_000,
      actual_quantity_micros: 70_000_000,
      delta_micros: -30_000_000,
    });
    const voucher = db
      .prepare(
        "select code, category, unit, amount, state, partner_id, employee_id from cash_voucher where id = (select cash_voucher_id from scrap_sale where id = ?)",
      )
      .get(sale.id) as Record<string, unknown>;
    expect(voucher).toMatchObject({
      code: sale.voucherCode,
      category: "scrap_sale",
      unit: "van_phat",
      amount: 150000,
      state: "posted",
      partner_id: null,
      employee_id: null,
    });
    const link = db
      .prepare(
        "select stock_adjustment_id, cash_voucher_id from scrap_sale where id = ?",
      )
      .get(sale.id);
    expect(link).not.toBeNull();
  });

  it("creates a paired sale in blowing_machine with its own warehouse stock", async () => {
    const created = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "blowing_machine",
          quantity: 20,
          amount: 80000,
          account: "sacom",
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const sale = created.sale as { id: string; voucherCode: string };
    expect(sale.voucherCode).toMatch(/^PT-\d{4}-\d{3}$/);
    expect(
      db
        .prepare(
          "select sum(quantity_micros) as total from stock_ledger_entry where material_id = ? and warehouse = 'blowing_machine'",
        )
        .get(SCRAP),
    ).toEqual({ total: 30_000_000 });
    expect(
      db
        .prepare(
          "select sum(quantity_micros) as total from stock_ledger_entry where material_id = ? and warehouse = 'van_phat'",
        )
        .get(SCRAP),
    ).toEqual({ total: 100_000_000 });
    expect(
      db
        .prepare(
          "select unit from cash_voucher where id = (select cash_voucher_id from scrap_sale where id = ?)",
        )
        .get(sale.id),
    ).toEqual({ unit: "blowing_machine" });
  });

  it("refuses oversell, non-scrap items, and missing stock with clear codes", async () => {
    const oversell = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "van_phat",
          quantity: 500,
          amount: 1000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(oversell).toMatchObject({ status: 400, error: "negative_stock" });

    const notScrap = await answered(
      await createScrapSale(
        env,
        request({
          materialId: FILM,
          warehouse: "van_phat",
          quantity: 10,
          amount: 1000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(notScrap).toMatchObject({
      status: 400,
      error: "not_scrap_material",
    });
  });

  it("refuses sales and workshop_manager with 403", async () => {
    for (const role of ["sales", "workshop_manager"] as const) {
      signIn(role);
      const refused = await answered(
        await createScrapSale(
          env,
          request({
            materialId: SCRAP,
            warehouse: "van_phat",
            quantity: 10,
            amount: 1000,
            account: "cash",
          }),
          NOW,
        ),
      );
      expect(refused.status).toBe(403);
      const listed = await answered(
        await listScrapSales(
          env,
          new Request("http://local/api/inventory/scrap-sales"),
        ),
      );
      expect(listed.status).toBe(403);
    }
    signIn("accountant");
  });

  it("refuses a blowing_machine sale inside a settled month", async () => {
    db.exec(
      `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
        `('2026-09', 0, 0, 0, 0, 0, 'employee-director', 1)`,
    );
    const locked = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "blowing_machine",
          quantity: 10,
          amount: 1000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(locked).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const openUnit = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "van_phat",
          quantity: 10,
          amount: 1000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(openUnit.status).toBe(201);
  });

  it("cancels as a pair: stock restored, PT cancelled, second cancel refused, reason required", async () => {
    const created = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "van_phat",
          quantity: 30,
          amount: 150000,
          account: "cash",
        }),
        NOW,
      ),
    );
    const sale = created.sale as { id: string; voucherCode: string };

    const noReason = await answered(
      await cancelScrapSale(env, request({}), sale.id, NOW),
    );
    expect(noReason).toMatchObject({ status: 400, error: "missing_reason" });

    const missing = await answered(
      await cancelScrapSale(
        env,
        request({ reason: "huy" }),
        "no-such-sale",
        NOW,
      ),
    );
    expect(missing).toMatchObject({
      status: 404,
      error: "scrap_sale_not_found",
    });

    const cancelled = await answered(
      await cancelScrapSale(
        env,
        request({ reason: "Khach huy" }),
        sale.id,
        NOW,
      ),
    );
    expect(cancelled.status).toBe(200);
    const view = cancelled.sale as { state: string; cancelReason: string };
    expect(view).toMatchObject({ state: "cancel", cancelReason: "Khach huy" });
    expect(
      db
        .prepare(
          "select sum(quantity_micros) as total from stock_ledger_entry where material_id = ? and warehouse = 'van_phat'",
        )
        .get(SCRAP),
    ).toEqual({ total: 100_000_000 });
    expect(
      db
        .prepare("select state from cash_voucher where code = ?")
        .get(sale.voucherCode),
    ).toEqual({
      state: "cancel",
    });
    expect(
      db
        .prepare("select state, cancel_reason from scrap_sale where id = ?")
        .get(sale.id),
    ).toEqual({
      state: "cancel",
      cancel_reason: "Khach huy",
    });

    const again = await answered(
      await cancelScrapSale(env, request({ reason: "huy lai" }), sale.id, NOW),
    );
    expect(again).toMatchObject({
      status: 400,
      error: "invalid_voucher_state",
    });
  });

  it("lists paired sales with KK and PT codes", async () => {
    const created = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "van_phat",
          quantity: 10,
          amount: 50000,
          account: "cash",
          note: "Ban le",
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const listed = await answered(
      await listScrapSales(
        env,
        new Request("http://local/api/inventory/scrap-sales"),
      ),
    );
    expect(listed.status).toBe(200);
    const sales = (
      listed as unknown as {
        sales: Array<{
          stockCode: string;
          voucherCode: string;
          quantity: number;
          amount: number;
          state: string;
          materialName: string;
        }>;
      }
    ).sales;
    expect(sales).toHaveLength(1);
    const first = sales[0];
    if (first === undefined) throw new Error("the scrap sale list is empty");
    expect(first).toMatchObject({
      quantity: 10,
      amount: 50000,
      state: "posted",
      materialName: "Phe lieu mang",
    });
    expect(first.stockCode).toMatch(/^KK-/);
    expect(first.voucherCode).toMatch(/^PT-/);
  });

  it("filters the scrap sale list by warehouse with zero cross-warehouse leakage", async () => {
    const vanPhat = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "van_phat",
          quantity: 10,
          amount: 50000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(vanPhat.status).toBe(201);
    const blowing = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "blowing_machine",
          quantity: 5,
          amount: 20000,
          account: "sacom",
        }),
        NOW,
      ),
    );
    expect(blowing.status).toBe(201);

    type SaleView = { id: string; warehouse: string; quantity: number };
    const listedVan = await answered(
      await listScrapSales(
        env,
        new Request(
          "http://local/api/inventory/scrap-sales?warehouse=van_phat",
        ),
      ),
    );
    expect(listedVan.status).toBe(200);
    const vanSales = (listedVan as unknown as { sales: SaleView[] }).sales;
    expect(vanSales).toHaveLength(1);
    expect(vanSales[0]).toMatchObject({ warehouse: "van_phat", quantity: 10 });

    const listedBlowing = await answered(
      await listScrapSales(
        env,
        new Request(
          "http://local/api/inventory/scrap-sales?warehouse=blowing_machine",
        ),
      ),
    );
    expect(listedBlowing.status).toBe(200);
    const blowingSales = (listedBlowing as unknown as { sales: SaleView[] })
      .sales;
    expect(blowingSales).toHaveLength(1);
    expect(blowingSales[0]).toMatchObject({
      warehouse: "blowing_machine",
      quantity: 5,
    });

    const listedAll = await answered(
      await listScrapSales(
        env,
        new Request("http://local/api/inventory/scrap-sales"),
      ),
    );
    expect(listedAll.status).toBe(200);
    expect((listedAll as unknown as { sales: SaleView[] }).sales).toHaveLength(
      2,
    );
  });

  it("refuses an unknown warehouse on the scrap sale list", async () => {
    const refused = await answered(
      await listScrapSales(
        env,
        new Request(
          "http://local/api/inventory/scrap-sales?warehouse=kho_khac",
        ),
      ),
    );
    expect(refused).toMatchObject({ status: 400, error: "invalid_warehouse" });
  });

  it("requires sign-in", async () => {
    signOut();
    const denied = await answered(
      await createScrapSale(
        env,
        request({
          materialId: SCRAP,
          warehouse: "van_phat",
          quantity: 10,
          amount: 1000,
          account: "cash",
        }),
        NOW,
      ),
    );
    expect(denied.status).toBe(401);
    signIn("accountant");
  });

  it("lists 120 scrap sales while every statement binds at most 100 parameters", async () => {
    const COUNT = 120;
    const adjustmentValues: string[] = [];
    const voucherValues: string[] = [];
    const saleValues: string[] = [];
    for (let index = 0; index < COUNT; index += 1) {
      adjustmentValues.push(
        `('adj-cap-${index}', 'KK-CAP-${index}', '${SCRAP}', null, 'van_phat', 'kg', 1000000, 0, -1000000, null, 'employee-director', ${index + 1})`,
      );
      voucherValues.push(
        `('v-cap-${index}', 'PT-CAP-${index}', 'receive', 'scrap_sale', null, null, 'cash', 'van_phat', ${1000 + index}, 'posted', null, 'employee-director', 'employee-director', ${index + 1}, null, ${index + 1}, ${index + 1})`,
      );
      saleValues.push(
        `('s-cap-${index}', 'adj-cap-${index}', 'v-cap-${index}', '${SCRAP}', 'van_phat', 1000000, ${1000 + index}, 'posted', null, 'employee-director', ${index + 1}, ${index + 1})`,
      );
    }
    db.exec(
      `insert into stock_adjustment (id, code, material_id, product_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, note, created_by, created_at) values ` +
        adjustmentValues.join(","),
    );
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, created_by, posted_by, posted_at, settlement_month, created_at, updated_at) values ` +
        voucherValues.join(","),
    );
    db.exec(
      `insert into scrap_sale (id, stock_adjustment_id, cash_voucher_id, material_id, warehouse, quantity_micros, amount, state, note, created_by, created_at, updated_at) values ` +
        saleValues.join(","),
    );

    const counts: number[] = [];
    const rawPrepare = env.DB.prepare.bind(env.DB);
    const tracked = {
      ...env,
      DB: {
        ...env.DB,
        prepare: (sql: string) => {
          const statement = rawPrepare(sql) as unknown as {
            bind: (...args: unknown[]) => unknown;
            [key: string]: unknown;
          };
          const rawBind = statement.bind.bind(statement) as (
            ...args: unknown[]
          ) => unknown;
          return {
            ...statement,
            bind: (...args: unknown[]) => {
              counts.push(args.length);
              return rawBind(...args);
            },
          };
        },
      },
    } as unknown as Env;
    const listed = await answered(
      await listScrapSales(
        tracked,
        new Request("http://local/api/inventory/scrap-sales"),
      ),
    );
    expect(listed.status).toBe(200);
    const sales = (
      listed as unknown as {
        sales: Array<{ id: string; stockCode: string; voucherCode: string }>;
      }
    ).sales;
    expect(sales).toHaveLength(COUNT);
    for (const sale of sales) {
      const suffix = sale.id.replace("s-cap-", "");
      expect(sale.stockCode).toBe(`KK-CAP-${suffix}`);
      expect(sale.voucherCode).toBe(`PT-CAP-${suffix}`);
    }
    expect(counts.length).toBeGreaterThan(0);
    expect(Math.max(...counts)).toBeLessThanOrEqual(100);
  });
});
