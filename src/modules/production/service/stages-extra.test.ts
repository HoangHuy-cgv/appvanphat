import type { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
  sales: null as unknown,
}));

vi.mock("../../access/public.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../access/public.ts")>();
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

vi.mock("./board.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./board.ts")>();
  return {
    ...actual,
    readSalesIndex: async () => holders.sales,
  };
});

import {
  claimWorkOrder,
  completeStage,
  correctStageOutput,
  pauseWorkOrder,
  reportStage,
  resumeWorkOrder,
  setPriority,
} from "./stages.ts";

const UNIT = 1_000_000;

function sessionOf(role: Role): {
  actor: Actor;
  role: Role;
  employeeId: string;
} {
  return {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

let env: Env;
let db: DatabaseSync;

function request(body: unknown = {}): Request {
  return new Request("http://local/api/production", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function answered(response: Response): Promise<{
  status: number;
  error?: string;
}> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

function seedOrder(
  input: {
    origin?: string;
    productGroup?: string;
    quantityMicros?: number;
    state?: string;
  } = {},
): string {
  const origin = input.origin ?? "stock";
  const sales = origin === "sales";
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', ?, ?, ?, 'product-1', 'Tui', ?, 'no_print', null, " +
      "?, ?, null, null, 'employee-director', 10, 10, null, 10)",
  ).run(
    origin,
    sales ? "sales-order-1" : null,
    sales ? "line-1" : null,
    input.productGroup ?? "tui_ngcs",
    input.quantityMicros ?? 10 * UNIT,
    input.state ?? "ready",
  );
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-1', 0, null, null, 10)",
  ).run();
  return "wo-1";
}

function seedStage(
  stage: string,
  sequence: number,
  outputMicros = 0,
  done = false,
): void {
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values (?, 'wo-1', ?, ?, ?, ?, ?, ?, ?, 10, 10)",
  ).run(
    `stage-wo-1-${stage}`,
    stage,
    sequence,
    outputMicros,
    done ? 20 : null,
    done ? "laminated_film" : null,
    done ? 0 : null,
    done ? "employee-director" : null,
  );
}

function salesIndex(order: {
  paymentMode: string;
  orderReceivable: number;
}): unknown {
  const view = {
    id: "sales-order-1",
    code: "DH-2611-001",
    paymentMode: order.paymentMode,
    orderReceivable: order.orderReceivable,
    customer: { id: "customer-1", code: "DT-00001", name: "Khach mot" },
    lines: [],
  };
  return {
    orders: [view],
    byOrderId: new Map([[view.id, view]]),
    byLineId: new Map(),
  };
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-stages-extra-"));
  db.exec("pragma foreign_keys = on");
  holders.session = sessionOf("director");
  holders.sales = { orders: [], byOrderId: new Map(), byLineId: new Map() };
});

describe("reportStage extra branches", () => {
  it("refuses an unknown stage name on the report route", async () => {
    const id = seedOrder();
    seedStage("cut", 2);
    const result = await answered(
      await reportStage(env, request({ quantity: "1" }), id, "bogus"),
    );
    expect(result.status).toBe(400);
    expect(result.error).toBe("stage_not_found");
  });

  it("reports laminate output on a laminated roll with meter stock", async () => {
    const id = seedOrder({
      origin: "sales",
      productGroup: "laminated_roll",
    });
    seedStage("laminate", 1);
    const result = await answered(
      await reportStage(env, request({ quantity: "2" }), id, "laminate"),
    );
    expect(result.status).toBe(200);
  });

  it("reports cut output on a laminated pouch", async () => {
    const id = seedOrder({
      origin: "sales",
      productGroup: "laminated_pouch",
    });
    seedStage("cut", 2);
    const cut = await answered(
      await reportStage(env, request({ quantity: "2" }), id, "cut"),
    );
    expect(cut.status).toBe(200);
  });

  it("reports accessory output under the cut target without posting finished stock", async () => {
    const id = seedOrder();
    seedStage("cut", 2, 5 * UNIT, true);
    seedStage("accessories", 3);
    const result = await answered(
      await reportStage(env, request({ quantity: "2" }), id, "accessories"),
    );
    expect(result.status).toBe(200);
    const row = db
      .prepare(
        "select output_micros as output from work_order_stage where stage = 'accessories'",
      )
      .get() as { output: number };
    expect(row.output).toBe(2 * UNIT);
    const finished = db
      .prepare(
        "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where product_id = 'product-1'",
      )
      .get() as { total: number };
    expect(finished.total).toBe(0);
  });

  it("reports a non-terminal stage on a group with no terminal step", async () => {
    const id = seedOrder({
      origin: "sales",
      productGroup: "single_film_pouch",
    });
    seedStage("cut", 2);
    const result = await answered(
      await reportStage(env, request({ quantity: "1" }), id, "cut"),
    );
    expect(result.status).toBe(200);
  });
});

describe("stage corrections and completion extras", () => {
  it("refuses a correction on a paused order and a correction above output", async () => {
    const id = seedOrder();
    seedStage("cut", 2, 5 * UNIT);
    const tooHigh = await answered(
      await correctStageOutput(env, request({ quantity: "9" }), id, "cut"),
    );
    expect(tooHigh.error).toBe("invalid_quantity");
    db.prepare(
      "update work_order_flag set paused_at = 11, pause_reason = 'Het mang' where work_order_id = 'wo-1'",
    ).run();
    const paused = await answered(
      await correctStageOutput(env, request({ quantity: "4" }), id, "cut"),
    );
    expect(paused.error).toBe("order_paused");
  });

  it("corrects accessory output and refuses it above the cut total", async () => {
    const id = seedOrder();
    seedStage("cut", 2, 5 * UNIT, true);
    seedStage("accessories", 3, 8 * UNIT);
    const refused = await answered(
      await correctStageOutput(
        env,
        request({ quantity: "7" }),
        id,
        "accessories",
      ),
    );
    expect(refused.error).toBe("accessory_above_cut");
    db.prepare(
      "update work_order_stage set output_micros = ? where stage = 'cut'",
    ).run(10 * UNIT);
    const allowed = await answered(
      await correctStageOutput(
        env,
        request({ quantity: "7" }),
        id,
        "accessories",
      ),
    );
    expect(allowed.status).toBe(200);
  });

  it("refuses completing accessories under the settlement lock", async () => {
    holders.sales = salesIndex({
      paymentMode: "postpaid",
      orderReceivable: 100,
    });
    const id = seedOrder({ origin: "sales" });
    seedStage("cut", 2, 5 * UNIT, true);
    seedStage("accessories", 3, 5 * UNIT);
    const result = await answered(
      await completeStage(
        env,
        request({ scrapKind: "laminated_film", scrapQuantity: "0" }),
        id,
        "accessories",
      ),
    );
    expect(result.error).toBe("gate2_receivable_unpaid");
  });
});

describe("claim, flags, pause and resume extras", () => {
  it("refuses claiming an order without any stage", async () => {
    const id = seedOrder();
    const result = await answered(await claimWorkOrder(env, request(), id));
    expect(result.error).toBe("invalid_work_order_state");
  });

  it("keeps setPriority idempotent when the flag is unchanged", async () => {
    const id = seedOrder();
    const result = await answered(
      await setPriority(env, request({ priority: false }), id),
    );
    expect(result.status).toBe(200);
  });

  it("refuses pausing a closed work order and resumes an unpaused one", async () => {
    const id = seedOrder();
    db.prepare(
      "update work_order set state = 'done', done_at = 20 where id = 'wo-1'",
    ).run();
    const paused = await answered(
      await pauseWorkOrder(env, request({ reason: "Het mang" }), id),
    );
    expect(paused.error).toBe("invalid_work_order_state");
    db.prepare("update work_order set state = 'ready' where id = 'wo-1'").run();
    const resumed = await answered(await resumeWorkOrder(env, request(), id));
    expect(resumed.status).toBe(200);
  });
});
