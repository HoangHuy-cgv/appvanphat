import type { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Env } from "../../platform/public.ts";
import {
  listFlagRows,
  listIssueRows,
  listLineWorkOrders,
  listMaterialRows,
  listStageRows,
  listWorkOrderRows,
  readWorkOrderRow,
} from "./store.ts";

let env: Env;
let db: DatabaseSync;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-production-store-"));
});

function emptyResultsEnv(): Env {
  return {
    ...env,
    DB: {
      prepare: () => {
        const prepared = {
          all: async () => ({}),
          bind: () => prepared,
        };
        return prepared;
      },
    },
  } as unknown as Env;
}

describe("production store reads", () => {
  it("returns empty lists for empty work order id batches", async () => {
    await expect(listMaterialRows(env, [])).resolves.toEqual([]);
    await expect(listIssueRows(env, [])).resolves.toEqual([]);
    await expect(listStageRows(env, [])).resolves.toEqual([]);
    await expect(listFlagRows(env, [])).resolves.toEqual([]);
  });

  it("returns null for a missing work order", async () => {
    await expect(readWorkOrderRow(env, "missing")).resolves.toBeNull();
  });

  it("reads stored laminate targets and list rows", async () => {
    db.prepare(
      "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
        "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
        "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', 'stock', null, null, 'product-1', 'Tui', " +
        "'tui_ngcs', 'no_print', null, 1000000, 'ready', null, null, 'employee-director', 10, 10, null, 10)",
    ).run();
    db.prepare(
      "update work_order set laminate_target_micros = 2500000 where id = 'wo-1'",
    ).run();
    const rows = await listWorkOrderRows(env);
    expect(rows[0]?.laminateTargetMicros).toBe(2_500_000);
    const one = await readWorkOrderRow(env, "wo-1");
    expect(one?.laminateTargetMicros).toBe(2_500_000);
  });

  it("handles driver results without a results array", async () => {
    const fake = emptyResultsEnv();
    await expect(listLineWorkOrders(fake, "line-1")).resolves.toEqual([]);
    await expect(listMaterialRows(fake, ["wo-1"])).resolves.toEqual([]);
    await expect(listIssueRows(fake, ["wo-1"])).resolves.toEqual([]);
    await expect(listStageRows(fake, ["wo-1"])).resolves.toEqual([]);
    await expect(listFlagRows(fake, ["wo-1"])).resolves.toEqual([]);
    await expect(listWorkOrderRows(fake)).resolves.toEqual([]);
  });
});
