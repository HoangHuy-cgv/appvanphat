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

const closeRace = vi.hoisted(() => ({
  db: null as DatabaseSync | null,
  armed: false,
  calls: 0,
}));

vi.mock("../../cash/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../cash/public.ts")>(
    "../../cash/public.ts",
  );
  return {
    ...actual,
    assertBlowingMonthOpen: async (
      env: Parameters<typeof actual.assertBlowingMonthOpen>[0],
      unit: Parameters<typeof actual.assertBlowingMonthOpen>[1],
      at: Parameters<typeof actual.assertBlowingMonthOpen>[2],
    ) => {
      const result = await actual.assertBlowingMonthOpen(env, unit, at);
      if (closeRace.armed) {
        closeRace.calls += 1;
        if (closeRace.calls === 1) {
          closeRace.db?.exec(
            "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
              "('2026-09', 0, 0, 0, 0, 0, 'employee-director', 1)",
          );
        }
      }
      return result;
    },
  };
});

import {
  cancelFilmSale,
  createFilmSale,
  toggleFilmSaleInvoiced,
  updateFilmSale,
} from "./blowing-sales.ts";

const NOW = new Date("2026-09-15T03:00:00.000Z");
const LATER = new Date("2026-10-20T03:00:00.000Z");
const FILM = "film-blown-kg";
const PARTNER = "partner-tue-nhi";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function request(body: unknown, method = "POST"): Request {
  return new Request("http://local/api/money/blowing/sales", {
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

describe("blowing film sales", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-blowing-sales-"));
    closeRace.db = db;
    closeRace.armed = false;
    closeRace.calls = 0;
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('${FILM}', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('${PARTNER}', 'DT-00326', 'Tuệ Nhi', 'tuệ nhi', 1, 'prepaid', 0, 'active', 1, 1)`,
    );
    signIn("accountant");
  });

  it("posts Vạn Phát with no partner and Tuệ Nhi with a required partner, both at 8% VAT", async () => {
    const vp = await answered(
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
    expect(vp.status).toBe(201);
    expect(vp.sale).toMatchObject({
      buyer: "van_phat",
      partnerId: null,
      quantity: 100,
      unitPrice: 10_000,
      subtotal: 1_000_000,
      vatRate: 8,
      vat: 80_000,
      total: 1_080_000,
      state: "posted",
    });
    expect((vp.sale as { code: string }).code).toMatch(/^BM-2609-\d{3}$/);

    const missingPartner = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "tue_nhi",
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(missingPartner).toMatchObject({
      status: 400,
      error: "invalid_partner",
    });

    const tn = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "tue_nhi",
          partnerId: PARTNER,
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(tn.status).toBe(201);
    expect(tn.sale).toMatchObject({
      buyer: "tue_nhi",
      partnerId: PARTNER,
      partnerName: "Tuệ Nhi",
      subtotal: 500_000,
      vat: 40_000,
      total: 540_000,
      state: "posted",
    });
    expect(
      db
        .prepare(
          "select move, warehouse, quantity_micros, reference_type from stock_ledger_entry",
        )
        .all(),
    ).toEqual([
      {
        move: "receipt",
        warehouse: "van_phat",
        quantity_micros: 100_000_000,
        reference_type: "film_purchase",
      },
    ]);
  });

  it("refuses invalid_film_sale and invalid_partner without writing a sale", async () => {
    const vpResell = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          partnerId: PARTNER,
          materialId: FILM,
          quantity: 1,
          unitPrice: 1,
        }),
        NOW,
      ),
    );
    expect(vpResell.status).toBe(201);
    expect(vpResell.sale).toMatchObject({
      buyer: "van_phat",
      partnerId: PARTNER,
    });
    db.exec(
      "update partner set status = 'inactive' where id = 'partner-tue-nhi'",
    );
    const inactiveVpPartner = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "van_phat",
          partnerId: PARTNER,
          materialId: FILM,
          quantity: 1,
          unitPrice: 1,
        }),
        NOW,
      ),
    );
    expect(inactiveVpPartner).toMatchObject({
      status: 400,
      error: "invalid_partner",
    });
    const inactivePartner = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "tue_nhi",
          partnerId: PARTNER,
          materialId: FILM,
          quantity: 1,
          unitPrice: 1,
        }),
        NOW,
      ),
    );
    expect(inactivePartner).toMatchObject({
      status: 400,
      error: "invalid_partner",
    });
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('wrong-group', 'NVL-00091', 'Phụ kiện', 'phu kien', 'accessory', 'kg', 'active', 1, 1), ` +
        `('wrong-unit', 'NVL-00092', 'Mang met', 'mang met', 'film', 'meter', 'active', 1, 1)`,
    );
    for (const body of [
      { buyer: "other", materialId: FILM, quantity: 1, unitPrice: 1 },
      { buyer: "van_phat", materialId: "missing", quantity: 1, unitPrice: 1 },
      {
        buyer: "van_phat",
        materialId: "wrong-group",
        quantity: 1,
        unitPrice: 1,
      },
      {
        buyer: "van_phat",
        materialId: "wrong-unit",
        quantity: 1,
        unitPrice: 1,
      },
      { buyer: "van_phat", materialId: FILM, quantity: 0, unitPrice: 1 },
      { buyer: "van_phat", materialId: FILM, quantity: 1, unitPrice: 0 },
    ]) {
      expect(
        await answered(await createFilmSale(env, request(body), NOW)),
      ).toMatchObject({
        status: 400,
        error: "invalid_film_sale",
      });
    }
    expect(
      db.prepare("select count(*) as total from blowing_film_sale").get(),
    ).toEqual({ total: 1 });
  });

  it("edits with a reason, records changed fields, and cancels as a terminal state", async () => {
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
    const sale = created.sale as { id: string };
    const missingReason = await answered(
      await updateFilmSale(
        env,
        request(
          {
            buyer: "van_phat",
            materialId: FILM,
            quantity: 200,
            unitPrice: 10_000,
          },
          "PATCH",
        ),
        sale.id,
        NOW,
      ),
    );
    expect(missingReason).toMatchObject({
      status: 400,
      error: "missing_reason",
    });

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
    expect(edited.sale).toMatchObject({
      quantity: 200,
      unitPrice: 11_000,
      subtotal: 2_200_000,
      vat: 176_000,
      total: 2_376_000,
      createdAt: NOW.toISOString(),
      month: "2026-09",
    });
    const changes = db
      .prepare(
        "select field, reason from change_log where entity = 'blowing_film_sale' order by id",
      )
      .all();
    expect(changes).toContainEqual({
      field: "quantity_micros",
      reason: "gia moi",
    });
    expect(changes).toContainEqual({ field: "unit_price", reason: "gia moi" });

    const cancelled = await answered(
      await cancelFilmSale(env, request({ reason: "huy ban" }), sale.id, LATER),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.sale).toMatchObject({
      state: "cancel",
      createdAt: NOW.toISOString(),
      month: "2026-09",
    });
    expect(
      db
        .prepare(
          "select created_at, updated_at from blowing_film_sale where id = ?",
        )
        .get(sale.id),
    ).toEqual({
      created_at: Math.floor(NOW.getTime() / 1000),
      updated_at: Math.floor(LATER.getTime() / 1000),
    });
    expect(
      await answered(
        await updateFilmSale(env, request({}, "PATCH"), sale.id, NOW),
      ),
    ).toMatchObject({
      status: 400,
      error: "invalid_film_sale_state",
    });
    expect(
      await answered(
        await cancelFilmSale(env, request({ reason: "lai" }), sale.id, NOW),
      ),
    ).toMatchObject({
      status: 400,
      error: "invalid_film_sale_state",
    });
  });

  it("returns film_sale_not_found for an unknown sale", async () => {
    expect(
      await answered(
        await cancelFilmSale(env, request({ reason: "x" }), "missing", NOW),
      ),
    ).toMatchObject({
      status: 404,
      error: "film_sale_not_found",
    });
  });

  it("refuses settled_month_locked on create, edit, and cancel", async () => {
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
    const sale = created.sale as { id: string };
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
        await updateFilmSale(
          env,
          request(
            {
              buyer: "van_phat",
              materialId: FILM,
              quantity: 2,
              unitPrice: 1,
              reason: "sua",
            },
            "PATCH",
          ),
          sale.id,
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
      db
        .prepare("select state from blowing_film_sale where id = ?")
        .get(sale.id),
    ).toEqual({ state: "posted" });
  });

  it("refuses a role without voucher authority", async () => {
    signIn("sales");
    const response = await createFilmSale(
      env,
      request({
        buyer: "van_phat",
        materialId: FILM,
        quantity: 1,
        unitPrice: 1,
      }),
      NOW,
    );
    expect(response.status).toBe(403);
    expect(
      db.prepare("select count(*) as total from blowing_film_sale").get(),
    ).toEqual({ total: 0 });
  });

  it("accepts seller/customerId aliases and exposes them on the view", async () => {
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
    expect(internal.sale).toMatchObject({
      buyer: "van_phat",
      seller: "van_phat",
      partnerId: null,
      customerId: null,
    });

    const resell = await answered(
      await createFilmSale(
        env,
        request({
          seller: "van_phat",
          customerId: PARTNER,
          materialId: FILM,
          quantity: 10,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(resell.status).toBe(201);
    expect(resell.sale).toMatchObject({
      buyer: "van_phat",
      seller: "van_phat",
      partnerId: PARTNER,
      customerId: PARTNER,
    });

    const tn = await answered(
      await createFilmSale(
        env,
        request({
          seller: "tue_nhi",
          customerId: PARTNER,
          materialId: FILM,
          quantity: 5,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(tn.status).toBe(201);
    expect(tn.sale).toMatchObject({
      buyer: "tue_nhi",
      seller: "tue_nhi",
      partnerId: PARTNER,
      customerId: PARTNER,
    });

    const missing = await answered(
      await createFilmSale(
        env,
        request({
          seller: "tue_nhi",
          materialId: FILM,
          quantity: 5,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(missing).toMatchObject({ status: 400, error: "invalid_partner" });
  });
});

describe("optimistic locking on film sale edits", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-blowing-sales-lock-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('${FILM}', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('${PARTNER}', 'DT-00326', 'Tuệ Nhi', 'tuệ nhi', 1, 'prepaid', 0, 'active', 1, 1)`,
    );
    signIn("accountant");
  });

  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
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
    const sale = created.sale as { id: string };
    const row = db
      .prepare(
        "select updated_at as updatedAt from blowing_film_sale where id = ?",
      )
      .get(sale.id) as {
      updatedAt: number;
    };
    const fresh = new Date(row.updatedAt * 1000).toISOString();
    const editBody = (updatedAt?: string): unknown => ({
      buyer: "van_phat",
      materialId: FILM,
      quantity: 200,
      unitPrice: 11_000,
      reason: "gia moi",
      ...(updatedAt === undefined ? {} : { updatedAt }),
    });

    const saved = await answered(
      await updateFilmSale(
        env,
        request(editBody(fresh), "PATCH"),
        sale.id,
        NOW,
      ),
    );
    expect(saved.status).toBe(200);

    db.prepare("update blowing_film_sale set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      sale.id,
    );
    const stale = await answered(
      await updateFilmSale(
        env,
        request(editBody(fresh), "PATCH"),
        sale.id,
        NOW,
      ),
    );
    expect(stale).toMatchObject({ status: 409, error: "concurrent_edit" });

    const legacy = await answered(
      await updateFilmSale(
        env,
        request(editBody(undefined), "PATCH"),
        sale.id,
        NOW,
      ),
    );
    expect(legacy.status).toBe(200);
  });
});

describe("blowing film sale invoice tracking", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-blowing-sales-invoice-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('${FILM}', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('${PARTNER}', 'DT-00326', 'Tuệ Nhi', 'tuệ nhi', 1, 'prepaid', 0, 'active', 1, 1)`,
    );
    signIn("accountant");
  });

  it("sets and clears invoice number on a posted sale, logs change_log, and rejects cancelled or unauthorized calls", async () => {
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
    const sale = created.sale as {
      id: string;
      invoiced: boolean;
      invoiceNumber: string | null;
    };
    expect(sale.invoiced).toBe(false);
    expect(sale.invoiceNumber).toBeNull();

    const setRes = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiced: true, invoiceNumber: "0009876" }),
        sale.id,
        LATER,
      ),
    );
    expect(setRes.status).toBe(200);
    expect(setRes.sale).toMatchObject({
      id: sale.id,
      invoiced: true,
      invoiceNumber: "0009876",
    });

    const logs = db
      .prepare(
        "select field, before, after from change_log where entity = 'blowing_film_sale' and entity_id = ? order by rowid",
      )
      .all(sale.id);
    expect(logs).toEqual([
      { field: "state", before: null, after: "posted" },
      { field: "invoiced", before: "false", after: "true" },
      { field: "invoice_number", before: "", after: "0009876" },
    ]);

    const clearRes = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiced: false, invoiceNumber: "ignored" }),
        sale.id,
        LATER,
      ),
    );
    expect(clearRes.status).toBe(200);
    expect(clearRes.sale).toMatchObject({
      id: sale.id,
      invoiced: false,
      invoiceNumber: null,
    });

    signIn("sales");
    const forbiddenRes = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiced: true, invoiceNumber: "0001111" }),
        sale.id,
        LATER,
      ),
    );
    expect(forbiddenRes.status).toBe(403);

    signIn("accountant");
    const cancelRes = await answered(
      await cancelFilmSale(
        env,
        request({ reason: "sai so lieu" }),
        sale.id,
        NOW,
      ),
    );
    expect(cancelRes.status).toBe(200);

    const onCancelled = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiced: true, invoiceNumber: "0002222" }),
        sale.id,
        LATER,
      ),
    );
    expect(onCancelled).toMatchObject({
      status: 400,
      error: "invalid_film_sale_state",
    });
  });

  it("refuses invoice toggle in a closed blowing month and writes nothing (F-90ec87a91c)", async () => {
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
    const sale = created.sale as { id: string };

    const openRes = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiced: true, invoiceNumber: "0009876" }),
        sale.id,
        LATER,
      ),
    );
    expect(openRes.status).toBe(200);

    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        "('2026-09', 0, 0, 0, 0, 0, 'employee-director', 1)",
    );

    const countLogs = () =>
      Number(
        (
          db
            .prepare(
              "select count(*) as n from change_log where entity = 'blowing_film_sale' and entity_id = ?",
            )
            .get(sale.id) as { n: number }
        ).n,
      );
    const logsBefore = countLogs();

    const closedRes = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiced: false }),
        sale.id,
        LATER,
      ),
    );
    expect(closedRes).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      db
        .prepare(
          "select invoiced, invoice_number as invoiceNumber from blowing_film_sale where id = ?",
        )
        .get(sale.id),
    ).toEqual({ invoiced: 1, invoiceNumber: "0009876" });
    expect(countLogs()).toBe(logsBefore);
  });

  it("rejects invoiced=true without a non-empty invoice number, auto-marks on a number, and clears on empty", async () => {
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
    const strictSale = (created.sale ?? {}) as { id: string };

    for (const body of [
      { invoiced: true },
      { invoiced: true, invoiceNumber: null },
      { invoiced: true, invoiceNumber: "" },
      { invoiced: true, invoiceNumber: "   " },
      {},
    ]) {
      const refused = await answered(
        await toggleFilmSaleInvoiced(env, request(body), strictSale.id, LATER),
      );
      expect(refused).toMatchObject({
        status: 400,
        error: "invalid_film_sale_state",
      });
    }
    expect(
      db
        .prepare(
          "select invoiced, invoice_number as invoiceNumber from blowing_film_sale where id = ?",
        )
        .get(strictSale.id),
    ).toEqual({ invoiced: 0, invoiceNumber: null });

    const autoMarked = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiceNumber: "  HD-00321  " }),
        strictSale.id,
        LATER,
      ),
    );
    expect(autoMarked.status).toBe(200);
    expect(autoMarked.sale).toMatchObject({
      id: strictSale.id,
      invoiced: true,
      invoiceNumber: "HD-00321",
    });

    const clearedByEmpty = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiceNumber: "" }),
        strictSale.id,
        LATER,
      ),
    );
    expect(clearedByEmpty.status).toBe(200);
    expect(clearedByEmpty.sale).toMatchObject({
      id: strictSale.id,
      invoiced: false,
      invoiceNumber: null,
    });
  });

  it("reverts a cancel and rejects when the month closes between pre-read and write", async () => {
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
    const sale = created.sale as { id: string };
    const purchase = db.prepare("select id from film_purchase").get() as {
      id: string;
    };
    const countLogs = () =>
      Number(
        (
          db
            .prepare(
              "select count(*) as n from change_log where entity = 'blowing_film_sale' and entity_id = ?",
            )
            .get(sale.id) as { n: number }
        ).n,
      );
    const logsBefore = countLogs();
    closeRace.db = db;
    closeRace.calls = 0;
    closeRace.armed = true;
    const raced = await answered(
      await cancelFilmSale(env, request({ reason: "huy" }), sale.id, NOW),
    );
    expect(raced).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      db
        .prepare("select state from blowing_film_sale where id = ?")
        .get(sale.id),
    ).toEqual({ state: "posted" });
    expect(
      db
        .prepare(
          "select move, quantity_micros as quantity from stock_ledger_entry where reference_id = ? order by move",
        )
        .all(purchase.id),
    ).toEqual([{ move: "receipt", quantity: 100_000_000 }]);
    expect(countLogs()).toBe(logsBefore);
  });

  it("reverts an invoice toggle and rejects when the month closes between pre-read and write", async () => {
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
    const sale = created.sale as { id: string };
    const countLogs = () =>
      Number(
        (
          db
            .prepare(
              "select count(*) as n from change_log where entity = 'blowing_film_sale' and entity_id = ?",
            )
            .get(sale.id) as { n: number }
        ).n,
      );
    const logsBefore = countLogs();
    closeRace.db = db;
    closeRace.calls = 0;
    closeRace.armed = true;
    const raced = await answered(
      await toggleFilmSaleInvoiced(
        env,
        request({ invoiced: true, invoiceNumber: "0009876" }),
        sale.id,
        LATER,
      ),
    );
    expect(raced).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      db
        .prepare(
          "select invoiced, invoice_number as invoiceNumber from blowing_film_sale where id = ?",
        )
        .get(sale.id),
    ).toEqual({ invoiced: 0, invoiceNumber: null });
    expect(countLogs()).toBe(logsBefore);
  });
});

describe("blowing document names: short on UI and CSV", () => {
  it("returns short partner/material names and keeps CSV short even when full names exist", async () => {
    const { db, env } = freshDatabase("v3-blowing-names-");
    closeRace.db = db;
    closeRace.armed = false;
    closeRace.calls = 0;
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into material (id, code, name, name_key, full_name, material_group, material_unit, status, created_at, updated_at) values ` +
        `('${FILM}', 'NVL-00090', 'Màng Thổi PE', 'mang thoi pe', 'Màng Thổi PE Đầy Đủ 40mic', 'film', 'kg', 'active', 1, 1)`,
    );
    db.exec(
      `insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('${PARTNER}', 'DT-00326', 'Tuệ Nhi', 'tuệ nhi', 'CÔNG TY TNHH TUỆ NHI', 1, 'prepaid', 0, 'active', 1, 1)`,
    );
    signIn("accountant");
    const created = await answered(
      await createFilmSale(
        env,
        request({
          buyer: "tue_nhi",
          partnerId: PARTNER,
          materialId: FILM,
          quantity: 50,
          unitPrice: 10_000,
        }),
        NOW,
      ),
    );
    expect(created.status).toBe(201);
    const sale = created.sale as {
      partnerName: string;
      partnerFullName: string;
      materialName: string;
      materialFullName: string;
    };
    expect(sale.partnerName).toBe("Tuệ Nhi");
    expect(sale.partnerFullName).toBe("CÔNG TY TNHH TUỆ NHI");
    expect(sale.materialName).toBe("Màng Thổi PE");
    expect(sale.materialFullName).toBe("Màng Thổi PE Đầy Đủ 40mic");

    const { toCsv } = await import("../../platform/public.ts");
    const { blowingDocumentsCsvColumns } =
      await import("../views/blowing/DocumentsTable.tsx");
    const csv = toCsv(blowingDocumentsCsvColumns, [
      {
        kind: "sale",
        row: created.sale as import("../../cash/public.ts").FilmSaleView,
      },
      {
        kind: "output",
        row: {
          id: "out-1",
          code: "SL-1",
          materialId: FILM,
          materialName: "Màng Thổi PE",
          materialFullName: "Màng Thổi PE Đầy Đủ 40mic",
          quantity: 10,
          note: null,
          createdBy: "e",
          createdAt: "2026-09-01T00:00:00.000Z",
          month: "2026-09",
        },
      },
    ]);
    expect(csv).toContain("Tuệ Nhi");
    expect(csv).toContain("Màng Thổi PE");
    expect(csv).not.toContain("CÔNG TY TNHH TUỆ NHI");
    expect(csv).not.toContain("Màng Thổi PE Đầy Đủ 40mic");
  });
});
