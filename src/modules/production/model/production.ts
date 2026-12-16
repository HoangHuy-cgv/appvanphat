import { MICROS, parseMicrosQuantity } from "../../platform/model/micros.ts";
import { isOneOf } from "../../platform/model/record.ts";

export { MICROS };

export type StockUnit = "meter" | "kg" | "piece" | "roll";

export const WORK_ORDER_ORIGINS = ["sales", "stock"] as const;
export type WorkOrderOrigin = (typeof WORK_ORDER_ORIGINS)[number];

export const WORK_ORDER_STATES = [
  "draft",
  "ready",
  "in_progress",
  "done",
  "cancel",
] as const;
export type WorkOrderState = (typeof WORK_ORDER_STATES)[number];

export const WORK_STEPS = [
  "laminate",
  "cut",
  "fit_spout",
  "fit_handle",
  "fit_tag",
] as const;
export type WorkStep = (typeof WORK_STEPS)[number];

export const ACCESSORY_STEPS: readonly WorkStep[] = [
  "fit_spout",
  "fit_handle",
  "fit_tag",
];

export const STAGES = ["laminate", "cut", "accessories"] as const;
export type Stage = (typeof STAGES)[number];

export function isStage(value: string): value is Stage {
  return isOneOf(STAGES, value);
}

export function isAccessoryStep(step: string): boolean {
  return isOneOf(ACCESSORY_STEPS, step);
}

export function stagePlan(steps: readonly WorkStep[]): Stage[] {
  const plan: Stage[] = [];
  if (steps.includes("laminate")) plan.push("laminate");
  if (steps.includes("cut")) plan.push("cut");
  if (steps.some((step) => isAccessoryStep(step))) plan.push("accessories");
  return plan;
}

export function accessoryTargetMicros(
  orderQuantityMicros: number,
  cutMicros: number | null,
): number {
  return cutMicros === null ? orderQuantityMicros : cutMicros;
}

export const SCRAP_KINDS = [
  "blown_plastic",
  "laminated_film",
  "mono_film",
] as const;
export type ScrapKind = (typeof SCRAP_KINDS)[number];

const PRODUCT_UNITS: Record<string, StockUnit> = {
  laminated_pouch: "piece",
  laminated_roll: "meter",
  single_film_pouch: "kg",
  tui_ngcs: "piece",
};

const NOT_FOUND = new Set([
  "work_order_not_found",
  "order_not_found",
  "line_not_found",
  "product_not_found",
]);

export type ProductionErrorCode =
  | "work_order_not_found"
  | "order_not_found"
  | "line_not_found"
  | "product_not_found"
  | "invalid_origin"
  | "invalid_quantity"
  | "invalid_work_order_state"
  | "invalid_material"
  | "invalid_step"
  | "missing_route"
  | "product_not_saleable"
  | "insufficient_raw_material"
  | "negative_stock"
  | "missing_reason"
  | "work_order_has_output"
  | "missing_scrap_weigh"
  | "no_work_steps"
  | "scrap_item_missing"
  | "gate2_receivable_unpaid"
  | "stage_not_found"
  | "stage_done"
  | "stage_has_no_output"
  | "accessory_above_cut"
  | "cut_below_accessories"
  | "cut_not_entered"
  | "order_paused";

export class ProductionError extends Error {
  readonly code: ProductionErrorCode;

  constructor(code: ProductionErrorCode, message: string) {
    super(message);
    this.name = "ProductionError";
    this.code = code;
  }

  get status(): 400 | 404 {
    return NOT_FOUND.has(this.code) ? 404 : 400;
  }
}

export function productUnit(group: string): StockUnit {
  return PRODUCT_UNITS[group] ?? "piece";
}

export function isWholeUnit(unit: StockUnit): boolean {
  return unit === "piece" || unit === "roll";
}

export function parseQuantityMicros(
  value: unknown,
  unit: StockUnit,
  allowZero = false,
): number {
  return parseMicrosQuantity(value, {
    allowZero,
    wholeOnly: isWholeUnit(unit),
    fail: (message) => {
      throw new ProductionError("invalid_quantity", message);
    },
  });
}

export type StepPlanInput = {
  origin: WorkOrderOrigin;
  productGroup: string;
  route: string | null;
  closure: string | null;
  handleType: string;
  hasTag: boolean;
};

export function stepPlan(input: StepPlanInput): WorkStep[] {
  if (
    input.origin === "sales" &&
    input.route === null &&
    input.productGroup === "laminated_pouch"
  ) {
    throw new ProductionError(
      "missing_route",
      "a laminated pouch order needs its route before production",
    );
  }
  if (input.productGroup === "single_film_pouch") {
    throw new ProductionError(
      "no_work_steps",
      "a single film pouch runs through silk printing, not a work order",
    );
  }
  const plan: WorkStep[] = [];
  if (input.productGroup === "laminated_roll") {
    plan.push("laminate");
  } else if (input.origin === "stock") {
    plan.push("cut");
  } else if (
    input.productGroup === "laminated_pouch" &&
    input.route === "in_house"
  ) {
    plan.push("cut");
  }
  if (input.closure === "spout") plan.push("fit_spout");
  if (input.handleType === "fit_handle") plan.push("fit_handle");
  if (input.hasTag) plan.push("fit_tag");
  if (plan.length === 0) {
    throw new ProductionError(
      "no_work_steps",
      "this product has no workshop step to run",
    );
  }
  return plan;
}

export function requiredMicros(
  bomQuantityMicros: number,
  producedMicros: number,
): number {
  if (producedMicros <= 0) return 0;
  return Math.round((bomQuantityMicros * producedMicros) / MICROS);
}

export function suggestLaminateTargetMicros(
  quantityMicros: number,
  cutPitchMm: number | null,
): number | null {
  if (cutPitchMm === null || !Number.isFinite(cutPitchMm) || cutPitchMm <= 0)
    return null;
  if (quantityMicros <= 0) return null;
  return Math.round((quantityMicros * cutPitchMm) / 1000);
}

export function proratedRequirement(
  planMicros: number,
  producedMicros: number,
  orderedMicros: number,
): number {
  if (producedMicros <= 0 || orderedMicros <= 0) return 0;
  return Math.round((planMicros * producedMicros) / orderedMicros);
}

export function unusedMicros(issuedMicros: number, required: number): number {
  return Math.max(0, issuedMicros - required);
}

export function allStagesDone(
  stages: readonly { doneAt: Date | null }[],
): boolean {
  return stages.length > 0 && stages.every((stage) => stage.doneAt !== null);
}

export type LineOrderFacts = { state: WorkOrderState; producedMicros: number };

export type LineCounts = { producedMicros: number; openWorkOrders: number };

export type LineCountChange =
  | { kind: "open" }
  | { kind: "close" }
  | { kind: "output"; deltaMicros: number };

export function lineCounts(orders: readonly LineOrderFacts[]): LineCounts {
  let producedMicros = 0;
  let openWorkOrders = 0;
  for (const order of orders) {
    if (order.state === "cancel") continue;
    producedMicros += order.producedMicros;
    if (
      order.state === "draft" ||
      order.state === "ready" ||
      order.state === "in_progress"
    ) {
      openWorkOrders += 1;
    }
  }
  return { producedMicros, openWorkOrders };
}

export function applyLineChange(
  counts: LineCounts,
  change: LineCountChange,
): LineCounts {
  if (change.kind === "open") {
    return {
      producedMicros: counts.producedMicros,
      openWorkOrders: counts.openWorkOrders + 1,
    };
  }
  if (change.kind === "close") {
    return {
      producedMicros: counts.producedMicros,
      openWorkOrders: Math.max(0, counts.openWorkOrders - 1),
    };
  }
  return {
    producedMicros: Math.max(0, counts.producedMicros + change.deltaMicros),
    openWorkOrders: counts.openWorkOrders,
  };
}
