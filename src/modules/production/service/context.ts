import type { Env } from "../../platform/public.ts";
import {
  listMaterials,
  readProducts,
  type CatalogMaterial,
  type CatalogProduct,
} from "../../catalog/public.ts";
import {
  availableStockMicros,
  type StockMovement,
  type StockUnit,
  type StockWarehouse,
} from "../../supply/public.ts";
import { ProductionError } from "../model/production.ts";
import {
  listFlagRows,
  listIssueRows,
  listMaterialRows,
  listStageRows,
  readWorkOrderRow,
  type FlagRow,
  type IssueRow,
  type MaterialLineRow,
  type StageRow,
  type WorkOrderRow,
} from "./store.ts";

export type ProductionContext = {
  order: WorkOrderRow;
  flag: FlagRow;
  materials: MaterialLineRow[];
  issues: IssueRow[];
  stages: StageRow[];
  product: CatalogProduct | undefined;
  catalogMaterials: Map<string, CatalogMaterial>;
};

function defaultFlag(workOrderId: string, updatedAt: Date): FlagRow {
  return {
    workOrderId,
    priority: false,
    pausedAt: null,
    pauseReason: null,
    updatedAt,
  };
}

export async function loadContext(
  env: Env,
  id: string,
): Promise<ProductionContext> {
  const order = await readWorkOrderRow(env, id);
  if (order === null)
    throw new ProductionError(
      "work_order_not_found",
      `${id} names no work order`,
    );
  const [materials, issues, stages, flags] = await Promise.all([
    listMaterialRows(env, [order.id]),
    listIssueRows(env, [order.id]),
    listStageRows(env, [order.id]),
    listFlagRows(env, [order.id]),
  ]);
  const [products, catalog] = await Promise.all([
    readProducts(env, [order.productId]),
    listMaterials(env),
  ]);
  return {
    order,
    flag: flags[0] ?? defaultFlag(order.id, order.updatedAt),
    materials,
    issues,
    stages,
    product: products.get(order.productId),
    catalogMaterials: new Map(
      catalog.map((material) => [material.id, material]),
    ),
  };
}

export async function assertIssueCovered(
  env: Env,
  rows: readonly {
    materialId: string;
    productId: string | null;
    warehouse: StockWarehouse;
    unit: StockUnit;
    quantityMicros: number;
  }[],
  code: "insufficient_raw_material" | "negative_stock",
  owningLineId: string | null = null,
): Promise<void> {
  const needed = new Map<
    string,
    {
      materialId: string;
      productId: string | null;
      warehouse: StockWarehouse;
      delta: number;
    }
  >();
  for (const row of rows) {
    const key = `${row.materialId}|${row.productId ?? ""}|${row.warehouse}`;
    const entry = needed.get(key) ?? {
      materialId: row.materialId,
      productId: row.productId,
      warehouse: row.warehouse,
      delta: 0,
    };
    entry.delta += row.quantityMicros;
    needed.set(key, entry);
  }
  for (const entry of needed.values()) {
    if (entry.delta >= 0) continue;
    const balance = await availableStockMicros(
      env,
      entry.warehouse,
      entry.materialId,
      entry.productId,
      owningLineId,
    );
    if (balance + entry.delta < 0) {
      throw new ProductionError(
        code,
        "the stock balance cannot cover the material issue",
      );
    }
  }
}

export function workOrderMovement(input: {
  move: StockMovement["move"];
  materialId: string | null;
  productId: string | null;
  warehouse: StockWarehouse;
  unit: StockUnit;
  quantityMicros: number;
  workOrderId: string;
  lineId: string | null;
}): StockMovement {
  return {
    move: input.move,
    materialId: input.materialId,
    productId: input.productId,
    warehouse: input.warehouse,
    unit: input.unit,
    quantityMicros: input.quantityMicros,
    referenceType: "work_order",
    referenceId: input.workOrderId,
    referenceLineId: input.lineId,
  };
}

/**
 * Matches the work order only while it still sits in one of the given
 * states. Conditional writes carrying this guard land for exactly one
 * racing claim, so the loser's batch changes nothing.
 */
export function workOrderStateGuard(
  id: string,
  states: readonly [string, ...string[]],
): { sql: string; params: readonly unknown[] } {
  return {
    sql: `exists (select 1 from work_order where id = ? and state in (${states.map(() => "?").join(", ")}))`,
    params: [id, ...states],
  };
}

/**
 * Builds a `work_order_issue` insert that lands only while the guard still
 * holds inside the same batch.
 */
export function guardedIssueStatement(
  env: Env,
  row: {
    workOrderId: string;
    kind: "issue" | "issue_return";
    materialId: string;
    productId: string | null;
    unit: StockUnit;
    quantityMicros: number;
    createdBy: string;
    seconds: number;
  },
  guard: { sql: string; params: readonly unknown[] },
): D1PreparedStatement {
  return env.DB.prepare(
    "insert into work_order_issue (id, work_order_id, kind, material_id, product_id, unit, quantity_micros, note, created_by, created_at) " +
      "select ?, ?, ?, ?, ?, ?, ?, null, ?, ? where " +
      guard.sql,
  ).bind(
    crypto.randomUUID(),
    row.workOrderId,
    row.kind,
    row.materialId,
    row.productId,
    row.unit,
    row.quantityMicros,
    row.createdBy,
    row.seconds,
    ...guard.params,
  );
}
