import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import type { BoardCard, BoardColumn } from "../views/types.ts";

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
import {
  approveWorkOrder,
  cancelWorkOrder,
  closeWorkOrder,
  createWorkOrder,
  editWorkOrder,
  issueMaterial,
} from "./orders.ts";
import {
  addStageOutput,
  claimWorkOrder,
  completeStage,
  correctStageOutput,
  pauseWorkOrder,
  resumeWorkOrder,
  setPriority,
} from "./stages.ts";

type Answer = {
  status: number;
  error?: string;
  order?: {
    state: string;
    stages: {
      stage: string;
      outputQuantity: number;
      done: boolean;
      scrapQuantity: number | null;
    }[];
  };
  board?: { columns: BoardColumn[] };
};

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

function salesIndex(
  order: { paymentMode: string; orderReceivable: number } | null,
) {
  if (order === null)
    return { orders: [], byOrderId: new Map(), byLineId: new Map() };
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

let env: Env;
let db: DatabaseSync;

function request(body: unknown = {}): Request {
  return new Request("http://local/api/production", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function answered(response: Response): Promise<Answer> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

function seedOrder(
  input: {
    id?: string;
    code?: string;
    state?: string;
    origin?: string;
    salesOrderId?: string | null;
    salesOrderLineId?: string | null;
    productGroup?: string;
    quantityMicros?: number;
  } = {},
): string {
  const id = input.id ?? "wo-1";
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values (?, ?, ?, ?, ?, 'product-1', 'Tui', ?, 'rotogravure', 'in_house', " +
      "?, ?, null, null, 'employee-director', 10, 10, null, 10)",
  ).run(
    id,
    input.code ?? "SX-2611-001",
    input.origin ?? "stock",
    input.salesOrderId ?? null,
    input.salesOrderLineId ?? null,
    input.productGroup ?? "tui_ngcs",
    input.quantityMicros ?? 1_000_000_000,
    input.state ?? "ready",
  );
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values (?, 0, null, null, 10)",
  ).run(id);
  return id;
}

function seedStage(
  orderId: string,
  stage: string,
  sequence: number,
  outputMicros = 0,
  done = false,
): void {
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 10, 10)",
  ).run(
    `stage-${orderId}-${stage}`,
    orderId,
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

function columnOf(
  board: { columns: BoardColumn[] } | undefined,
  column: string,
): BoardColumn {
  const found = board?.columns.find((entry) => entry.column === column);
  if (found === undefined) throw new Error(`missing ${column} column`);
  return found;
}

function everyCard(board: { columns: BoardColumn[] } | undefined): BoardCard[] {
  return board?.columns.flatMap((column) => column.cards) ?? [];
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-stages-"));
  db.exec("pragma foreign_keys = on");
  holders.session = sessionOf("director");
  holders.sales = salesIndex(null);
});

describe("stage running output", () => {
  it("adds the day-end number to one running total and keeps no per-day row", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    const first = await answered(
      await addStageOutput(env, request({ quantity: "900" }), id, "cut"),
    );
    expect(first.status).toBe(200);
    const second = await answered(
      await addStageOutput(env, request({ quantity: "50" }), id, "cut"),
    );
    expect(second.status).toBe(200);
    expect(
      second.order?.stages.find((stage) => stage.stage === "cut")
        ?.outputQuantity,
    ).toBe(950);
    const rows = db
      .prepare(
        "select count(*) as total, sum(output_micros) as output from work_order_stage where work_order_id = ? and stage = 'cut'",
      )
      .get(id) as { total: number; output: number };
    expect(rows).toEqual({ total: 1, output: 950_000_000 });
    expect(
      (
        db.prepare("select state from work_order where id = ?").get(id) as {
          state: string;
        }
      ).state,
    ).toBe("in_progress");
  });

  it("refuses an accessory total above the cut total and changes no row", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    seedStage(id, "accessories", 3);
    const refused = await answered(
      await addStageOutput(
        env,
        request({ quantity: "150" }),
        id,
        "accessories",
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("accessory_above_cut");
    const stage = db
      .prepare(
        "select output_micros from work_order_stage where work_order_id = ? and stage = 'accessories'",
      )
      .get(id) as { output_micros: number };
    expect(stage.output_micros).toBe(0);
    expect(
      (
        db.prepare("select count(*) as total from work_order_stage").get() as {
          total: number;
        }
      ).total,
    ).toBe(2);
  });

  it("refuses accessories before cut has any output", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    seedStage(id, "accessories", 3);
    const refused = await answered(
      await addStageOutput(env, request({ quantity: "10" }), id, "accessories"),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("cut_not_entered");
  });

  it("posts the product stock difference when a terminal stage is lowered", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    await addStageOutput(env, request({ quantity: "900" }), id, "cut");
    const corrected = await answered(
      await correctStageOutput(env, request({ quantity: "800" }), id, "cut"),
    );
    expect(corrected.status).toBe(200);
    const stock = db
      .prepare(
        "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where product_id = 'product-1'",
      )
      .get() as { total: number };
    expect(stock.total).toBe(800_000_000);
  });

  it("refuses a downward correction past the available finished-goods stock", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    await addStageOutput(env, request({ quantity: "900" }), id, "cut");
    db.prepare(
      "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, " +
        "reference_type, reference_id, reference_line_id, created_by, created_at) values " +
        "('consume-1', 'delivery', null, 'product-1', 'van_phat', 'piece', ?, 'delivery', 'dl-1', null, 'employee-director', 20)",
    ).run(-850_000_000);
    const refused = await answered(
      await correctStageOutput(env, request({ quantity: "800" }), id, "cut"),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("negative_stock");
    const stage = db
      .prepare(
        "select output_micros from work_order_stage where work_order_id = ? and stage = 'cut'",
      )
      .get(id) as { output_micros: number };
    expect(stage.output_micros).toBe(900_000_000);
    const stock = db
      .prepare(
        "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where product_id = 'product-1'",
      )
      .get() as { total: number };
    expect(stock.total).toBe(50_000_000);
    const allowed = await answered(
      await correctStageOutput(env, request({ quantity: "850" }), id, "cut"),
    );
    expect(allowed.status).toBe(200);
  });

  it("refuses lowering the cut total below the reported accessories", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    seedStage(id, "accessories", 3, 80_000_000);
    await addStageOutput(env, request({ quantity: "100" }), id, "cut");
    const refused = await answered(
      await correctStageOutput(env, request({ quantity: "50" }), id, "cut"),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("cut_below_accessories");
    const stage = db
      .prepare(
        "select output_micros from work_order_stage where work_order_id = ? and stage = 'cut'",
      )
      .get(id) as { output_micros: number };
    expect(stage.output_micros).toBe(100_000_000);
    const allowed = await answered(
      await correctStageOutput(env, request({ quantity: "80" }), id, "cut"),
    );
    expect(allowed.status).toBe(200);
  });

  it("accepts decimal meter output and correction on laminate for a piece product", async () => {
    const id = seedOrder();
    seedStage(id, "laminate", 1);
    seedStage(id, "cut", 2);
    const added = await answered(
      await addStageOutput(
        env,
        request({ quantity: "1250.5" }),
        id,
        "laminate",
      ),
    );
    expect(added.status).toBe(200);
    expect(
      added.order?.stages.find((stage) => stage.stage === "laminate")
        ?.outputQuantity,
    ).toBe(1250.5);
    const corrected = await answered(
      await correctStageOutput(
        env,
        request({ quantity: "1200.25" }),
        id,
        "laminate",
      ),
    );
    expect(corrected.status).toBe(200);
    expect(
      corrected.order?.stages.find((stage) => stage.stage === "laminate")
        ?.outputQuantity,
    ).toBe(1200.25);
  });
});

describe("stage money gate", () => {
  it("refuses a postpaid accessory report and changes no row", async () => {
    holders.sales = salesIndex({
      paymentMode: "postpaid",
      orderReceivable: 1_000_000,
    });
    const id = seedOrder({
      origin: "sales",
      salesOrderId: "sales-order-1",
      salesOrderLineId: "line-1",
    });
    seedStage(id, "cut", 2, 100_000_000);
    seedStage(id, "accessories", 3);
    const before = db
      .prepare(
        "select output_micros from work_order_stage where work_order_id = ? and stage = 'accessories'",
      )
      .get(id);
    const refused = await answered(
      await addStageOutput(env, request({ quantity: "10" }), id, "accessories"),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("gate2_receivable_unpaid");
    const after = db
      .prepare(
        "select output_micros from work_order_stage where work_order_id = ? and stage = 'accessories'",
      )
      .get(id);
    expect(after).toEqual(before);
    expect(
      (
        db
          .prepare("select count(*) as total from stock_ledger_entry")
          .get() as { total: number }
      ).total,
    ).toBe(0);
    expect(
      (
        db.prepare("select count(*) as total from change_log").get() as {
          total: number;
        }
      ).total,
    ).toBe(0);
  });

  it("refuses a prepaid accessory report and lets a credit order pass", async () => {
    holders.sales = salesIndex({
      paymentMode: "prepaid",
      orderReceivable: 500_000,
    });
    const id = seedOrder({
      origin: "sales",
      salesOrderId: "sales-order-1",
      salesOrderLineId: "line-1",
    });
    seedStage(id, "cut", 2, 100_000_000);
    seedStage(id, "accessories", 3);
    expect(
      (
        await answered(
          await addStageOutput(
            env,
            request({ quantity: "10" }),
            id,
            "accessories",
          ),
        )
      ).error,
    ).toBe("gate2_receivable_unpaid");
    holders.sales = salesIndex({
      paymentMode: "credit",
      orderReceivable: 500_000,
    });
    const passed = await answered(
      await addStageOutput(env, request({ quantity: "10" }), id, "accessories"),
    );
    expect(passed.status).toBe(200);
  });

  it("marks the current card when a later accessory step waits for settlement", async () => {
    holders.sales = salesIndex({
      paymentMode: "postpaid",
      orderReceivable: 900_000,
    });
    const id = seedOrder({
      origin: "sales",
      salesOrderId: "sales-order-1",
      salesOrderLineId: "line-1",
    });
    seedStage(id, "cut", 2, 100_000_000, true);
    seedStage(id, "accessories", 3);
    const answer = await answered(await productionBoard(env, request()));
    expect(everyCard(answer.board)).toHaveLength(1);
    const card = columnOf(answer.board, "accessories").cards[0];
    expect(card?.id).toBe(id);
    expect(card?.awaitingSettlement).toBe(true);
    expect(card?.active).toBe(false);
  });
});

describe("stage completion", () => {
  it("closes one stage on the tick, records one scrap weigh, and leaves the order open until close", async () => {
    seedScrapMaterial();
    const id = seedOrder();
    seedStage(id, "cut", 2, 900_000_000);
    seedStage(id, "accessories", 3, 900_000_000);
    const cut = await answered(
      await completeStage(
        env,
        request({ scrapKind: "laminated_film", scrapQuantity: "1.5" }),
        id,
        "cut",
      ),
    );
    expect(cut.status).toBe(200);
    expect(cut.order?.state).toBe("in_progress");
    const stored = db
      .prepare(
        "select done_at, scrap_kind, scrap_micros from work_order_stage where work_order_id = ? and stage = 'cut'",
      )
      .get(id) as {
      done_at: number | null;
      scrap_kind: string;
      scrap_micros: number;
    };
    expect(stored.done_at).not.toBeNull();
    expect(stored.scrap_kind).toBe("laminated_film");
    expect(stored.scrap_micros).toBe(1_500_000);
    const scrapMoves = db
      .prepare(
        "select count(*) as total from stock_ledger_entry where move = 'scrap_in' and reference_id = ?",
      )
      .get(id) as { total: number };
    expect(scrapMoves.total).toBe(1);

    const last = await answered(
      await completeStage(
        env,
        request({ scrapKind: "mono_film", scrapQuantity: "0" }),
        id,
        "accessories",
      ),
    );
    expect(last.status).toBe(200);
    expect(last.order?.state).toBe("in_progress");
    const board = await answered(await productionBoard(env, request()));
    expect(columnOf(board.board, "cut").cards).toHaveLength(0);
    expect(
      columnOf(board.board, "accessories").cards.map((card) => card.id),
    ).toEqual([id]);
    expect(columnOf(board.board, "accessories").cards[0]?.active).toBe(false);

    const closed = await answered(await closeWorkOrder(env, request(), id));
    expect(closed.status).toBe(200);
    expect(closed.order?.state).toBe("done");
    const after = await answered(await productionBoard(env, request()));
    expect(everyCard(after.board)).toHaveLength(0);
  });

  it("refuses a stage with no output and a stage already closed", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    const empty = await answered(
      await completeStage(
        env,
        request({ scrapKind: "laminated_film", scrapQuantity: "0" }),
        id,
        "cut",
      ),
    );
    expect(empty.error).toBe("stage_has_no_output");
    db.prepare(
      "update work_order_stage set output_micros = 100000000 where work_order_id = ? and stage = 'cut'",
    ).run(id);
    expect(
      (
        await answered(
          await completeStage(
            env,
            request({ scrapKind: "laminated_film", scrapQuantity: "0" }),
            id,
            "cut",
          ),
        )
      ).status,
    ).toBe(200);
    const again = await answered(
      await completeStage(
        env,
        request({ scrapKind: "laminated_film", scrapQuantity: "0" }),
        id,
        "cut",
      ),
    );
    expect(again.error).toBe("stage_done");
  });
});

describe("work order refusals", () => {
  it("refuses a stage report on a cancelled work order and leaves the output alone", async () => {
    const id = seedOrder({ state: "cancel" });
    seedStage(id, "cut", 2, 100_000_000);
    const refused = await answered(
      await addStageOutput(env, request({ quantity: "10" }), id, "cut"),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "invalid_work_order_state",
    });
    const stage = db
      .prepare(
        "select output_micros from work_order_stage where work_order_id = ? and stage = 'cut'",
      )
      .get(id) as { output_micros: number };
    expect(stage.output_micros).toBe(100_000_000);
  });

  it("refuses to cancel a work order once a stage reported output", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    const refused = await answered(
      await cancelWorkOrder(env, request({ reason: "huy" }), id),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "work_order_has_output",
    });
    expect(
      db.prepare("select state from work_order where id = ?").get(id),
    ).toEqual({ state: "ready" });
  });

  it("refuses a single film pouch instead of opening a work order with no step", async () => {
    db.prepare(
      "insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) " +
        "values ('material-1', 'NVL-00001', 'PET 12 mic', 'pet 12 mic', 'film', 'kg', 'active', 1, 1)",
    ).run();
    db.prepare(
      "insert into product (id, code, name, name_key, product_group, print_type, features, status, created_at, updated_at) " +
        "values ('product-sfp', 'SP-00009', 'Tui mot lop', 'tui mot lop', 'single_film_pouch', 'silk_screen', '[]', 'active', 1, 1)",
    ).run();
    db.prepare(
      "insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ('bom-sfp', 'product-sfp', 'material-1', 1000000, 1)",
    ).run();

    const line = {
      id: "line-sfp",
      productId: "product-sfp",
      route: null,
      quantityMicros: 10_000_000,
    };
    const view = {
      id: "sales-order-1",
      code: "DH-2611-001",
      state: "sale",
      paymentMode: "paid",
      orderReceivable: 0,
      customer: { id: "customer-1", code: "DT-00001", name: "Khach mot" },
      lines: [line],
    };
    holders.sales = {
      orders: [view],
      byOrderId: new Map([[view.id, view]]),
      byLineId: new Map([[line.id, { order: view, line }]]),
    };

    const refused = await answered(
      await createWorkOrder(
        env,
        request({ origin: "sales", salesOrderLineId: "line-sfp" }),
      ),
    );
    expect(refused).toMatchObject({ status: 400, error: "no_work_steps" });
    expect(
      db.prepare("select count(*) as total from work_order").get(),
    ).toEqual({ total: 0 });
  });

  it("refuses a stage name the order does not run", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    const missing = await answered(
      await completeStage(
        env,
        request({ scrapKind: "laminated_film", scrapQuantity: "0" }),
        id,
        "laminate",
      ),
    );
    expect(missing).toMatchObject({ status: 400, error: "stage_not_found" });
    expect(
      db
        .prepare(
          "select done_at from work_order_stage where work_order_id = ? and stage = 'cut'",
        )
        .get(id),
    ).toEqual({
      done_at: null,
    });
  });

  it("refuses a stage close that carries no scrap weigh", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    const refused = await answered(
      await completeStage(env, request({ scrapQuantity: "1" }), id, "cut"),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "missing_scrap_weigh",
    });
    expect(
      db
        .prepare(
          "select done_at from work_order_stage where work_order_id = ? and stage = 'cut'",
        )
        .get(id),
    ).toEqual({
      done_at: null,
    });
  });

  it("refuses a scrap weigh when its kind has no active scrap item", async () => {
    seedScrapMaterial();
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    const refused = await answered(
      await completeStage(
        env,
        request({ scrapKind: "mono_film", scrapQuantity: "1" }),
        id,
        "cut",
      ),
    );
    expect(refused).toMatchObject({ status: 400, error: "scrap_item_missing" });
    expect(
      db
        .prepare(
          "select count(*) as total from stock_ledger_entry where move = 'scrap_in'",
        )
        .get(),
    ).toEqual({
      total: 0,
    });
  });

  it("refuses a supplementary issue that names no active material", async () => {
    const id = seedOrder();
    const ghost = await answered(
      await issueMaterial(
        env,
        request({ materialId: "material-ghost", quantity: 1 }),
        id,
      ),
    );
    expect(ghost).toMatchObject({ status: 400, error: "invalid_material" });
    const unnamed = await answered(
      await issueMaterial(env, request({ quantity: 1 }), id),
    );
    expect(unnamed).toMatchObject({ status: 400, error: "invalid_material" });
    expect(
      db.prepare("select count(*) as total from stock_ledger_entry").get(),
    ).toEqual({ total: 0 });
  });
});

describe("order flags", () => {
  it("puts the priority tag on the one card and writes it into the history", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    seedStage(id, "accessories", 3);
    expect(
      (await answered(await setPriority(env, request({ priority: true }), id)))
        .status,
    ).toBe(200);
    const answer = await answered(await productionBoard(env, request()));
    expect(everyCard(answer.board)).toHaveLength(1);
    expect(columnOf(answer.board, "cut").cards[0]?.priority).toBe(true);
    const history = db
      .prepare(
        "select field, after from change_log where entity = 'work_order' and entity_id = ?",
      )
      .all(id) as { field: string; after: string }[];
    expect(history).toEqual([{ field: "priority", after: "1" }]);
    await setPriority(env, request({ priority: false }), id);
    const after = db
      .prepare(
        "select after from change_log where entity = 'work_order' and entity_id = ? order by id",
      )
      .all(id) as { after: string }[];
    expect(after.map((row) => row.after)).toEqual(["1", "0"]);
  });

  it("pauses the whole order, clears the claim, and refuses a report", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    seedStage(id, "accessories", 3);
    expect(
      (await answered(await claimWorkOrder(env, request(), id))).status,
    ).toBe(200);
    const paused = await answered(
      await pauseWorkOrder(env, request({ reason: "Het mang" }), id),
    );
    expect(paused.status).toBe(200);
    const answer = await answered(await productionBoard(env, request()));
    const card = columnOf(answer.board, "cut").cards[0];
    expect(card?.id).toBe(id);
    expect(card?.active).toBe(false);
    expect(card?.paused).toBe(true);
    expect(card?.pauseReason).toBe("Het mang");
    expect(
      (
        db
          .prepare(
            "select claimed_at from work_order_stage where work_order_id = ? and stage = 'cut'",
          )
          .get(id) as { claimed_at: number | null }
      ).claimed_at,
    ).toBeNull();
    const before = db
      .prepare(
        "select output_micros from work_order_stage where work_order_id = ? and stage = 'cut'",
      )
      .get(id);
    const refused = await answered(
      await addStageOutput(env, request({ quantity: "10" }), id, "cut"),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("order_paused");
    expect(
      db
        .prepare(
          "select output_micros from work_order_stage where work_order_id = ? and stage = 'cut'",
        )
        .get(id),
    ).toEqual(before);
    await resumeWorkOrder(env, request(), id);
    const resumed = await answered(await productionBoard(env, request()));
    const waiting = columnOf(resumed.board, "cut").cards[0];
    expect(waiting?.id).toBe(id);
    expect(waiting?.active).toBe(false);
    expect(waiting?.paused).toBe(false);
  });

  it("refuses a pause without a reason", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    const refused = await answered(
      await pauseWorkOrder(env, request({ reason: "" }), id),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("missing_reason");
  });

  it("sorts active before paused, paused newest first, then priority", async () => {
    const waiting = seedOrder({ id: "wo-wait", code: "SX-2611-010" });
    seedStage(waiting, "cut", 2);
    const active = seedOrder({ id: "wo-active", code: "SX-2611-011" });
    seedStage(active, "cut", 2, 10_000_000);
    db.prepare(
      "update work_order_stage set claimed_at = 11, updated_at = 11 where work_order_id = ?",
    ).run(active);
    const oldPaused = seedOrder({ id: "wo-old", code: "SX-2611-012" });
    seedStage(oldPaused, "cut", 2);
    db.prepare(
      "update work_order_flag set paused_at = 11, pause_reason = 'Ly do cu', updated_at = 11 where work_order_id = ?",
    ).run(oldPaused);
    const freshPaused = seedOrder({ id: "wo-fresh", code: "SX-2611-013" });
    seedStage(freshPaused, "cut", 2);
    db.prepare(
      "update work_order_flag set paused_at = 12, pause_reason = 'Ly do moi', updated_at = 12 where work_order_id = ?",
    ).run(freshPaused);
    const priority = seedOrder({ id: "wo-priority", code: "SX-2611-014" });
    seedStage(priority, "cut", 2);
    db.prepare(
      "update work_order_flag set priority = 1, updated_at = 11 where work_order_id = ?",
    ).run(priority);
    const answer = await answered(await productionBoard(env, request()));
    expect(
      columnOf(answer.board, "cut").cards.map((card: BoardCard) => card.id),
    ).toEqual(["wo-active", "wo-fresh", "wo-old", "wo-priority", "wo-wait"]);
  });
});

describe("claim", () => {
  it("claims a waiting card, stamps the current stage, and writes the history", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    const claimed = await answered(await claimWorkOrder(env, request(), id));
    expect(claimed.status).toBe(200);
    expect(
      (
        db
          .prepare(
            "select claimed_at from work_order_stage where work_order_id = ? and stage = 'cut'",
          )
          .get(id) as { claimed_at: number | null }
      ).claimed_at,
    ).not.toBeNull();
    const answer = await answered(await productionBoard(env, request()));
    expect(columnOf(answer.board, "cut").cards[0]?.active).toBe(true);
    const history = db
      .prepare(
        "select field, after from change_log where entity = 'work_order' and entity_id = ?",
      )
      .all(id) as { field: string; after: string }[];
    expect(history).toEqual([{ field: "claim", after: "cut" }]);
  });

  it("claiming a paused card clears the pause and turns it active", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2, 100_000_000);
    await pauseWorkOrder(env, request({ reason: "Het mang" }), id);
    const claimed = await answered(await claimWorkOrder(env, request(), id));
    expect(claimed.status).toBe(200);
    const answer = await answered(await productionBoard(env, request()));
    const card = columnOf(answer.board, "cut").cards[0];
    expect(card?.active).toBe(true);
    expect(card?.paused).toBe(false);
  });

  it("refuses a claim on a draft, on a closed stage plan, and under the settlement lock", async () => {
    const draft = seedOrder({
      id: "wo-draft-claim",
      code: "SX-2611-020",
      state: "draft",
    });
    seedStage(draft, "cut", 2);
    expect(
      (await answered(await claimWorkOrder(env, request(), draft))).error,
    ).toBe("invalid_work_order_state");
    holders.sales = salesIndex({
      paymentMode: "postpaid",
      orderReceivable: 700_000,
    });
    const locked = seedOrder({
      id: "wo-locked",
      code: "SX-2611-021",
      origin: "sales",
      salesOrderId: "sales-order-1",
      salesOrderLineId: "line-1",
    });
    seedStage(locked, "cut", 2, 100_000_000);
    seedStage(locked, "accessories", 3);
    db.prepare(
      "update work_order_stage set done_at = 30, scrap_kind = 'laminated_film', scrap_micros = 0, reported_by = 'employee-director' where work_order_id = ? and stage = 'cut'",
    ).run(locked);
    expect(
      (await answered(await claimWorkOrder(env, request(), locked))).error,
    ).toBe("gate2_receivable_unpaid");
  });

  it("lets the accountant claim on behalf of workers and still refuses the warehouse", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    holders.session = sessionOf("accountant");
    expect(
      (await answered(await claimWorkOrder(env, request(), id))).status,
    ).toBe(200);
    expect(
      (
        db
          .prepare(
            "select claimed_at from work_order_stage where work_order_id = ? and stage = 'cut'",
          )
          .get(id) as { claimed_at: number | null }
      ).claimed_at,
    ).not.toBeNull();
    holders.session = sessionOf("warehouse");
    const warehouseId = seedOrder({ id: "wo-wh", code: "SX-2611-022" });
    seedStage(warehouseId, "cut", 2);
    expect(
      (await answered(await claimWorkOrder(env, request(), warehouseId)))
        .status,
    ).toBe(403);
  });
});

describe("board and role access", () => {
  it("shows drafts in their own column and one card per order at its current stage", async () => {
    const draft = seedOrder({
      id: "wo-draft",
      code: "SX-2611-002",
      state: "draft",
    });
    seedStage(draft, "cut", 2);
    const live = seedOrder({ id: "wo-live", code: "SX-2611-003" });
    seedStage(live, "cut", 2);
    seedStage(live, "accessories", 3);
    const answer = await answered(await productionBoard(env, request()));
    expect(answer.board?.columns.map((column) => column.column)).toEqual([
      "draft",
      "laminate",
      "cut",
      "accessories",
    ]);
    expect(
      columnOf(answer.board, "draft").cards.map((card) => card.orderCode),
    ).toEqual(["SX-2611-002"]);
    expect(
      columnOf(answer.board, "cut").cards.map((card) => card.orderCode),
    ).toEqual(["SX-2611-003"]);
    expect(everyCard(answer.board)).toHaveLength(2);
  });

  it("lets the accountant claim, report, pause, resume, and complete, and refuses create, approve, close, priority, and correction", async () => {
    const id = seedOrder();
    seedStage(id, "cut", 2);
    holders.session = sessionOf("accountant");
    const entered = await answered(
      await addStageOutput(env, request({ quantity: "10" }), id, "cut"),
    );
    expect(entered.status).toBe(200);
    expect(
      (await answered(await claimWorkOrder(env, request(), id))).status,
    ).toBe(200);
    expect(
      (
        await answered(
          await pauseWorkOrder(env, request({ reason: "Het mang" }), id),
        )
      ).status,
    ).toBe(200);
    expect(
      (await answered(await resumeWorkOrder(env, request(), id))).status,
    ).toBe(200);
    expect(
      (
        await answered(
          await completeStage(
            env,
            request({ scrapKind: "mono_film", scrapQuantity: "0" }),
            id,
            "cut",
          ),
        )
      ).status,
    ).toBe(200);
    expect(
      (await answered(await createWorkOrder(env, request({ origin: "stock" }))))
        .status,
    ).toBe(403);
    expect(
      (await answered(await approveWorkOrder(env, request(), id))).status,
    ).toBe(403);
    expect(
      (await answered(await closeWorkOrder(env, request(), id))).status,
    ).toBe(403);
    expect(
      (await answered(await setPriority(env, request({ priority: true }), id)))
        .status,
    ).toBe(403);
    expect(
      (
        await answered(
          await correctStageOutput(env, request({ quantity: "9" }), id, "cut"),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        db.prepare("select count(*) as total from work_order").get() as {
          total: number;
        }
      ).total,
    ).toBe(1);
  });
});

describe("optimistic locking on work order edits", () => {
  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    const id = seedOrder({ state: "draft" });
    const row = db
      .prepare("select updated_at as updatedAt from work_order where id = ?")
      .get(id) as {
      updatedAt: number;
    };
    const fresh = new Date(row.updatedAt * 1000).toISOString();
    const editBody = (updatedAt?: string): unknown => ({
      note: "ghi chu lenh",
      ...(updatedAt === undefined ? {} : { updatedAt }),
    });

    const saved = await answered(
      await editWorkOrder(env, request(editBody(fresh)), id),
    );
    expect(saved.status).toBe(200);

    db.prepare("update work_order set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      id,
    );
    const stale = await answered(
      await editWorkOrder(env, request(editBody(fresh)), id),
    );
    expect(stale).toMatchObject({ status: 409, error: "concurrent_edit" });

    const legacy = await answered(
      await editWorkOrder(env, request(editBody(undefined)), id),
    );
    expect(legacy.status).toBe(200);
  });
});
