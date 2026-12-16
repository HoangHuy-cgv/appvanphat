import type { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("../../access/public.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../access/public.ts")>();
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

import {
  planFor,
  producedMicrosOf,
  productionBoard,
  stageTargetMicros,
} from "./board.ts";
import type { StageRow, WorkOrderRow } from "./store.ts";
import type { BoardCard, BoardColumn } from "../views/types.ts";

const UNIT = 1_000_000;

let env: Env;
let db: DatabaseSync;

function request(): Request {
  return new Request("http://local/api/production/board");
}

function orderRow(overrides: Partial<WorkOrderRow> = {}): WorkOrderRow {
  return {
    id: "wo-1",
    code: "SX-1",
    origin: "stock",
    salesOrderId: null,
    salesOrderLineId: null,
    productId: "product-1",
    productName: "Tui",
    productGroup: "tui_ngcs",
    printType: "no_print",
    route: null,
    quantityMicros: 10 * UNIT,
    laminateTargetMicros: null,
    state: "ready",
    note: null,
    reworkOfId: null,
    createdBy: "employee-director",
    createdAt: new Date(10),
    approvedAt: new Date(10),
    doneAt: null,
    updatedAt: new Date(10),
    ...overrides,
  };
}

function stageRow(overrides: Partial<StageRow> = {}): StageRow {
  return {
    id: "stage-1",
    workOrderId: "wo-1",
    stage: "cut",
    sequence: 2,
    outputMicros: 0,
    claimedAt: null,
    doneAt: null,
    scrapKind: null,
    scrapMicros: null,
    reportedBy: null,
    createdAt: new Date(10),
    updatedAt: new Date(10),
    ...overrides,
  };
}

function seedCatalog(): void {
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
}

function seedOrder(
  id: string,
  input: {
    code?: string;
    productId?: string;
    state?: string;
    quantityMicros?: number;
    createdAt?: number;
  } = {},
): void {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values (?, ?, 'stock', null, null, ?, 'Tui', 'tui_ngcs', 'no_print', null, " +
      "?, ?, null, null, 'employee-director', ?, 10, null, 10)",
  ).run(
    id,
    input.code ?? `SX-${id}`,
    input.productId ?? "product-1",
    input.quantityMicros ?? 10 * UNIT,
    input.state ?? "ready",
    input.createdAt ?? 10,
  );
}

function seedFlag(
  id: string,
  input: {
    priority?: boolean;
    pausedAt?: number | null;
    pauseReason?: string | null;
  } = {},
): void {
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values (?, ?, ?, ?, 10)",
  ).run(
    id,
    input.priority ? 1 : 0,
    input.pausedAt ?? null,
    input.pauseReason ?? (input.pausedAt != null ? "Het mang" : null),
  );
}

function seedStage(
  orderId: string,
  stage: string,
  sequence: number,
  input: { outputMicros?: number; claimedAt?: number | null } = {},
): void {
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, claimed_at, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, null, null, null, null, 10, 10)",
  ).run(
    `stage-${orderId}-${stage}`,
    orderId,
    stage,
    sequence,
    input.outputMicros ?? 0,
    input.claimedAt ?? null,
  );
}

async function board(): Promise<BoardColumn[]> {
  const response = await productionBoard(env, request());
  const body = (await response.json()) as {
    board: { columns: BoardColumn[] };
  };
  return body.board.columns;
}

function cardsIn(columns: BoardColumn[], name: string): BoardCard[] {
  return columns.find((column) => column.column === name)?.cards ?? [];
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-board-extra-"));
  db.exec("pragma foreign_keys = on");
  holders.session = {
    actor: { userId: "user-director", phone: null, name: "director" },
    role: "director",
    employeeId: "employee-director",
  };
  seedCatalog();
});

describe("board pure helpers", () => {
  it("reads produced micros from the terminal stage and target from the cut row", () => {
    const roll = orderRow({ productGroup: "laminated_roll" });
    expect(
      producedMicrosOf(roll, [
        stageRow({ stage: "laminate", outputMicros: 5 * UNIT }),
      ]),
    ).toBe(5 * UNIT);
    expect(producedMicrosOf(orderRow(), [])).toBe(0);

    const order = orderRow({ quantityMicros: 8 * UNIT });
    expect(stageTargetMicros(order, [], "accessories")).toBe(8 * UNIT);
    expect(
      stageTargetMicros(
        order,
        [stageRow({ stage: "cut", outputMicros: 3 * UNIT })],
        "accessories",
      ),
    ).toBe(3 * UNIT);
    expect(stageTargetMicros(order, [], "cut")).toBeNull();
  });

  it("returns no stage plan when the product is missing", () => {
    expect(planFor(undefined, "stock", null)).toEqual([]);
  });
});

describe("production board extra placement and ordering", () => {
  it("orders active, paused, priority, newer, and code-tied cards", async () => {
    seedOrder("active-a", { code: "SX-A", createdAt: 10 });
    seedFlag("active-a");
    seedStage("active-a", "cut", 2, { claimedAt: 100 });

    seedOrder("active-b", { code: "SX-B", createdAt: 10 });
    seedFlag("active-b", { priority: true });
    seedStage("active-b", "cut", 2, { claimedAt: 101 });

    seedOrder("paused-old", { code: "SX-C", createdAt: 20 });
    seedFlag("paused-old", { pausedAt: 100 });
    seedStage("paused-old", "cut", 2);

    seedOrder("paused-new", { code: "SX-D", createdAt: 20 });
    seedFlag("paused-new", { pausedAt: 200 });
    seedStage("paused-new", "cut", 2);

    seedOrder("priority", { code: "SX-E", createdAt: 20 });
    seedFlag("priority", { priority: true });
    seedStage("priority", "cut", 2);

    seedOrder("newer", { code: "SX-F", createdAt: 30 });
    seedFlag("newer");
    seedStage("newer", "cut", 2);

    seedOrder("code-high", { code: "SX-H", createdAt: 30 });
    seedFlag("code-high");
    seedStage("code-high", "cut", 2);

    const cards = cardsIn(await board(), "cut");
    expect(cards.map((card) => card.id)).toEqual([
      "active-b",
      "active-a",
      "paused-new",
      "paused-old",
      "priority",
      "code-high",
      "newer",
    ]);
  });

  it("places draft laminate suggestions and explicit laminate targets", async () => {
    seedOrder("draft-suggest", { state: "draft" });
    seedFlag("draft-suggest");
    seedStage("draft-suggest", "laminate", 1);

    seedOrder("draft-missing-product", {
      state: "draft",
      productId: "missing-product",
    });
    seedFlag("draft-missing-product");
    seedStage("draft-missing-product", "laminate", 1);

    seedOrder("draft-plain", { state: "draft" });
    seedFlag("draft-plain");

    seedOrder("laminate-nosuggest", {});
    seedFlag("laminate-nosuggest");
    db.prepare(
      "update work_order set product_id = 'missing-product' where id = 'laminate-nosuggest'",
    ).run();
    seedStage("laminate-nosuggest", "laminate", 1);

    seedOrder("laminate-stored", {});
    seedFlag("laminate-stored");
    db.prepare(
      "update work_order set laminate_target_micros = 3000000 where id = 'laminate-stored'",
    ).run();
    seedStage("laminate-stored", "laminate", 1);

    seedOrder("accessories-only", {});
    seedFlag("accessories-only");
    seedStage("accessories-only", "accessories", 3, { outputMicros: 2 * UNIT });

    seedOrder("no-stage", {});
    seedFlag("no-stage");

    seedOrder("no-flag", {});

    const columns = await board();
    const drafts = cardsIn(columns, "draft");
    expect(drafts.find((card) => card.id === "draft-suggest")).toMatchObject({
      laminateTargetSuggested: true,
      targetQuantity: null,
    });
    expect(
      drafts.find((card) => card.id === "draft-missing-product"),
    ).toMatchObject({
      laminateTargetSuggested: false,
      targetQuantity: null,
    });
    expect(drafts.find((card) => card.id === "draft-plain")).toMatchObject({
      laminateTargetSuggested: false,
      targetQuantity: null,
    });
    const laminates = cardsIn(columns, "laminate");
    expect(
      laminates.find((card) => card.id === "laminate-nosuggest"),
    ).toMatchObject({
      laminateTargetSuggested: false,
      targetQuantity: null,
    });
    expect(
      laminates.find((card) => card.id === "laminate-stored"),
    ).toMatchObject({
      laminateTargetSuggested: false,
      targetQuantity: 3,
    });
    expect(cardsIn(columns, "accessories")[0]).toMatchObject({
      id: "accessories-only",
      targetQuantity: 10,
      outputQuantity: 2,
      unit: "piece",
    });
    expect(
      columns.flatMap((column) => column.cards).map((card) => card.id),
    ).not.toContain("no-stage");
    expect(
      columns.flatMap((column) => column.cards).map((card) => card.id),
    ).not.toContain("no-flag");
  });
});
