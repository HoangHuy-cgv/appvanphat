import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import {
  listMaterials,
  listProducts,
  readBomLines,
} from "../../catalog/public.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import {
  loadProductionScreenReads,
  productionScreen,
  readSalesIndex,
} from "./board.ts";
import { listFlagRows, listStageRows, listWorkOrderRows } from "./store.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("../../access/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../access/public.ts")>(
    "../../access/public.ts",
  );
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

function signIn(): void {
  holders.session = {
    actor: { userId: "user-director", phone: null, name: "director" },
    role: "director",
    employeeId: "employee-director",
  };
}

function seed(db: DatabaseSync): void {
  db.exec("pragma foreign_keys = on");
  db.exec(
    `insert into material (id, code, name, name_key, full_name, material_group, material_unit, kind, status, created_at, updated_at) values ` +
      `('material-film', 'NVL-00001', 'PET', 'pet', 'MÀNG PET', 'film', 'meter', null, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('product-1', 'SP-00001', 'Túi', 'tui', 'TÚI FULL', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'red', 9400, 1000, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ('bom-1', 'product-1', 'material-film', 1000000, 1)`,
  );
  db.exec(
    `insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, approved_at, done_at, updated_at) values ` +
      `('wo-1', 'SX-00001', 'stock', null, null, 'product-1', 'Túi', 'tui_ngcs', 'silk_screen', null, 1000000000, 'ready', null, null, 'employee-director', 10, 10, null, 10)`,
  );
  db.exec(
    `insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 10)`,
  );
  db.exec(
    `insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, claimed_at, done_at, scrap_kind, scrap_micros, reported_by, created_at, updated_at) values ` +
      `('stage-1', 'wo-1', 'cut', 1, 0, null, null, null, null, null, 10, 10)`,
  );
}

let db: DatabaseSync;
let env: Env;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-production-screen-budget-"));
  seed(db);
  signIn();
});

describe("production screen D1 query budget", () => {
  it("keeps old active work and scopes completed work to the selected month", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T03:00:00Z"));
    try {
      const previous = Date.parse("2026-11-15T03:00:00Z") / 1000;
      db.prepare(
        "insert into work_order (id, code, origin, product_id, product_name, product_group, print_type, quantity_micros, state, created_by, created_at, approved_at, done_at, updated_at) select 'wo-2', 'SX-00002', origin, product_id, product_name, product_group, print_type, quantity_micros, 'done', created_by, ?, ?, ?, ? from work_order where id = 'wo-1'",
      ).run(previous, previous, previous, previous);
      const read = async (query: string) => {
        const response = await productionScreen(
          env,
          new Request("http://local/api/production/screen" + query),
        );
        return (await response.json()) as {
          board: { columns: { cards: { orderCode: string }[] }[] };
          history: { code: string }[];
        };
      };
      const month = await read("");
      expect(
        month.board.columns
          .flatMap((column) => column.cards)
          .map((card) => card.orderCode),
      ).toEqual(["SX-00001"]);
      expect(month.history).toEqual([]);
      expect(
        (await read("?period=last_month")).history.map((row) => row.code),
      ).toEqual(["SX-00002"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads the whole screen in two D1 batches and matches the legacy read helpers", async () => {
    const tracked = trackQueries(env);
    const response = await productionScreen(
      tracked.env,
      new Request("http://local/api/production/screen"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      board: { columns: { column: string; cards: { orderCode: string }[] }[] };
      options: { materials: { id: string }[] };
    };
    expect(tracked.log.roundTrips).toBeLessThanOrEqual(2);
    expect(tracked.log.batches).toHaveLength(2);
    expect(tracked.log.batches.map((batch) => batch.sqls.length)).toEqual([
      6, 15,
    ]);
    expect(tracked.log.executedQueries.length).toBeLessThanOrEqual(21);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
    expect(
      body.board.columns
        .flatMap((column) => column.cards)
        .map((card) => card.orderCode),
    ).toEqual(["SX-00001"]);
    expect(body.options.materials.map((material) => material.id)).toEqual([
      "material-film",
    ]);

    const reads = await loadProductionScreenReads(env);
    const catalogList = await listProducts(env);
    expect(reads.rows).toEqual(await listWorkOrderRows(env));
    expect(reads.stages).toEqual(await listStageRows(env, ["wo-1"]));
    expect(reads.flags).toEqual(await listFlagRows(env, ["wo-1"]));
    expect(reads.sales).toEqual(await readSalesIndex(env));
    expect(reads.materials).toEqual(await listMaterials(env));
    expect(reads.catalogList).toEqual(catalogList);
    expect(reads.products).toEqual(
      new Map(catalogList.map((product) => [product.id, product])),
    );
    expect(reads.bom).toEqual(
      await readBomLines(
        env,
        catalogList.map((product) => product.id),
      ),
    );
  });
});
