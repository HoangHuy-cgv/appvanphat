import type {
  BoardCard,
  BoardColumn,
  ProductionBoardData,
  WorkOrderView,
} from "./types.ts";

function cardFromOrder(order: WorkOrderView): BoardCard | null {
  if (order.state === "done" || order.state === "cancel") return null;
  if (order.state === "draft") {
    return {
      id: order.id,
      orderCode: order.code,
      column: "draft",
      stage: null,
      productName: order.productName,
      customerName: order.customerName,
      origin: order.origin,
      quantity: order.quantity,
      unit: order.unit,
      outputQuantity: 0,
      targetQuantity: null,
      laminateTargetSuggested: order.laminateTargetSuggested,
      active: false,
      priority: order.priority,
      paused: order.paused,
      pauseReason: order.pauseReason,
      awaitingSettlement: false,
      createdAt: order.createdAt,
    };
  }
  const stage = order.currentStage;
  if (stage === null) return null;
  const current = order.stages.find((entry) => entry.stage === stage) ?? null;
  const target =
    stage === "laminate"
      ? order.laminateTarget
      : stage === "cut"
        ? order.quantity
        : (current?.targetQuantity ?? null);
  return {
    id: order.id,
    orderCode: order.code,
    column: stage,
    stage,
    productName: order.productName,
    customerName: order.customerName,
    origin: order.origin,
    quantity: order.quantity,
    unit: stage === "laminate" ? "meter" : "piece",
    outputQuantity: current?.outputQuantity ?? 0,
    targetQuantity: target,
    laminateTargetSuggested:
      stage === "laminate" ? order.laminateTargetSuggested : false,
    active: current !== null && current.claimed && !order.paused,
    priority: order.priority,
    paused: order.paused,
    pauseReason: order.pauseReason,
    awaitingSettlement:
      stage === "accessories" &&
      current !== null &&
      !current.done &&
      order.awaitingSettlement,
    createdAt: order.createdAt,
  };
}

function compareCards(left: BoardCard, right: BoardCard): number {
  if (left.active !== right.active) return left.active ? -1 : 1;
  if (left.paused !== right.paused) return left.paused ? -1 : 1;
  if (left.paused && right.paused) return 0;
  if (left.priority !== right.priority) return left.priority ? -1 : 1;
  const leftAt = new Date(left.createdAt).getTime();
  const rightAt = new Date(right.createdAt).getTime();
  if (leftAt !== rightAt) return rightAt - leftAt;
  return right.orderCode.localeCompare(left.orderCode);
}

export function patchBoardWithOrder(
  board: ProductionBoardData,
  order: WorkOrderView,
): ProductionBoardData {
  const card = cardFromOrder(order);
  const without: BoardColumn[] = board.columns.map((column) => ({
    column: column.column,
    cards: column.cards.filter((entry) => entry.id !== order.id),
  }));
  if (card === null) return { columns: without };
  const columns = without.map((column) =>
    column.column === card.column
      ? {
          column: column.column,
          cards: [...column.cards, card].sort(compareCards),
        }
      : column,
  );
  return { columns };
}
