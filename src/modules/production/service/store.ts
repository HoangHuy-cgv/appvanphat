import { resultRows, type Env } from "../../platform/public.ts";
import type { StockUnit } from "../../supply/public.ts";
import type {
  ScrapKind,
  Stage,
  WorkOrderOrigin,
  WorkOrderState,
} from "../model/production.ts";

export type WorkOrderRow = {
  id: string;
  code: string;
  origin: WorkOrderOrigin;
  salesOrderId: string | null;
  salesOrderLineId: string | null;
  productId: string;
  productName: string;
  productGroup: string;
  printType: string;
  route: string | null;
  quantityMicros: number;
  laminateTargetMicros: number | null;
  state: WorkOrderState;
  note: string | null;
  reworkOfId: string | null;
  createdBy: string;
  createdAt: Date;
  approvedAt: Date | null;
  doneAt: Date | null;
  updatedAt: Date;
};

export type MaterialLineRow = {
  id: string;
  workOrderId: string;
  materialId: string;
  productId: string | null;
  unit: StockUnit;
  warehouse: string;
  quantityMicros: number;
  createdAt: Date;
};

export type IssueRow = {
  id: string;
  workOrderId: string;
  kind: "issue" | "issue_return";
  materialId: string;
  productId: string | null;
  unit: string;
  quantityMicros: number;
  note: string | null;
  createdBy: string;
  createdAt: Date;
};

export type StageRow = {
  id: string;
  workOrderId: string;
  stage: Stage;
  sequence: number;
  outputMicros: number;
  claimedAt: Date | null;
  doneAt: Date | null;
  scrapKind: ScrapKind | null;
  scrapMicros: number | null;
  reportedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type FlagRow = {
  workOrderId: string;
  priority: boolean;
  pausedAt: Date | null;
  pauseReason: string | null;
  updatedAt: Date;
};

type OrderDbRow = {
  id: string;
  code: string;
  origin: WorkOrderOrigin;
  sales_order_id: string | null;
  sales_order_line_id: string | null;
  product_id: string;
  product_name: string;
  product_group: string;
  print_type: string;
  route: string | null;
  quantity_micros: number;
  laminate_target_micros: number | null;
  state: WorkOrderState;
  note: string | null;
  rework_of_id: string | null;
  created_by: string;
  created_at: number;
  approved_at: number | null;
  done_at: number | null;
  updated_at: number;
};

function instant(value: number | null): Date | null {
  return value === null ? null : new Date(Number(value) * 1000);
}

function orderOf(row: OrderDbRow): WorkOrderRow {
  return {
    id: row.id,
    code: row.code,
    origin: row.origin,
    salesOrderId: row.sales_order_id,
    salesOrderLineId: row.sales_order_line_id,
    productId: row.product_id,
    productName: row.product_name,
    productGroup: row.product_group,
    printType: row.print_type,
    route: row.route,
    quantityMicros: Number(row.quantity_micros),
    laminateTargetMicros:
      row.laminate_target_micros === null
        ? null
        : Number(row.laminate_target_micros),
    state: row.state,
    note: row.note,
    reworkOfId: row.rework_of_id,
    createdBy: row.created_by,
    createdAt: new Date(Number(row.created_at) * 1000),
    approvedAt: instant(row.approved_at),
    doneAt: instant(row.done_at),
    updatedAt: new Date(Number(row.updated_at) * 1000),
  };
}

const ORDER_COLUMNS =
  "id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, " +
  "print_type, route, quantity_micros, laminate_target_micros, state, note, rework_of_id, created_by, created_at, approved_at, done_at, updated_at";

export function workOrderRowsStatement(env: Env): D1PreparedStatement {
  return env.DB.prepare(
    `select ${ORDER_COLUMNS} from work_order order by created_at desc, code desc`,
  );
}

export function workOrderScreenRowsStatement(
  env: Env,
  bounds: { from: number; until: number } | null,
): D1PreparedStatement {
  if (bounds === null) return workOrderRowsStatement(env);
  return env.DB.prepare(
    `select ${ORDER_COLUMNS} from work_order where state not in ('done', 'cancel') or (created_at >= ? and created_at < ?) order by created_at desc, code desc`,
  ).bind(bounds.from, bounds.until);
}

export function workOrderRowsFromResult(result: unknown): WorkOrderRow[] {
  return resultRows<OrderDbRow>(result).map(orderOf);
}

export async function listWorkOrderRows(env: Env): Promise<WorkOrderRow[]> {
  const result = await workOrderRowsStatement(env).all<OrderDbRow>();
  return workOrderRowsFromResult(result);
}

export async function readWorkOrderRow(
  env: Env,
  id: string,
): Promise<WorkOrderRow | null> {
  const row = await env.DB.prepare(
    `select ${ORDER_COLUMNS} from work_order where id = ?`,
  )
    .bind(id)
    .first<OrderDbRow>();
  return row === null ? null : orderOf(row);
}

export async function listLineWorkOrders(
  env: Env,
  lineId: string,
): Promise<WorkOrderRow[]> {
  const result = await env.DB.prepare(
    `select ${ORDER_COLUMNS} from work_order where sales_order_line_id = ? order by created_at, code`,
  )
    .bind(lineId)
    .all<OrderDbRow>();
  return (result.results ?? []).map(orderOf);
}

export async function listMaterialRows(
  env: Env,
  workOrderIds: readonly string[],
): Promise<MaterialLineRow[]> {
  if (workOrderIds.length === 0) return [];
  const marks = workOrderIds.map(() => "?").join(",");
  const result = await env.DB.prepare(
    `select id, work_order_id, material_id, product_id, unit, warehouse, quantity_micros, created_at ` +
      `from work_order_material where work_order_id in (${marks}) order by created_at, id`,
  )
    .bind(...workOrderIds)
    .all<{
      id: string;
      work_order_id: string;
      material_id: string;
      product_id: string | null;
      unit: StockUnit;
      warehouse: string;
      quantity_micros: number;
      created_at: number;
    }>();
  return (result.results ?? []).map((row) => ({
    id: row.id,
    workOrderId: row.work_order_id,
    materialId: row.material_id,
    productId: row.product_id,
    unit: row.unit,
    warehouse: row.warehouse,
    quantityMicros: Number(row.quantity_micros),
    createdAt: new Date(Number(row.created_at) * 1000),
  }));
}

export async function listIssueRows(
  env: Env,
  workOrderIds: readonly string[],
): Promise<IssueRow[]> {
  if (workOrderIds.length === 0) return [];
  const marks = workOrderIds.map(() => "?").join(",");
  const result = await env.DB.prepare(
    `select id, work_order_id, kind, material_id, product_id, unit, quantity_micros, note, created_by, created_at ` +
      `from work_order_issue where work_order_id in (${marks}) order by created_at, id`,
  )
    .bind(...workOrderIds)
    .all<{
      id: string;
      work_order_id: string;
      kind: IssueRow["kind"];
      material_id: string;
      product_id: string | null;
      unit: StockUnit;
      quantity_micros: number;
      note: string | null;
      created_by: string;
      created_at: number;
    }>();
  return (result.results ?? []).map((row) => ({
    id: row.id,
    workOrderId: row.work_order_id,
    kind: row.kind,
    materialId: row.material_id,
    productId: row.product_id,
    unit: row.unit,
    quantityMicros: Number(row.quantity_micros),
    note: row.note,
    createdBy: row.created_by,
    createdAt: new Date(Number(row.created_at) * 1000),
  }));
}

type StageDbRow = {
  id: string;
  work_order_id: string;
  stage: Stage;
  sequence: number;
  output_micros: number;
  claimed_at: number | null;
  done_at: number | null;
  scrap_kind: ScrapKind | null;
  scrap_micros: number | null;
  reported_by: string | null;
  created_at: number;
  updated_at: number;
};

type FlagDbRow = {
  work_order_id: string;
  priority: number;
  paused_at: number | null;
  pause_reason: string | null;
  updated_at: number;
};

const STAGE_COLUMNS =
  "id, work_order_id, stage, sequence, output_micros, claimed_at, done_at, scrap_kind, scrap_micros, " +
  "reported_by, created_at, updated_at";

const LIVE_WORK_ORDER_IDS =
  "select id from work_order where state in ('draft', 'ready', 'in_progress')";

export function liveStageRowsStatement(env: Env): D1PreparedStatement {
  return env.DB.prepare(
    `select ${STAGE_COLUMNS} from work_order_stage where work_order_id in (${LIVE_WORK_ORDER_IDS}) ` +
      `order by work_order_id, sequence`,
  );
}

export function stageRowsFromResult(result: unknown): StageRow[] {
  return resultRows<StageDbRow>(result).map((row) => ({
    id: row.id,
    workOrderId: row.work_order_id,
    stage: row.stage,
    sequence: Number(row.sequence),
    outputMicros: Number(row.output_micros),
    claimedAt: instant(row.claimed_at),
    doneAt: instant(row.done_at),
    scrapKind: row.scrap_kind,
    scrapMicros: row.scrap_micros === null ? null : Number(row.scrap_micros),
    reportedBy: row.reported_by,
    createdAt: new Date(Number(row.created_at) * 1000),
    updatedAt: new Date(Number(row.updated_at) * 1000),
  }));
}

export async function listStageRows(
  env: Env,
  workOrderIds: readonly string[],
): Promise<StageRow[]> {
  if (workOrderIds.length === 0) return [];
  const marks = workOrderIds.map(() => "?").join(",");
  const result = await env.DB.prepare(
    `select ${STAGE_COLUMNS} from work_order_stage where work_order_id in (${marks}) ` +
      `order by work_order_id, sequence`,
  )
    .bind(...workOrderIds)
    .all<StageDbRow>();
  return stageRowsFromResult(result);
}

export function liveFlagRowsStatement(env: Env): D1PreparedStatement {
  return env.DB.prepare(
    "select work_order_id, priority, paused_at, pause_reason, updated_at from work_order_flag " +
      `where work_order_id in (${LIVE_WORK_ORDER_IDS})`,
  );
}

export function flagRowsFromResult(result: unknown): FlagRow[] {
  return resultRows<FlagDbRow>(result).map((row) => ({
    workOrderId: row.work_order_id,
    priority: Number(row.priority) === 1,
    pausedAt: instant(row.paused_at),
    pauseReason: row.pause_reason,
    updatedAt: new Date(Number(row.updated_at) * 1000),
  }));
}

export async function listFlagRows(
  env: Env,
  workOrderIds: readonly string[],
): Promise<FlagRow[]> {
  if (workOrderIds.length === 0) return [];
  const marks = workOrderIds.map(() => "?").join(",");
  const result = await env.DB.prepare(
    `select work_order_id, priority, paused_at, pause_reason, updated_at from work_order_flag ` +
      `where work_order_id in (${marks})`,
  )
    .bind(...workOrderIds)
    .all<FlagDbRow>();
  return flagRowsFromResult(result);
}
