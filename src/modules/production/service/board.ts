import { HISTORY_PERIODS, periodSeconds } from "../../platform/public.ts";
import { resultRows, type Env } from "../../platform/public.ts";
import {
  catalogReadStatements,
  catalogSnapshotFromStatements,
  externalName,
  shortName,
  type CatalogMaterial,
  type CatalogProduct,
} from "../../catalog/public.ts";
import {
  gate2Refusal,
  listOrderViews,
  type OrderView,
} from "../../sales/public.ts";
import { toQuantity } from "../../supply/public.ts";
import {
  accessoryTargetMicros,
  productUnit,
  stagePlan,
  stepPlan,
  suggestLaminateTargetMicros,
  type Stage,
  type WorkOrderOrigin,
} from "../model/production.ts";
import { json, withSession } from "./session.ts";
import {
  flagRowsFromResult,
  liveFlagRowsStatement,
  liveStageRowsStatement,
  stageRowsFromResult,
  workOrderRowsFromResult,
  workOrderScreenRowsStatement,
  type FlagRow,
  type StageRow,
  type WorkOrderRow,
} from "./store.ts";
import { productionBoardView, productionOptionsView } from "./views.ts";
import type {
  BoardCard,
  BoardColumn,
  MaterialOption,
  SalesOrderOption,
  StockProductOption,
} from "../views/types.ts";

export type SalesIndex = {
  orders: OrderView[];
  byOrderId: Map<string, OrderView>;
  byLineId: Map<string, { order: OrderView; line: OrderView["lines"][number] }>;
};

export async function readSalesIndex(env: Env): Promise<SalesIndex> {
  const orders = await listOrderViews(env);
  const byOrderId = new Map(orders.map((order) => [order.id, order]));
  const byLineId = new Map<
    string,
    { order: OrderView; line: OrderView["lines"][number] }
  >();
  for (const order of orders) {
    for (const line of order.lines) byLineId.set(line.id, { order, line });
  }
  return { orders, byOrderId, byLineId };
}

function stageOf(
  stages: readonly StageRow[],
  stage: Stage,
): StageRow | undefined {
  return stages.find((entry) => entry.stage === stage);
}

export function producedMicrosOf(
  order: WorkOrderRow,
  stages: readonly StageRow[],
): number {
  const terminal = order.productGroup === "laminated_roll" ? "laminate" : "cut";
  return stageOf(stages, terminal)?.outputMicros ?? 0;
}

export function stageTargetMicros(
  order: WorkOrderRow,
  stages: readonly StageRow[],
  stage: Stage,
): number | null {
  if (stage !== "accessories") return null;
  return accessoryTargetMicros(
    order.quantityMicros,
    stageOf(stages, "cut")?.outputMicros ?? null,
  );
}

export function settlementBlocked(
  order: WorkOrderRow,
  sales: SalesIndex,
): boolean {
  if (order.salesOrderId === null) return false;
  const salesOrder = sales.byOrderId.get(order.salesOrderId);
  if (salesOrder === undefined) return true;
  return (
    gate2Refusal(salesOrder.paymentMode, salesOrder.orderReceivable) ===
    "gate2_receivable_unpaid"
  );
}

const NOT_CLOSED = new Set(["ready", "in_progress"]);

export type BoardColumnId = "draft" | Stage;

export type BoardCardPlacement = {
  column: BoardColumnId;
  order: WorkOrderRow;
  current: StageRow | null;
  flag: FlagRow;
  salesOrder: OrderView | null;
  laminateTargetMicros: number | null;
  laminateTargetSuggested: boolean;
};

export function currentStageOf(stages: readonly StageRow[]): StageRow | null {
  const open = [...stages].sort(
    (left, right) => left.sequence - right.sequence,
  );
  return (
    open.find((stage) => stage.doneAt === null) ?? open[open.length - 1] ?? null
  );
}

export function suggestTargetFor(
  product: CatalogProduct | undefined,
  quantityMicros: number,
): number | null {
  return suggestLaminateTargetMicros(
    quantityMicros,
    product?.spec.cutPitchMm ?? null,
  );
}

function planHasLaminate(
  order: WorkOrderRow,
  stages: readonly StageRow[],
): boolean {
  if (stages.some((stage) => stage.stage === "laminate")) return true;
  return order.productGroup === "laminated_roll";
}

function placementOf(
  order: WorkOrderRow,
  stages: readonly StageRow[],
  flag: FlagRow,
  sales: SalesIndex,
  products: Map<string, CatalogProduct>,
): BoardCardPlacement | null {
  const salesOrder =
    order.salesOrderId === null
      ? null
      : (sales.byOrderId.get(order.salesOrderId) ?? null);
  const product = products.get(order.productId);
  if (order.state === "draft") {
    const hasLaminate = planHasLaminate(order, stages);
    const suggestion = hasLaminate
      ? suggestTargetFor(product, order.quantityMicros)
      : null;
    return {
      column: "draft",
      order,
      current: null,
      flag,
      salesOrder,
      laminateTargetMicros: hasLaminate
        ? (order.laminateTargetMicros ?? suggestion)
        : null,
      laminateTargetSuggested:
        hasLaminate &&
        order.laminateTargetMicros === null &&
        suggestion !== null,
    };
  }
  const current = currentStageOf(stages);
  if (current === null) return null;
  const suggestion =
    current.stage === "laminate"
      ? suggestTargetFor(product, order.quantityMicros)
      : null;
  return {
    column: current.stage,
    order,
    current,
    flag,
    salesOrder,
    laminateTargetMicros:
      current.stage === "laminate"
        ? (order.laminateTargetMicros ?? suggestion)
        : null,
    laminateTargetSuggested:
      current.stage === "laminate" &&
      order.laminateTargetMicros === null &&
      suggestion !== null,
  };
}

export function cardActive(
  placement: Pick<BoardCardPlacement, "current" | "flag">,
): boolean {
  return (
    placement.current !== null &&
    placement.current.claimedAt !== null &&
    placement.flag.pausedAt === null
  );
}

function cardTargetMicros(
  placement: BoardCardPlacement,
  stages: readonly StageRow[],
): number | null {
  if (placement.column === "draft") return null;
  if (placement.column === "laminate") return placement.laminateTargetMicros;
  if (placement.column === "cut") return placement.order.quantityMicros;
  return accessoryTargetMicros(
    placement.order.quantityMicros,
    stages.find((stage) => stage.stage === "cut")?.outputMicros ?? null,
  );
}

function cardUnitOf(placement: BoardCardPlacement): string {
  if (placement.column === "draft")
    return productUnit(placement.order.productGroup);
  if (placement.column === "laminate") return "meter";
  return "piece";
}

function cardOutputMicros(placement: BoardCardPlacement): number {
  if (placement.column === "draft" || placement.current === null) return 0;
  return placement.current.outputMicros;
}

function orderPlacements(
  left: BoardCardPlacement,
  right: BoardCardPlacement,
): number {
  const leftActive = cardActive(left);
  const rightActive = cardActive(right);
  if (leftActive !== rightActive) return leftActive ? -1 : 1;
  const leftPaused = left.flag.pausedAt !== null;
  const rightPaused = right.flag.pausedAt !== null;
  if (leftPaused !== rightPaused) return leftPaused ? -1 : 1;
  if (leftPaused && rightPaused) {
    const leftAt = left.flag.pausedAt?.getTime() ?? 0;
    const rightAt = right.flag.pausedAt?.getTime() ?? 0;
    if (leftAt !== rightAt) return rightAt - leftAt;
  }
  if (left.flag.priority !== right.flag.priority)
    return left.flag.priority ? -1 : 1;
  if (left.order.createdAt.getTime() !== right.order.createdAt.getTime()) {
    return right.order.createdAt.getTime() - left.order.createdAt.getTime();
  }
  return right.order.code.localeCompare(left.order.code);
}

function cardOf(
  placement: BoardCardPlacement,
  stages: readonly StageRow[],
  sales: SalesIndex,
  products: Map<string, CatalogProduct>,
): BoardCard {
  const { order, current, flag, salesOrder } = placement;
  const unit = cardUnitOf(placement);
  const targetMicros = cardTargetMicros(placement, stages);
  const blocked =
    placement.column === "accessories" &&
    current !== null &&
    current.doneAt === null &&
    settlementBlocked(order, sales);
  const unitOf = (value: number): number => toQuantity(value);
  return {
    id: order.id,
    orderCode: order.code,
    column: placement.column,
    stage: current?.stage ?? null,
    productName: products.get(order.productId)?.name ?? order.productName,
    customerName: salesOrder?.customer.name ?? null,
    origin: order.origin,
    quantity: unitOf(order.quantityMicros),
    unit,
    outputQuantity: unitOf(cardOutputMicros(placement)),
    targetQuantity: targetMicros === null ? null : unitOf(targetMicros),
    laminateTargetSuggested: placement.laminateTargetSuggested,
    active: cardActive(placement),
    priority: flag.priority,
    paused: flag.pausedAt !== null,
    pauseReason: flag.pauseReason,
    awaitingSettlement: blocked,
    createdAt: order.createdAt.toISOString(),
  };
}

const BOARD_COLUMNS: BoardColumnId[] = [
  "draft",
  "laminate",
  "cut",
  "accessories",
];

export type ProductionScreenReads = {
  rows: WorkOrderRow[];
  stages: StageRow[];
  flags: FlagRow[];
  sales: SalesIndex;
  products: Map<string, CatalogProduct>;
  catalogList: CatalogProduct[];
  materials: CatalogMaterial[];
  bom: Map<string, { materialId: string; quantityMicros: number }[]>;
};

type MaterialRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  material_group: CatalogMaterial["group"];
  material_unit: CatalogMaterial["unit"];
  width_mm: number | null;
  thickness_mic: number | null;
  is_offcut: number;
  kind: string | null;
  status: string;
};

type ComponentRow = {
  product_id: string;
  material_id: string;
  quantity_micros: number;
};

const MATERIAL_COLUMNS =
  "id, code, name, full_name, material_group, material_unit, width_mm, thickness_mic, is_offcut, kind, status";

export async function loadProductionScreenReads(
  env: Env,
  bounds: { from: number; until: number } | null = null,
): Promise<ProductionScreenReads> {
  const catalog = catalogReadStatements(env);
  const components = env.DB.prepare(
    "select product_id, material_id, quantity_micros from product_component order by created_at, id",
  );
  const [results, sales] = await Promise.all([
    env.DB.batch([
      workOrderScreenRowsStatement(env, bounds),
      liveStageRowsStatement(env),
      liveFlagRowsStatement(env),
      catalog.products,
      components,
      env.DB.prepare(`select ${MATERIAL_COLUMNS} from material order by code`),
    ]),
    readSalesIndex(env),
  ]);
  const rows = workOrderRowsFromResult(results[0]);
  const stages = stageRowsFromResult(results[1]);
  const flags = flagRowsFromResult(results[2]);
  const snapshot = catalogSnapshotFromStatements({
    customers: undefined,
    products: results[3],
    boms: results[4],
  });
  const catalogList = snapshot.products;
  const products = new Map(catalogList.map((product) => [product.id, product]));
  const productIds = new Set(catalogList.map((product) => product.id));
  const bom = new Map<
    string,
    { materialId: string; quantityMicros: number }[]
  >();
  for (const row of resultRows<ComponentRow>(results[4])) {
    if (!productIds.has(row.product_id)) continue;
    const lines = bom.get(row.product_id) ?? [];
    lines.push({
      materialId: row.material_id,
      quantityMicros: Number(row.quantity_micros),
    });
    bom.set(row.product_id, lines);
  }
  const materials = resultRows<MaterialRow>(results[5]).map((row) => ({
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    group: row.material_group,
    unit: row.material_unit,
    widthMm: row.width_mm,
    thicknessMic: row.thickness_mic,
    isOffcut: row.is_offcut === 1,
    kind: row.kind,
    active: row.status === "active",
  }));
  return { rows, stages, flags, sales, products, catalogList, materials, bom };
}

function boardColumnsOf(reads: ProductionScreenReads): BoardColumn[] {
  const { rows, sales, products, stages, flags } = reads;
  const live = rows.filter(
    (row) => row.state === "draft" || NOT_CLOSED.has(row.state),
  );
  const stagesByOrder = new Map<string, StageRow[]>();
  for (const stage of stages) {
    const list = stagesByOrder.get(stage.workOrderId) ?? [];
    list.push(stage);
    stagesByOrder.set(stage.workOrderId, list);
  }
  const flagsByOrder = new Map(flags.map((flag) => [flag.workOrderId, flag]));
  const placed: BoardCardPlacement[] = [];
  for (const row of live) {
    const flag = flagsByOrder.get(row.id);
    if (flag === undefined) continue;
    const own = stagesByOrder.get(row.id) ?? [];
    const placement = placementOf(row, own, flag, sales, products);
    if (placement !== null) placed.push(placement);
  }
  return BOARD_COLUMNS.map((column) => {
    const own = placed.filter((placement) => placement.column === column);
    const cards = own
      .sort(orderPlacements)
      .map((placement) =>
        cardOf(
          placement,
          stagesByOrder.get(placement.order.id) ?? [],
          sales,
          products,
        ),
      );
    return { column, cards };
  });
}

export async function productionBoard(
  env: Env,
  request: Request,
  reads?: ProductionScreenReads,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async () => {
    const loaded = reads ?? (await loadProductionScreenReads(env));
    return json({ board: productionBoardView(boardColumnsOf(loaded)) }, 200);
  });
}

function optionsDataOf(reads: ProductionScreenReads): {
  salesOrders: SalesOrderOption[];
  stockProducts: StockProductOption[];
  materials: MaterialOption[];
} {
  const { sales, catalogList, materials, bom } = reads;
  const catalog = new Map(catalogList.map((product) => [product.id, product]));
  const materialNames = new Map(
    materials.map((material) => [material.id, material]),
  );

  const salesOrders: SalesOrderOption[] = [];
  for (const order of sales.orders) {
    if (order.state !== "sale") continue;
    const lines = order.lines
      .filter((line) => {
        if (line.productGroup === "single_film_pouch") return false;
        if (line.productGroup === "laminated_pouch" && line.route === null)
          return false;
        const product = catalog.get(line.productId);
        if (product === undefined || !product.hasBom) return false;
        return (bom.get(line.productId) ?? []).length > 0;
      })
      .map((line) => {
        const product = catalog.get(line.productId);
        const needsLaminate = planFor(product, "sales", line.route).includes(
          "laminate",
        );
        const suggestion = needsLaminate
          ? suggestTargetFor(product, line.quantityMicros)
          : null;
        return {
          id: line.id,
          productId: line.productId,
          productName: product?.name ?? line.productName,
          productGroup: line.productGroup,
          quantity: line.quantity,
          unit: productUnit(line.productGroup),
          route: line.route,
          laminateTargetSuggestion:
            suggestion === null ? null : toQuantity(suggestion),
        };
      });
    if (lines.length === 0) continue;
    salesOrders.push({
      id: order.id,
      code: order.code,
      customerName: order.customer.name,
      lines,
    });
  }

  const stockProducts: StockProductOption[] = [];
  for (const product of catalog.values()) {
    if (product.productGroup !== "tui_ngcs" || !product.hasBom) continue;
    const lines = bom.get(product.id) ?? [];
    if (lines.length === 0) continue;
    stockProducts.push({
      id: product.id,
      name: product.name,
      productGroup: product.productGroup,
      unit: productUnit(product.productGroup),
      bomLines: lines.map((line) => {
        const material = materialNames.get(line.materialId);
        return {
          materialId: line.materialId,
          name: material?.name ?? line.materialId,
          unit: material?.unit ?? "kg",
          quantity: toQuantity(line.quantityMicros),
        };
      }),
    });
  }

  const materialOptions: MaterialOption[] = materials
    .filter((material) => material.active && material.group !== "scrap")
    .map((material) => ({
      id: material.id,
      name: material.name,
      unit: material.unit ?? "kg",
      group: material.group,
      kind: material.kind,
    }));

  return { salesOrders, stockProducts, materials: materialOptions };
}

export async function productionScreen(
  env: Env,
  request: Request,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async () => {
    const bounds = periodSeconds(
      new URL(request.url).searchParams,
      HISTORY_PERIODS,
    );
    const reads = await loadProductionScreenReads(env, bounds);
    const history = reads.rows
      .filter((row) => row.state === "done" || row.state === "cancel")
      .map(({ id, code, state, productName }) => ({
        id,
        code,
        state,
        productName,
      }));
    return json(
      {
        board: productionBoardView(boardColumnsOf(reads)),
        history,
        options: productionOptionsView(optionsDataOf(reads)),
      },
      200,
    );
  });
}

export function planFor(
  product: CatalogProduct | undefined,
  origin: WorkOrderOrigin,
  route: string | null,
) {
  if (product === undefined) return [];
  const stages = stagePlan(
    stepPlan({
      origin,
      productGroup: product.productGroup,
      route,
      closure: product.spec.closure,
      handleType: product.spec.handleType,
      hasTag: product.hasTag,
    }),
  );
  if (
    origin === "sales" &&
    route === "in_house" &&
    product.productGroup === "laminated_pouch" &&
    (product.printType === "offset" || product.printType === "rotogravure")
  ) {
    return ["laminate" as const, ...stages];
  }
  return stages;
}
