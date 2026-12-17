import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../testing/db.ts";
import type { Env } from "../platform/public.ts";
import { routes } from "./routes.ts";

vi.mock("../access/public.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../access/public.ts")>()),
  resolveEmployeeSession: async () => ({
    actor: { userId: "warehouse-user", phone: null, name: "Warehouse" },
    role: "warehouse",
    employeeId: "employee-warehouse",
  }),
}));

function callRoute(env: Env, method: string, path: string, body?: unknown) {
  const route = routes.find(
    (entry) => entry.method === method && entry.path === path,
  );
  if (!route) throw new Error(`Missing route ${method} ${path}`);
  const raw = new Request(`http://local${path}`, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  return route.handler({ env, req: { raw } } as never);
}

describe("production slitting routes", () => {
  let fixture: ReturnType<typeof freshDatabase>;

  beforeEach(() => {
    fixture = freshDatabase("production-slitting-");
    fixture.db.exec(`
      insert into material (id, code, name, name_key, full_name, material_group, material_spec, material_unit, width_mm, thickness_mic, status, created_at, updated_at)
      values ('film-1', 'NVL-00100', 'PET', 'pet', 'PET', 'film', 'PET', 'meter', 1000, 12, 'active', 1, 1);
      insert into stock_ledger_entry (id, move, material_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at)
      values ('receipt-entry', 'receipt', 'film-1', 'van_phat', 'meter', 500000000, 'receipt', 'receipt-1', 'director', 1);
    `);
  });

  it("returns eligible rolls through the Production endpoint", async () => {
    const response = await callRoute(
      fixture.env,
      "GET",
      "/api/production/slit/sources",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sources: [
        { id: "film-1", name: "PET", widthMm: 1000, closingQuantity: 500 },
      ],
    });
  });

  it.each(["ready", "done", "cancel", "missing"])(
    "resolves a linked work order in state %s",
    async (state) => {
      if (state !== "missing") {
        fixture.db
          .prepare(
            `
        insert into work_order (id, code, origin, product_id, product_name, product_group, print_type, quantity_micros, state, done_at, created_by, created_at, updated_at)
        values ('order-1', 'SX-001', 'stock', 'product-1', 'Túi', 'tui_ngcs', 'no_print', 1000000, ?, ?, 'employee-director', 1, 1)
      `,
          )
          .run(state, state === "done" ? 1 : null);
      }
      const response = await callRoute(
        fixture.env,
        "POST",
        "/api/production/slit",
        {
          sourceMaterialId: "film-1",
          workOrderId: "order-1",
          lengthMeters: 100,
          targetWidthMm: 400,
          cutCount: 2,
          offcutWidthMm: 200,
        },
      );
      if (state === "ready") {
        expect(response.status).toBe(201);
        expect(await response.json()).toMatchObject({
          slit: { workOrderId: "order-1", workOrderCode: "SX-001" },
        });
      } else {
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({
          error: "invalid_work_order_state",
        });
        expect(
          fixture.db
            .prepare("select count(*) as count from stock_adjustment")
            .get(),
        ).toEqual({ count: 0 });
      }
    },
  );
});
