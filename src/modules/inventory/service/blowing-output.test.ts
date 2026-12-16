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

import { adjustStock } from "./adjust.ts";
import { stockBalance } from "./balances.ts";
import { listBlowingOutputs, recordBlowingOutput } from "./blowing-output.ts";
import { stockCard } from "./stock-card.ts";

const NOW = new Date("2026-09-15T03:00:00.000Z");
const FILM = "film-blown-kg";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function request(body: unknown): Request {
  return new Request("http://local/api/inventory/blowing-output", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("blowing output", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-blowing-output-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
        `('${FILM}', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)`,
    );
    signIn("accountant");
  });

  it("writes exactly one production_in in blowing_machine and no van_phat row", async () => {
    const response = await recordBlowingOutput(
      env,
      request({ materialId: FILM, quantity: "120.5", note: "Cuoi ngay" }),
      NOW,
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      output: { id: string; code: string; quantity: number };
    };
    expect(body.output.code).toMatch(/^SL-2609-\d{3}$/);
    expect(body.output.quantity).toBe(120.5);

    const sources = db.prepare("select id from blowing_output").all();
    expect(sources).toEqual([{ id: body.output.id }]);
    const ledger = db
      .prepare(
        "select move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id from stock_ledger_entry where reference_type = 'blowing_output'",
      )
      .all();
    expect(ledger).toEqual([
      {
        move: "production_in",
        material_id: FILM,
        product_id: null,
        warehouse: "blowing_machine",
        unit: "kg",
        quantity_micros: 120_500_000,
        reference_type: "blowing_output",
        reference_id: body.output.id,
      },
    ]);
    expect(
      db
        .prepare(
          "select count(*) as total from stock_ledger_entry where warehouse = 'van_phat'",
        )
        .get(),
    ).toEqual({ total: 0 });

    const listed = await listBlowingOutputs(
      env,
      new Request("http://local/api/inventory/blowing-output"),
    );
    const listedBody = (await listed.json()) as {
      outputs: { code: string; materialName: string; month: string }[];
    };
    expect(listedBody.outputs).toHaveLength(1);
    expect(listedBody.outputs[0]).toMatchObject({
      code: body.output.code,
      materialName: "Mang thoi PE",
      month: "2026-09",
    });

    const balance = await stockBalance(
      env,
      new Request("http://local/api/inventory/stock-balance?period=all"),
    );
    expect(balance.status).toBe(200);
    const balanceBody = (await balance.json()) as {
      rows: { warehouse: string; closingQuantity: number }[];
    };
    expect(
      balanceBody.rows.find((row) => row.warehouse === "blowing_machine"),
    ).toMatchObject({ closingQuantity: 120.5 });

    const card = await stockCard(
      env,
      new Request(
        `http://local/api/inventory/stock-card/${FILM}?warehouse=blowing_machine`,
      ),
      FILM,
    );
    expect(card.status).toBe(200);
    const cardBody = (await card.json()) as {
      rows: { referenceCode: string; runningBalance: number }[];
    };
    expect(cardBody.rows).toEqual([
      expect.objectContaining({
        referenceCode: body.output.code,
        runningBalance: 120.5,
      }),
    ]);
  });

  it("refuses invalid_blowing_output for the wrong material or quantity", async () => {
    for (const body of [
      { materialId: "missing", quantity: 1 },
      { materialId: FILM, quantity: 0 },
      { materialId: FILM, quantity: -1 },
    ]) {
      const response = await recordBlowingOutput(env, request(body), NOW);
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe(
        "invalid_blowing_output",
      );
    }
    expect(
      db.prepare("select count(*) as total from blowing_output").get(),
    ).toEqual({ total: 0 });
    expect(
      db.prepare("select count(*) as total from stock_ledger_entry").get(),
    ).toEqual({ total: 0 });
  });

  it("refuses settled_month_locked and writes nothing", async () => {
    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        "('2026-09', 0, 0, 0, 0, 0, 'employee-director', 1)",
    );
    const response = await recordBlowingOutput(
      env,
      request({ materialId: FILM, quantity: 1 }),
      NOW,
    );
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe(
      "settled_month_locked",
    );
    expect(
      db.prepare("select count(*) as total from blowing_output").get(),
    ).toEqual({ total: 0 });
    expect(
      db.prepare("select count(*) as total from stock_ledger_entry").get(),
    ).toEqual({ total: 0 });
  });

  it("refuses a blowing stock adjustment in a settled month", async () => {
    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        "('2026-09', 0, 0, 0, 0, 0, 'employee-director', 1)",
    );
    const response = await adjustStock(
      env,
      new Request("http://local/api/inventory/adjust", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          itemId: FILM,
          warehouse: "blowing_machine",
          actualQuantity: 1,
        }),
      }),
      NOW,
    );
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe(
      "settled_month_locked",
    );
    expect(
      db.prepare("select count(*) as total from stock_adjustment").get(),
    ).toEqual({ total: 0 });
    expect(
      db.prepare("select count(*) as total from stock_ledger_entry").get(),
    ).toEqual({ total: 0 });

    const vanPhat = await adjustStock(
      env,
      new Request("http://local/api/inventory/adjust", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          itemId: FILM,
          warehouse: "van_phat",
          actualQuantity: 1.5,
        }),
      }),
      NOW,
    );
    expect(vanPhat.status).toBe(201);
    expect(
      db.prepare("select count(*) as total from stock_adjustment").get(),
    ).toEqual({ total: 1 });
    expect(
      db
        .prepare(
          "select count(*) as total from stock_ledger_entry where warehouse = 'van_phat'",
        )
        .get(),
    ).toEqual({ total: 1 });
  });

  it("rolls back the source row when the ledger insert fails", async () => {
    db.exec(
      "create trigger fail_output_ledger before insert on stock_ledger_entry begin select raise(abort, 'ledger failed'); end",
    );
    await expect(
      recordBlowingOutput(env, request({ materialId: FILM, quantity: 1 }), NOW),
    ).rejects.toThrow("ledger failed");
    expect(
      db.prepare("select count(*) as total from blowing_output").get(),
    ).toEqual({ total: 0 });
  });
});
