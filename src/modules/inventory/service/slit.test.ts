import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders: {
  session: { actor: Actor; role: Role; employeeId: string } | null;
} = {
  session: null,
};

vi.mock("../../access/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../access/public.ts")>(
    "../../access/public.ts",
  );
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

import { slitFilmRoll, slitSources } from "./slit.ts";
import { stockCard } from "./stock-card.ts";

const NOW = new Date("2026-09-15T03:00:00.000Z");
const SOURCE_FILM = "film-1000";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function request(body: unknown): Request {
  return new Request("http://local/api/inventory/slit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

type SlitResponse = {
  slit: {
    id: string;
    code: string;
    sourceMaterialId: string;
    targetMaterial: { id: string; code: string; name: string };
    offcutMaterial: { id: string; code: string; name: string } | null;
    lengthMeters: number;
    cutCount: number;
    targetQuantityMeters: number;
    offcutQuantityMeters: number;
  };
};

async function readSlitJson(response: Response): Promise<SlitResponse> {
  return response.json();
}

describe("slitFilmRoll", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    const fresh = freshDatabase("slit-");
    db = fresh.db;
    env = fresh.env;
    db.exec(`
      insert into material (id, code, name, name_key, full_name, material_group, material_spec, material_unit, width_mm, thickness_mic, is_offcut, status, created_at, updated_at)
      values
        ('${SOURCE_FILM}', 'NVL-00100', 'Màng PET 12mic 1000mm', 'mang pet 12mic 1000mm', 'Màng PET 12mic 1000mm', 'film', 'PET', 'meter', 1000, 12, 0, 'active', 1, 1),
        ('chemical-1', 'NVL-00101', 'Keo', 'keo', 'Keo', 'chemical', null, 'kg', null, null, 0, 'active', 1, 1);
      insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at)
      values ('init-1', 'receipt', '${SOURCE_FILM}', null, 'van_phat', 'meter', 2000000000, 'receipt', 'pn-1', 'director', 1);
    `);
  });

  it("lists only stocked, active film from the Vạn Phát warehouse", async () => {
    signIn("workshop_manager");
    db.exec(`
      insert into material (id, code, name, name_key, full_name, material_group, material_unit, width_mm, status, created_at, updated_at)
      values
        ('empty-film', 'NVL-00102', 'Empty film', 'empty film', 'Empty film', 'film', 'meter', 900, 'active', 1, 1),
        ('inactive-film', 'NVL-00103', 'Inactive film', 'inactive film', 'Inactive film', 'film', 'meter', 800, 'inactive', 1, 1);
      insert into stock_ledger_entry (id, move, material_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at)
      values
        ('inactive-stock', 'receipt', 'inactive-film', 'van_phat', 'meter', 5000000, 'receipt', 'pn-1', 'director', 1),
        ('chemical-stock', 'receipt', 'chemical-1', 'van_phat', 'kg', 5000000, 'receipt', 'pn-1', 'director', 1),
        ('elsewhere-stock', 'receipt', 'empty-film', 'blowing_machine', 'meter', 5000000, 'receipt', 'pn-1', 'director', 1);
    `);
    const response = await slitSources(
      env,
      new Request("http://local/api/production/slit/sources"),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sources: [
        {
          id: SOURCE_FILM,
          name: "Màng PET 12mic 1000mm",
          widthMm: 1000,
          closingQuantity: 2000,
        },
      ],
    });
  });

  it("denies the film source list to sales", async () => {
    signIn("sales");
    const response = await slitSources(
      env,
      new Request("http://local/api/production/slit/sources"),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "no_permission" });
  });

  it("refuses unauthorized roles and allows workshop_manager / accountant / director", async () => {
    signIn("sales");
    const denied = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: SOURCE_FILM,
        lengthMeters: 500,
        targetWidthMm: 400,
        cutCount: 2,
        offcutWidthMm: 200,
      }),
      NOW,
    );
    expect(denied.status).toBe(403);

    signIn("accountant");
    const ok = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: SOURCE_FILM,
        lengthMeters: 500,
        targetWidthMm: 400,
        cutCount: 2,
        offcutWidthMm: 200,
        note: "Chia cuộn đơn hàng",
      }),
      NOW,
    );
    expect(ok.status).toBe(201);
  });

  it("atomically deducts source meters, credits cut rolls and offcut roll, and reuses created materials", async () => {
    signIn("workshop_manager");
    const first = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: SOURCE_FILM,
        lengthMeters: 600,
        targetWidthMm: 400,
        cutCount: 2,
        offcutWidthMm: 200,
        note: "Lần 1",
      }),
      NOW,
    );
    expect(first.status).toBe(201);
    const firstBody = await readSlitJson(first);
    expect(firstBody.slit.lengthMeters).toBe(600);
    expect(firstBody.slit.targetQuantityMeters).toBe(1200);
    expect(firstBody.slit.offcutQuantityMeters).toBe(600);
    expect(firstBody.slit.offcutMaterial?.name).toContain("Cuộn dư 200mm");

    const targetId = firstBody.slit.targetMaterial.id;
    const offcutId = firstBody.slit.offcutMaterial!.id;

    // Second slit without offcut reuses the same target material
    const second = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: SOURCE_FILM,
        lengthMeters: 400,
        targetWidthMm: 400,
        cutCount: 2,
      }),
      NOW,
    );
    expect(second.status).toBe(201);
    const secondBody = await readSlitJson(second);
    expect(secondBody.slit.targetMaterial.id).toBe(targetId);
    expect(secondBody.slit.offcutMaterial).toBeNull();

    const balanceOf = (materialId: string) =>
      db
        .prepare(
          "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where warehouse = 'van_phat' and material_id = ?",
        )
        .get(materialId);

    // 2000 - 600 - 400 = 1000m
    expect(balanceOf(SOURCE_FILM)).toEqual({ total: 1000_000_000 });
    // 1200 + 800 = 2000m
    expect(balanceOf(targetId)).toEqual({ total: 2000_000_000 });
    // 600m
    expect(balanceOf(offcutId)).toEqual({ total: 600_000_000 });

    const offcutRow = db
      .prepare(
        "select is_offcut, width_mm, thickness_mic from material where id = ?",
      )
      .get(offcutId);
    expect(offcutRow).toEqual({
      is_offcut: 1,
      width_mm: 200,
      thickness_mic: 12,
    });
    expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
  });

  it.each([350, 400])(
    "allows only one overlapping slit when both read enough stock (second width %i)",
    async (secondWidth) => {
      signIn("workshop_manager");
      const batch = env.DB.batch.bind(env.DB);
      let arrivals = 0;
      let release!: () => void;
      const bothReady = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.spyOn(env.DB, "batch").mockImplementation(async (statements) => {
        if (statements.length === 4) {
          arrivals += 1;
          if (arrivals === 2) release();
          await bothReady;
        }
        return batch(statements);
      });

      const slit = (targetWidthMm: number) =>
        slitFilmRoll(
          env,
          request({
            sourceMaterialId: SOURCE_FILM,
            lengthMeters: 1200,
            targetWidthMm,
            cutCount: 2,
            offcutWidthMm: targetWidthMm === 350 ? 100 : 150,
          }),
          NOW,
        );
      const responses = await Promise.all([slit(350), slit(secondWidth)]);
      expect(arrivals).toBe(2);
      expect(responses.map((response) => response.status).sort()).toEqual([
        201, 400,
      ]);
      const rejected = responses.find((response) => response.status === 400);
      expect(await rejected?.json()).toEqual({ error: "negative_stock" });

      expect(
        db
          .prepare(
            "select sum(quantity_micros) as total from stock_ledger_entry where material_id = ?",
          )
          .get(SOURCE_FILM),
      ).toEqual({ total: 800_000_000 });
      expect(
        db
          .prepare(
            "select count(*) as count, sum(quantity_micros) as total from stock_ledger_entry where material_id <> ?",
          )
          .get(SOURCE_FILM),
      ).toEqual({ count: 2, total: 3600_000_000 });
      expect(
        db
          .prepare(
            "select book_quantity_micros, actual_quantity_micros from stock_adjustment",
          )
          .all(),
      ).toEqual([
        {
          book_quantity_micros: 2000_000_000,
          actual_quantity_micros: 800_000_000,
        },
      ]);
    },
  );

  it("records trim width, weighed scrap and the linked order in the adjustment", async () => {
    signIn("director");
    const resolveOrder = vi.fn().mockResolvedValue("LSX-123");
    const response = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: SOURCE_FILM,
        lengthMeters: 100,
        targetWidthMm: 400,
        cutCount: 2,
        offcutWidthMm: 180,
        trimScrapKg: 1.25,
        workOrderId: "order-1",
      }),
      NOW,
      resolveOrder,
    );
    expect(response.status).toBe(201);
    expect(resolveOrder).toHaveBeenCalledWith("order-1");
    const { slit } = await readSlitJson(response);
    expect(slit).toMatchObject({
      workOrderId: "order-1",
      workOrderCode: "LSX-123",
      trimWidthMm: 20,
      trimScrapKg: 1.25,
    });
    expect(db.prepare("select note from stock_adjustment").get()).toEqual({
      note: "LSX-123 · Biên 20mm · 1,25kg",
    });
    const card = await stockCard(
      env,
      new Request(
        `http://local/api/inventory/card/${SOURCE_FILM}?warehouse=van_phat`,
      ),
      SOURCE_FILM,
    );
    expect(card.status).toBe(200);
    expect(await card.json()).toMatchObject({
      rows: expect.arrayContaining([
        expect.objectContaining({
          referenceCode: slit.code,
          note: "LSX-123 · Biên 20mm · 1,25kg",
        }),
      ]),
    });
    expect(
      db
        .prepare(
          "select distinct reference_line_id from stock_ledger_entry where reference_type = 'adjustment'",
        )
        .all(),
    ).toEqual([{ reference_line_id: "order-1" }]);
  });

  it("refuses a missing linked order or negative trim weight before posting", async () => {
    signIn("director");
    const input = {
      sourceMaterialId: SOURCE_FILM,
      lengthMeters: 100,
      targetWidthMm: 400,
      cutCount: 2,
    };
    const missing = await slitFilmRoll(
      env,
      request({ ...input, workOrderId: "missing" }),
      NOW,
      async () => null,
    );
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: "invalid_work_order_state" });
    const invalidTrim = await slitFilmRoll(
      env,
      request({ ...input, trimScrapKg: -1 }),
      NOW,
    );
    expect(invalidTrim.status).toBe(400);
    expect(await invalidTrim.json()).toEqual({ error: "invalid_quantity" });
    expect(
      db.prepare("select count(*) as count from stock_adjustment").get(),
    ).toEqual({ count: 0 });
  });

  it("refuses invalid widths, non-film materials, and insufficient stock", async () => {
    signIn("director");
    const nonFilm = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: "chemical-1",
        lengthMeters: 100,
        targetWidthMm: 400,
        cutCount: 1,
      }),
      NOW,
    );
    expect(nonFilm.status).toBe(400);

    const tooWide = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: SOURCE_FILM,
        lengthMeters: 100,
        targetWidthMm: 450,
        cutCount: 2,
        offcutWidthMm: 150,
      }),
      NOW,
    );
    expect(tooWide.status).toBe(400);

    const overStock = await slitFilmRoll(
      env,
      request({
        sourceMaterialId: SOURCE_FILM,
        lengthMeters: 2500,
        targetWidthMm: 400,
        cutCount: 2,
      }),
      NOW,
    );
    expect(overStock.status).toBe(400);
  });
});
