import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshRacePair } from "../../../testing/race.ts";
import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import type { BoardColumn, WorkOrderView } from "../views/types.ts";
import { patchBoardWithOrder } from "../views/board-patch.ts";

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

import { productionBoard } from "./board.ts";
import { reportStage } from "./stages.ts";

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
let envB: Env;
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
  error?: string | undefined;
  order?: WorkOrderView;
  board?: { columns: BoardColumn[] };
}> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

const UNIT = 1_000_000;

function emptySales() {
  return { orders: [], byOrderId: new Map(), byLineId: new Map() };
}

function salesIndex(
  order: { paymentMode: string; orderReceivable: number } | null,
) {
  if (order === null) return emptySales();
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

function seedOrder(
  input: {
    origin?: string;
    salesOrderId?: string | null;
    salesOrderLineId?: string | null;
    productGroup?: string;
    quantityMicros?: number;
    state?: string;
  } = {},
): string {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values ('wo-1', 'SX-2611-001', ?, ?, ?, 'product-1', 'Tui', ?, 'no_print', null, ?, ?, null, null, 'employee-director', 10, 10, null, 10)",
  ).run(
    input.origin ?? "stock",
    input.salesOrderId ?? null,
    input.salesOrderLineId ?? null,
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

function seedScrapMaterial(): void {
  db.prepare(
    "insert into material (id, code, name, name_key, material_group, material_unit, kind, status, created_at, updated_at) " +
      "values ('scrap-1', 'PL-00001', 'Mang phe', 'mang phe', 'scrap', 'kg', 'laminated_film', 'active', 10, 10)",
  ).run();
}

function seedSalesCloseFixtures(): void {
  db.prepare(
    "insert into work_order_material (id, work_order_id, material_id, product_id, unit, warehouse, quantity_micros, created_at) " +
      "values ('wom-1', 'wo-1', 'material-1', null, 'kg', 'van_phat', ?, 1)",
  ).run(3 * UNIT);
  db.prepare(
    "insert into work_order_issue (id, work_order_id, kind, material_id, product_id, unit, quantity_micros, note, created_by, created_at) " +
      "values ('iss-1', 'wo-1', 'issue', 'material-1', null, 'kg', ?, null, 'employee-director', 1)",
  ).run(4 * UNIT);
  db.prepare(
    "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-1', 0, 2, 1)",
  ).run();
}

function stageOutput(): number {
  return (
    db
      .prepare(
        "select output_micros as output from work_order_stage where id = 'stage-wo-1-cut'",
      )
      .get() as { output: number }
  ).output;
}

function ledgerProduced(): number | null {
  const row = db
    .prepare(
      "select produced_micros as produced from sales_line_ledger where sales_order_line_id = 'line-1'",
    )
    .get() as { produced: number } | undefined;
  return row === undefined ? null : Number(row.produced);
}

function finishedStock(): number {
  return (
    db
      .prepare(
        "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where product_id = 'product-1'",
      )
      .get() as { total: number }
  ).total;
}

function boardBefore(): Promise<{ columns: BoardColumn[] }> {
  return productionBoard(env, request()).then(async (response) => {
    const body = (await response.json()) as {
      board: { columns: BoardColumn[] };
    };
    return body.board;
  });
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-report-flow-"));
  envB = env;
  db.exec("pragma foreign_keys = on");
  holders.session = sessionOf("director");
  holders.sales = emptySales();
});

describe("single-call stage report", () => {
  it("adds partial output in one call and matches the server board after patching", async () => {
    const id = seedOrder();
    seedStage("cut", 2);
    const before = await boardBefore();
    const result = await answered(
      await reportStage(
        env,
        request({ quantity: "3", complete: false }),
        id,
        "cut",
      ),
    );
    expect(result.status).toBe(200);
    expect(result.order?.state).toBe("in_progress");
    expect(result.order?.stages).toEqual([
      expect.objectContaining({
        stage: "cut",
        outputQuantity: 3,
        done: false,
      }),
    ]);
    expect(stageOutput()).toBe(3 * UNIT);
    expect(finishedStock()).toBe(3 * UNIT);
    const after = await boardBefore();
    expect(patchBoardWithOrder(before, result.order!)).toEqual(after);
  });

  it("reports output and completes the stage with one scrap weigh in one call", async () => {
    seedScrapMaterial();
    const id = seedOrder();
    seedStage("cut", 2, 900 * UNIT);
    seedStage("accessories", 3);
    const before = await boardBefore();
    const result = await answered(
      await reportStage(
        env,
        request({
          quantity: "100",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "1.5",
        }),
        id,
        "cut",
      ),
    );
    expect(result.status).toBe(200);
    expect(result.order?.state).toBe("in_progress");
    expect(result.order?.allStagesDone).toBe(false);
    expect(result.order?.stages).toEqual([
      expect.objectContaining({
        stage: "cut",
        outputQuantity: 1000,
        done: true,
        scrapQuantity: 1.5,
      }),
      expect.objectContaining({ stage: "accessories", done: false }),
    ]);
    const scrap = db
      .prepare(
        "select count(*) as total from stock_ledger_entry where move = 'scrap_in' and reference_id = ?",
      )
      .get(id) as { total: number };
    expect(scrap.total).toBe(1);
    expect(finishedStock()).toBe(100 * UNIT);
    const after = await boardBefore();
    expect(patchBoardWithOrder(before, result.order!)).toEqual(after);
  });

  it("auto-closes the final completed stage and applies every close ledger write once", async () => {
    const id = seedOrder({
      origin: "sales",
      salesOrderId: "sales-order-1",
      salesOrderLineId: "line-1",
      productGroup: "tui_ngcs",
      quantityMicros: 3 * UNIT,
    });
    seedStage("cut", 2);
    seedSalesCloseFixtures();
    const before = await boardBefore();
    const result = await answered(
      await reportStage(
        env,
        request({
          quantity: "3",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "0",
        }),
        id,
        "cut",
      ),
    );
    expect(result.status).toBe(200);
    expect(result.order?.state).toBe("done");
    expect(result.order?.allStagesDone).toBe(true);
    expect(finishedStock()).toBe(3 * UNIT);
    expect(
      (
        db.prepare("select state from work_order where id = ?").get(id) as {
          state: string;
        }
      ).state,
    ).toBe("done");
    const returns = db
      .prepare(
        "select count(*) as total from work_order_issue where work_order_id = ? and kind = 'issue_return'",
      )
      .get(id) as { total: number };
    expect(returns.total).toBe(1);
    expect(ledgerProduced()).toBe(3 * UNIT);
    const open = db
      .prepare(
        "select open_work_orders as open from sales_line_ledger where sales_order_line_id = 'line-1'",
      )
      .get() as { open: number };
    expect(Number(open.open)).toBe(1);
    const after = await boardBefore();
    expect(patchBoardWithOrder(before, result.order!)).toEqual(after);
  });

  it("keeps the close permission boundary for an accountant on the final stage", async () => {
    holders.session = sessionOf("accountant");
    const id = seedOrder();
    seedStage("cut", 2);
    const result = await answered(
      await reportStage(
        env,
        request({
          quantity: "3",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "0",
        }),
        id,
        "cut",
      ),
    );
    expect(result.status).toBe(200);
    expect(result.order?.state).toBe("in_progress");
    expect(result.order?.allStagesDone).toBe(true);
  });
});

describe("single-call stage report guards", () => {
  it("refuses a paused order without writing output or scrap", async () => {
    seedScrapMaterial();
    const id = seedOrder();
    seedStage("cut", 2);
    db.prepare(
      "update work_order_flag set paused_at = 11, pause_reason = 'Het mang' where work_order_id = 'wo-1'",
    ).run();
    const result = await answered(
      await reportStage(
        env,
        request({
          quantity: "3",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "1",
        }),
        id,
        "cut",
      ),
    );
    expect(result.status).toBe(400);
    expect(result.error).toBe("order_paused");
    expect(stageOutput()).toBe(0);
    expect(finishedStock()).toBe(0);
  });

  it("refuses a closed stage and keeps the previous report", async () => {
    seedScrapMaterial();
    const id = seedOrder();
    seedStage("cut", 2, 2 * UNIT, true);
    const result = await answered(
      await reportStage(
        env,
        request({
          quantity: "3",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "0",
        }),
        id,
        "cut",
      ),
    );
    expect(result.status).toBe(400);
    expect(result.error).toBe("stage_done");
    expect(stageOutput()).toBe(2 * UNIT);
    expect(finishedStock()).toBe(0);
  });

  it("refuses accessories above cut whole, with no output row left behind", async () => {
    const id = seedOrder();
    seedStage("cut", 2, 5 * UNIT, true);
    seedStage("accessories", 3);
    const result = await answered(
      await reportStage(
        env,
        request({ quantity: "6", complete: false }),
        id,
        "accessories",
      ),
    );
    expect(result.status).toBe(400);
    expect(result.error).toBe("accessory_above_cut");
    const row = db
      .prepare(
        "select output_micros as output from work_order_stage where stage = 'accessories'",
      )
      .get() as { output: number };
    expect(row.output).toBe(0);
  });

  it("refuses accessory completion under the settlement lock", async () => {
    holders.sales = salesIndex({
      paymentMode: "postpaid",
      orderReceivable: 100,
    });
    const id = seedOrder({
      origin: "sales",
      salesOrderId: "sales-order-1",
      salesOrderLineId: "line-1",
    });
    seedStage("cut", 2, 5 * UNIT, true);
    seedStage("accessories", 3, 5 * UNIT);
    const result = await answered(
      await reportStage(
        env,
        request({
          quantity: "0",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "0",
        }),
        id,
        "accessories",
      ),
    );
    expect(result.status).toBe(400);
    expect(result.error).toBe("gate2_receivable_unpaid");
  });

  it("refuses completion without output, scrap weigh, or scrap item", async () => {
    const id = seedOrder();
    seedStage("cut", 2);
    const noOutput = await answered(
      await reportStage(
        env,
        request({
          quantity: "",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "0",
        }),
        id,
        "cut",
      ),
    );
    expect(noOutput.error).toBe("stage_has_no_output");
    db.prepare(
      "update work_order_stage set output_micros = 2 where stage = 'cut'",
    ).run();
    const noScrap = await answered(
      await reportStage(
        env,
        request({
          quantity: "0",
          complete: true,
          scrapKind: "bad_kind",
          scrapQuantity: "0",
        }),
        id,
        "cut",
      ),
    );
    expect(noScrap.error).toBe("missing_scrap_weigh");
    const noScrapItem = await answered(
      await reportStage(
        env,
        request({
          quantity: "0",
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: "1",
        }),
        id,
        "cut",
      ),
    );
    expect(noScrapItem.error).toBe("scrap_item_missing");
    const row = db
      .prepare("select done_at from work_order_stage where stage = 'cut'")
      .get() as { done_at: number | null };
    expect(row.done_at).toBeNull();
  });
});

describe("single-call stage report races", () => {
  it("lets one racing completion win and applies output, scrap, and close exactly once", async () => {
    const race = freshRacePair("v3-report-flow-race-");
    db = race.db;
    env = race.envA;
    envB = race.envB;
    db.exec("pragma foreign_keys = on");
    seedScrapMaterial();
    const id = seedOrder();
    seedStage("cut", 2);
    const payload = {
      quantity: "1",
      complete: true,
      scrapKind: "laminated_film",
      scrapQuantity: "0.5",
    };
    const [first, second] = await Promise.all([
      reportStage(env, request(payload), id, "cut").then(answered),
      reportStage(envB, request(payload), id, "cut").then(answered),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    expect([first.error, second.error].filter(Boolean)).toEqual(["stage_done"]);
    expect(stageOutput()).toBe(1 * UNIT);
    expect(finishedStock()).toBe(1 * UNIT);
    const scrap = db
      .prepare(
        "select count(*) as total, coalesce(sum(quantity_micros), 0) as qty from stock_ledger_entry where move = 'scrap_in' and reference_id = ?",
      )
      .get(id) as { total: number; qty: number };
    expect(scrap.total).toBe(1);
    expect(scrap.qty).toBe(500_000);
    const state = db
      .prepare("select state from work_order where id = ?")
      .get(id) as { state: string };
    expect(state.state).toBe("done");
  });

  it("keeps every concurrent partial report exactly once in stage, ledger, and stock", async () => {
    const race = freshRacePair("v3-report-flow-partial-");
    db = race.db;
    env = race.envA;
    envB = race.envB;
    db.exec("pragma foreign_keys = on");
    const id = seedOrder();
    seedStage("cut", 2);
    const envs = [env, envB, env, envB];
    const results = await Promise.all(
      envs.map((each) =>
        reportStage(
          each,
          request({ quantity: "2", complete: false }),
          id,
          "cut",
        ).then(answered),
      ),
    );
    expect(results.map((entry) => entry.status)).toEqual([200, 200, 200, 200]);
    expect(stageOutput()).toBe(8 * UNIT);
    expect(finishedStock()).toBe(8 * UNIT);
  });
});
