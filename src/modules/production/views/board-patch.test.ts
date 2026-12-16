import { describe, expect, it } from "vitest";

import { patchBoardWithOrder } from "./board-patch.ts";
import type {
  BoardCard,
  BoardColumn,
  ProductionBoardData,
  WorkOrderStageView,
  WorkOrderView,
} from "./types.ts";

function stageOf(
  overrides: Partial<WorkOrderStageView> = {},
): WorkOrderStageView {
  return {
    id: "stage-1",
    stage: "cut",
    sequence: 2,
    outputQuantity: 4,
    targetQuantity: null,
    done: false,
    claimed: false,
    doneAt: null,
    scrapKind: null,
    scrapQuantity: null,
    ...overrides,
  };
}

function orderOf(overrides: Partial<WorkOrderView> = {}): WorkOrderView {
  return {
    id: "wo-1",
    code: "SX-2611-001",
    state: "in_progress",
    origin: "stock",
    productId: "product-1",
    productName: "Tui",
    salesOrderLineId: null,
    productGroup: "tui_ngcs",
    printType: "no_print",
    route: null,
    note: null,
    unit: "piece",
    quantity: 10,
    producedQuantity: 4,
    hasLaminate: false,
    currentStage: "cut",
    laminateTarget: null,
    laminateTargetSuggested: false,
    salesOrderCode: null,
    customerName: "Khach",
    reworkOfCode: null,
    priority: false,
    paused: false,
    pauseReason: null,
    awaitingSettlement: false,
    createdAt: "2026-11-01T00:00:00.000Z",
    approvedAt: "2026-11-01T00:00:00.000Z",
    doneAt: null,
    updatedAt: "2026-11-01T00:00:00.000Z",
    materials: [],
    stages: [stageOf()],
    issues: [],
    history: [],
    allStagesDone: false,
    canApprove: false,
    canClose: false,
    canCancel: false,
    ...overrides,
  };
}

function cardOf(overrides: Partial<BoardCard> = {}): BoardCard {
  return {
    id: "existing",
    orderCode: "SX-2611-000",
    column: "cut",
    stage: "cut",
    productName: "Tui",
    customerName: null,
    origin: "stock",
    quantity: 10,
    unit: "piece",
    outputQuantity: 0,
    targetQuantity: null,
    laminateTargetSuggested: false,
    active: false,
    priority: false,
    paused: false,
    pauseReason: null,
    awaitingSettlement: false,
    createdAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

function boardWith(
  cards: BoardCard[] = [],
  column: BoardColumn["column"] = "cut",
): ProductionBoardData {
  return {
    columns: [
      { column: "draft", cards: [] },
      { column, cards },
    ],
  };
}

function cardFor(order: WorkOrderView): BoardCard {
  const result = patchBoardWithOrder(
    {
      columns: [
        { column: "draft", cards: [] },
        { column: "laminate", cards: [] },
        { column: "cut", cards: [] },
        { column: "accessories", cards: [] },
      ],
    },
    order,
  );
  const found = result.columns.flatMap((column) => column.cards)[0];
  if (found === undefined) throw new Error("expected a board card");
  return found;
}

describe("patchBoardWithOrder card mapping", () => {
  it("drops cards for done and cancelled orders", () => {
    for (const state of ["done", "cancel"] as const) {
      const result = patchBoardWithOrder(
        boardWith([cardOf({ id: "wo-1" })]),
        orderOf({ state }),
      );
      expect(result.columns.every((column) => column.cards.length === 0)).toBe(
        true,
      );
    }
  });

  it("maps a draft order to the draft column", () => {
    const card = cardFor(
      orderOf({
        state: "draft",
        currentStage: null,
        priority: true,
        paused: true,
        pauseReason: "Cho mang",
        laminateTargetSuggested: true,
        customerName: null,
      }),
    );
    expect(card).toEqual({
      id: "wo-1",
      orderCode: "SX-2611-001",
      column: "draft",
      stage: null,
      productName: "Tui",
      customerName: null,
      origin: "stock",
      quantity: 10,
      unit: "piece",
      outputQuantity: 0,
      targetQuantity: null,
      laminateTargetSuggested: true,
      active: false,
      priority: true,
      paused: true,
      pauseReason: "Cho mang",
      awaitingSettlement: false,
      createdAt: "2026-11-01T00:00:00.000Z",
    });
  });

  it("uses the laminate target and meter unit for the laminate stage", () => {
    const card = cardFor(
      orderOf({
        currentStage: "laminate",
        laminateTarget: 120,
        laminateTargetSuggested: true,
        paused: true,
        stages: [
          stageOf({
            stage: "laminate",
            outputQuantity: 20,
            claimed: true,
          }),
        ],
      }),
    );
    expect(card.column).toBe("laminate");
    expect(card.stage).toBe("laminate");
    expect(card.unit).toBe("meter");
    expect(card.targetQuantity).toBe(120);
    expect(card.outputQuantity).toBe(20);
    expect(card.laminateTargetSuggested).toBe(true);
    expect(card.active).toBe(false);
    expect(card.awaitingSettlement).toBe(false);
  });

  it("uses the order quantity as the cut target", () => {
    const card = cardFor(
      orderOf({
        currentStage: "cut",
        quantity: 25,
        laminateTargetSuggested: true,
        stages: [stageOf({ stage: "cut", targetQuantity: 99, claimed: true })],
      }),
    );
    expect(card.column).toBe("cut");
    expect(card.unit).toBe("piece");
    expect(card.targetQuantity).toBe(25);
    expect(card.laminateTargetSuggested).toBe(false);
    expect(card.active).toBe(true);
  });

  it("uses the stage target for accessories and defaults missing fields", () => {
    const card = cardFor(
      orderOf({
        currentStage: "accessories",
        awaitingSettlement: true,
        stages: [
          stageOf({
            stage: "accessories",
            outputQuantity: 8,
            targetQuantity: 10,
            claimed: true,
          }),
        ],
      }),
    );
    expect(card.column).toBe("accessories");
    expect(card.targetQuantity).toBe(10);
    expect(card.outputQuantity).toBe(8);
    expect(card.active).toBe(true);
    expect(card.awaitingSettlement).toBe(true);
  });

  it("returns null target and zero output when the current stage row is missing", () => {
    const card = cardFor(
      orderOf({
        currentStage: "accessories",
        awaitingSettlement: true,
        stages: [],
      }),
    );
    expect(card.targetQuantity).toBeNull();
    expect(card.outputQuantity).toBe(0);
    expect(card.active).toBe(false);
    expect(card.awaitingSettlement).toBe(false);
  });

  it("does not mark a stage awaiting settlement when done or disabled", () => {
    const done = cardFor(
      orderOf({
        currentStage: "accessories",
        awaitingSettlement: true,
        stages: [
          stageOf({
            stage: "accessories",
            done: true,
            claimed: false,
          }),
        ],
      }),
    );
    expect(done.awaitingSettlement).toBe(false);
    const disabled = cardFor(
      orderOf({
        currentStage: "accessories",
        awaitingSettlement: false,
        stages: [
          stageOf({
            stage: "accessories",
            done: false,
            claimed: false,
          }),
        ],
      }),
    );
    expect(disabled.awaitingSettlement).toBe(false);
  });

  it("drops an in-progress order that has no current stage", () => {
    const result = patchBoardWithOrder(
      { columns: [] },
      orderOf({ state: "in_progress", currentStage: null }),
    );
    expect(result.columns).toEqual([]);
  });
});

describe("patchBoardWithOrder ranking", () => {
  it("orders active cards before inactive and replaces an existing card", () => {
    const existing = cardOf({
      id: "wo-1",
      active: false,
      orderCode: "SX-OLD",
    });
    const result = patchBoardWithOrder(boardWith([existing]), orderOf());
    expect(result.columns[1]!.cards).toHaveLength(1);
    expect(result.columns[1]!.cards[0]).toMatchObject({
      id: "wo-1",
      orderCode: "SX-2611-001",
      active: false,
    });
  });

  it("ranks an active card ahead of an inactive one", () => {
    const inactive = cardOf({ id: "other", active: false });
    const cards = patchBoardWithOrder(
      boardWith([inactive]),
      orderOf({ stages: [stageOf({ claimed: true })] }),
    ).columns[1]!.cards;
    expect(cards.map((card) => card.id)).toEqual(["wo-1", "other"]);
    const reverse = patchBoardWithOrder(
      boardWith([cardOf({ id: "other", active: true })]),
      orderOf({ stages: [stageOf({ claimed: false })] }),
    ).columns[1]!.cards;
    expect(reverse.map((card) => card.id)).toEqual(["other", "wo-1"]);
  });

  it("ranks paused cards ahead of unpaused cards and treats two paused cards as tied", () => {
    const inactive = cardOf({ id: "other", active: false });
    const paused = patchBoardWithOrder(
      boardWith([inactive]),
      orderOf({
        paused: true,
        pauseReason: "Het mang",
        priority: false,
      }),
    ).columns[1]!.cards;
    expect(paused.map((card) => card.id)).toEqual(["wo-1", "other"]);

    const pausedExisting = cardOf({ id: "other", paused: true });
    const unblocked = patchBoardWithOrder(
      boardWith([pausedExisting]),
      orderOf({ paused: false }),
    ).columns[1]!.cards;
    expect(unblocked.map((card) => card.id)).toEqual(["other", "wo-1"]);
  });

  it("keeps the existing order when both cards are paused", () => {
    const pausedExisting = cardOf({
      id: "other",
      paused: true,
      priority: true,
    });
    const result = patchBoardWithOrder(
      boardWith([pausedExisting]),
      orderOf({ paused: true, pauseReason: "Het mang" }),
    );
    expect(result.columns[1]!.cards.map((card) => card.id)).toEqual([
      "other",
      "wo-1",
    ]);
  });

  it("ranks priority cards ahead of normal cards", () => {
    const existing = cardOf({ id: "other", priority: false });
    const cards = patchBoardWithOrder(
      boardWith([existing]),
      orderOf({ priority: true }),
    ).columns[1]!.cards;
    expect(cards.map((card) => card.id)).toEqual(["wo-1", "other"]);

    const priorityExisting = cardOf({ id: "other", priority: true });
    const normal = patchBoardWithOrder(
      boardWith([priorityExisting]),
      orderOf({ priority: false }),
    ).columns[1]!.cards;
    expect(normal.map((card) => card.id)).toEqual(["other", "wo-1"]);
  });

  it("orders newer cards first and sorts ties by order code", () => {
    const older = cardOf({
      id: "older",
      createdAt: "2026-10-01T00:00:00.000Z",
      orderCode: "SX-A",
    });
    const first = patchBoardWithOrder(
      boardWith([older]),
      orderOf({ createdAt: "2026-11-05T00:00:00.000Z" }),
    );
    expect(first.columns[1]!.cards.map((card) => card.id)).toEqual([
      "wo-1",
      "older",
    ]);

    const newer = cardOf({
      id: "newer",
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    const second = patchBoardWithOrder(
      boardWith([newer]),
      orderOf({ createdAt: "2026-11-05T00:00:00.000Z" }),
    );
    expect(second.columns[1]!.cards.map((card) => card.id)).toEqual([
      "newer",
      "wo-1",
    ]);

    const sameTimeLower = cardOf({
      id: "lower",
      createdAt: "2026-11-01T00:00:00.000Z",
      orderCode: "SX-A",
    });
    const sorted = patchBoardWithOrder(
      boardWith([sameTimeLower]),
      orderOf({ code: "SX-B", createdAt: "2026-11-01T00:00:00.000Z" }),
    );
    expect(sorted.columns[1]!.cards.map((card) => card.orderCode)).toEqual([
      "SX-B",
      "SX-A",
    ]);
  });

  it("leaves other columns untouched", () => {
    const draftCard = cardOf({
      id: "draft-1",
      column: "draft",
      stage: null,
    });
    const result = patchBoardWithOrder(
      {
        columns: [
          { column: "draft", cards: [draftCard] },
          { column: "laminate", cards: [] },
          { column: "cut", cards: [] },
        ],
      },
      orderOf(),
    );
    expect(result.columns[0]!.cards).toEqual([draftCard]);
    expect(result.columns[2]!.cards).toHaveLength(1);
  });
});
