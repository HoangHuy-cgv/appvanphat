import { toQuantity } from "../../supply/public.ts";
import { allStagesDone, productUnit } from "../model/production.ts";
import type { ProductionContext } from "./context.ts";
import type { StageRow } from "./store.ts";
import type {
  BoardColumn,
  MaterialOption,
  SalesOrderOption,
  Stage,
  StockProductOption,
  WorkOrderHistoryView,
  WorkOrderStageView,
} from "../views/types.ts";

export function productionBoardView(columns: BoardColumn[]) {
  return {
    columns,
  };
}

export function productionOptionsView(options: {
  salesOrders: SalesOrderOption[];
  stockProducts: StockProductOption[];
  materials: MaterialOption[];
}) {
  return {
    salesOrders: options.salesOrders,
    stockProducts: options.stockProducts,
    materials: options.materials,
  };
}

function stageRows(
  context: ProductionContext,
  targetOf: (stage: StageRow) => number | null,
): WorkOrderStageView[] {
  return context.stages.map((stage) => {
    const target = targetOf(stage);
    return {
      id: stage.id,
      stage: stage.stage,
      sequence: stage.sequence,
      outputQuantity: toQuantity(stage.outputMicros),
      targetQuantity: target === null ? null : toQuantity(target),
      done: stage.doneAt !== null,
      claimed: stage.claimedAt !== null,
      doneAt: stage.doneAt === null ? null : stage.doneAt.toISOString(),
      scrapKind: stage.scrapKind,
      scrapQuantity:
        stage.scrapMicros === null ? null : toQuantity(stage.scrapMicros),
    };
  });
}

export function workOrderView(
  context: ProductionContext,
  extras: {
    salesOrderCode: string | null;
    customerName: string | null;
    reworkOfCode: string | null;
    awaitingSettlement: boolean;
    history: WorkOrderHistoryView[];
    targetOf: (stage: StageRow) => number | null;
    currentStage: Stage | null;
    hasLaminate: boolean;
    laminateTarget: number | null;
    laminateTargetSuggested: boolean;
  },
) {
  const { order, materials, issues, stages } = context;
  const names = context.catalogMaterials;
  const unit = productUnit(order.productGroup);
  const issuedOf = (
    line: (typeof materials)[number],
    kind: "issue" | "issue_return",
  ): number =>
    issues
      .filter(
        (issue) =>
          issue.materialId === line.materialId &&
          (issue.productId ?? null) === (line.productId ?? null) &&
          issue.kind === kind,
      )
      .reduce((total, issue) => total + issue.quantityMicros, 0);
  const materialRows = materials.map((line) => ({
    id: line.id,
    materialId: line.materialId,
    name: names.get(line.materialId)?.name ?? line.materialId,
    unit: line.unit,
    plannedQuantity: toQuantity(line.quantityMicros),
    issuedQuantity: toQuantity(issuedOf(line, "issue")),
    returnedQuantity: toQuantity(Math.abs(issuedOf(line, "issue_return"))),
  }));
  const issueRows = issues.map((issue) => ({
    id: issue.id,
    kind: issue.kind,
    name: names.get(issue.materialId)?.name ?? issue.materialId,
    unit: issue.unit,
    quantity: toQuantity(issue.quantityMicros),
    note: issue.note,
    createdAt: issue.createdAt.toISOString(),
  }));
  const terminal = order.productGroup === "laminated_roll" ? "laminate" : "cut";
  return {
    id: order.id,
    code: order.code,
    state: order.state,
    origin: order.origin,
    productId: order.productId,
    productName: context.product?.name ?? order.productName,
    salesOrderLineId: order.salesOrderLineId,
    productGroup: order.productGroup,
    printType: order.printType,
    route: order.route,
    note: order.note,
    unit,
    quantity: toQuantity(order.quantityMicros),
    producedQuantity: toQuantity(
      stages.find((stage) => stage.stage === terminal)?.outputMicros ?? 0,
    ),
    hasLaminate: stages.some((stage) => stage.stage === "laminate"),
    currentStage: extras.currentStage,
    laminateTarget: extras.laminateTarget,
    laminateTargetSuggested: extras.laminateTargetSuggested,
    salesOrderCode: extras.salesOrderCode,
    customerName: extras.customerName,
    reworkOfCode: extras.reworkOfCode,
    priority: context.flag.priority,
    paused: context.flag.pausedAt !== null,
    pauseReason: context.flag.pauseReason,
    awaitingSettlement: extras.awaitingSettlement,
    createdAt: order.createdAt.toISOString(),
    approvedAt:
      order.approvedAt === null ? null : order.approvedAt.toISOString(),
    doneAt: order.doneAt === null ? null : order.doneAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    materials: materialRows,
    stages: stageRows(context, extras.targetOf),
    issues: issueRows,
    history: extras.history,
    allStagesDone: allStagesDone(stages),
    canApprove: order.state === "draft",
    canClose:
      (order.state === "ready" || order.state === "in_progress") &&
      allStagesDone(stages),
    canCancel:
      order.state === "draft" ||
      (order.state === "ready" &&
        stages.every(
          (stage) => stage.outputMicros === 0 && stage.doneAt === null,
        )),
  };
}
