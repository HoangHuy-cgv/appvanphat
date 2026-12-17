import { resultRows, type Env } from "../../platform/public.ts";
import {
  SupplyError,
  type StockMove,
  type StockUnit,
  type StockWarehouse,
} from "../model/supply.ts";
import { stockLedgerEntry } from "../schema.ts";
import { availableFilmMicros, availableStockMicros } from "./reservations.ts";
import { dbFor } from "./db.ts";

export type StockReferenceType =
  | "receipt"
  | "print_job"
  | "adjustment"
  | "work_order"
  | "delivery"
  | "blowing_output"
  | "film_purchase";

export type StockMovement = {
  move: StockMove;
  materialId: string | null;
  productId: string | null;
  warehouse: StockWarehouse;
  unit: StockUnit;
  quantityMicros: number;
  referenceType: StockReferenceType;
  referenceId: string;
  referenceLineId: string | null;
};

export type StockPeriodTotal = {
  materialId: string | null;
  productId: string | null;
  warehouse: StockWarehouse;
  unit: StockUnit;
  openingMicros: number;
  inMicros: number;
  outMicros: number;
};

export type StockLedgerRecord = {
  id: string;
  move: StockMove;
  materialId: string | null;
  productId: string | null;
  warehouse: StockWarehouse;
  unit: StockUnit;
  quantityMicros: number;
  referenceType: StockReferenceType;
  referenceId: string;
  referenceLineId: string | null;
  createdAt: Date;
};

export type StockAverageCost = {
  materialId: string | null;
  productId: string | null;
  warehouse: StockWarehouse;
  costMicros: number;
  quantityMicros: number;
};

export async function stockBalanceMicros(
  env: Env,
  warehouse: StockWarehouse,
  materialId: string | null,
  productId: string | null,
): Promise<number> {
  const row = await env.DB.prepare(
    "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where warehouse = ? and material_id is ? and product_id is ?",
  )
    .bind(warehouse, materialId, productId)
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

function keyOf(
  movement: Pick<StockMovement, "materialId" | "productId" | "warehouse">,
): string {
  return `${movement.materialId ?? ""}|${movement.productId ?? ""}|${movement.warehouse}`;
}

/**
 * Reports whether a write failure came from the `stock_ledger_entry_nonnegative`
 * guard, meaning a concurrent movement consumed the balance first.
 */
export function isLedgerGuardAbort(error: unknown): boolean {
  return error instanceof Error && error.message.includes("stock_nonnegative");
}

export async function assertStockCovers(
  env: Env,
  movements: readonly StockMovement[],
): Promise<void> {
  const deltas = new Map<
    string,
    {
      materialId: string | null;
      productId: string | null;
      warehouse: StockWarehouse;
      delta: number;
    }
  >();
  for (const movement of movements) {
    const key = keyOf(movement);
    const entry = deltas.get(key) ?? {
      materialId: movement.materialId,
      productId: movement.productId,
      warehouse: movement.warehouse,
      delta: 0,
    };
    entry.delta += movement.quantityMicros;
    deltas.set(key, entry);
  }
  for (const entry of deltas.values()) {
    if (entry.delta >= 0) continue;
    const balance = await availableStockMicros(
      env,
      entry.warehouse,
      entry.materialId,
      entry.productId,
    );
    if (balance + entry.delta < 0) {
      throw new SupplyError(
        "negative_stock",
        "the movement would drive the stock balance below zero",
      );
    }
  }
}

export function stockLedgerStatement(
  env: Env,
  createdBy: string,
  movement: StockMovement,
  now: Date,
) {
  return env.DB.prepare(
    "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(...ledgerInsertParams(createdBy, movement, now));
}

/**
 * Builds a ledger insert that lands only while the caller-supplied guard
 * still holds inside the same batch, so a concurrent claim wins cleanly.
 */
export function guardedStockLedgerStatement(
  env: Env,
  createdBy: string,
  movement: StockMovement,
  now: Date,
  guardSql: string,
  ...guardParams: unknown[]
) {
  return env.DB.prepare(
    "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) select ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? where " +
      guardSql,
  ).bind(...ledgerInsertParams(createdBy, movement, now), ...guardParams);
}

function ledgerInsertParams(
  createdBy: string,
  movement: StockMovement,
  now: Date,
): unknown[] {
  return [
    crypto.randomUUID(),
    movement.move,
    movement.materialId,
    movement.productId,
    movement.warehouse,
    movement.unit,
    movement.quantityMicros,
    movement.referenceType,
    movement.referenceId,
    movement.referenceLineId,
    createdBy,
    Math.floor(now.getTime() / 1000),
  ];
}

export async function appendStockMovements(
  env: Env,
  createdBy: string,
  movements: readonly StockMovement[],
  now: Date,
): Promise<void> {
  await assertStockCovers(env, movements);
  const db = dbFor(env);
  for (const movement of movements) {
    await db.insert(stockLedgerEntry).values({
      id: crypto.randomUUID(),
      move: movement.move,
      materialId: movement.materialId,
      productId: movement.productId,
      warehouse: movement.warehouse,
      unit: movement.unit,
      quantityMicros: movement.quantityMicros,
      referenceType: movement.referenceType,
      referenceId: movement.referenceId,
      referenceLineId: movement.referenceLineId,
      createdBy,
      createdAt: now,
    });
  }
}

export async function readStockPeriodTotals(
  env: Env,
  fromSeconds: number,
  toSeconds: number,
): Promise<StockPeriodTotal[]> {
  const result = await env.DB.prepare(
    "select material_id, product_id, warehouse, max(unit) as unit, " +
      "coalesce(sum(opening), 0) as opening, coalesce(sum(in_qty), 0) as in_qty, " +
      "coalesce(sum(out_qty), 0) as out_qty from (" +
      "select material_id, product_id, warehouse, max(unit) as unit, " +
      "coalesce(sum(quantity_micros), 0) as opening, 0 as in_qty, 0 as out_qty " +
      "from stock_ledger_entry indexed by stock_ledger_entry_created " +
      "where created_at < ? group by material_id, product_id, warehouse " +
      "union all " +
      "select material_id, product_id, warehouse, max(unit) as unit, 0 as opening, " +
      "coalesce(sum(case when quantity_micros > 0 then quantity_micros else 0 end), 0) as in_qty, " +
      "coalesce(sum(case when quantity_micros < 0 then -quantity_micros else 0 end), 0) as out_qty " +
      "from stock_ledger_entry indexed by stock_ledger_entry_created " +
      "where created_at >= ? and created_at < ? group by material_id, product_id, warehouse " +
      "union all " +
      "select material_id, product_id, warehouse, max(unit) as unit, 0 as opening, 0 as in_qty, 0 as out_qty " +
      "from stock_ledger_entry indexed by stock_ledger_entry_created " +
      "where created_at >= ? group by material_id, product_id, warehouse" +
      ") group by material_id, product_id, warehouse",
  )
    .bind(fromSeconds, fromSeconds, toSeconds, toSeconds)
    .all<{
      material_id: string | null;
      product_id: string | null;
      warehouse: StockWarehouse;
      unit: StockUnit;
      opening: number;
      in_qty: number;
      out_qty: number;
    }>();
  return (result.results ?? []).map((row) => ({
    materialId: row.material_id,
    productId: row.product_id,
    warehouse: row.warehouse,
    unit: row.unit,
    openingMicros: Number(row.opening),
    inMicros: Number(row.in_qty),
    outMicros: Number(row.out_qty),
  }));
}

export async function readStockLedgerRows(
  env: Env,
  filter: {
    materialId: string | null;
    productId: string | null;
    warehouse: StockWarehouse;
    from?: Date | null;
    to?: Date | null;
  },
): Promise<StockLedgerRecord[]> {
  const clauses = ["material_id is ?", "product_id is ?", "warehouse = ?"];
  const params: (string | number | null)[] = [
    filter.materialId,
    filter.productId,
    filter.warehouse,
  ];
  if (filter.from !== undefined && filter.from !== null) {
    clauses.push("created_at >= ?");
    params.push(Math.floor(filter.from.getTime() / 1000));
  }
  if (filter.to !== undefined && filter.to !== null) {
    clauses.push("created_at < ?");
    params.push(Math.floor(filter.to.getTime() / 1000));
  }
  const result = await env.DB.prepare(
    "select id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_at " +
      `from stock_ledger_entry where ${clauses.join(" and ")} order by created_at, id`,
  )
    .bind(...params)
    .all<{
      id: string;
      move: StockMove;
      material_id: string | null;
      product_id: string | null;
      warehouse: StockWarehouse;
      unit: StockUnit;
      quantity_micros: number;
      reference_type: StockReferenceType;
      reference_id: string;
      reference_line_id: string | null;
      created_at: number;
    }>();
  return (result.results ?? []).map((row) => ({
    id: row.id,
    move: row.move,
    materialId: row.material_id,
    productId: row.product_id,
    warehouse: row.warehouse,
    unit: row.unit,
    quantityMicros: Number(row.quantity_micros),
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    referenceLineId: row.reference_line_id,
    createdAt: new Date(Number(row.created_at) * 1000),
  }));
}

export async function readStockAverageCosts(
  env: Env,
): Promise<StockAverageCost[]> {
  const result = await env.DB.prepare(
    "select e.material_id, e.product_id, e.warehouse, " +
      "sum(e.quantity_micros * l.unit_price) as cost, sum(e.quantity_micros) as qty " +
      "from stock_ledger_entry e " +
      "join receipt_line rl on rl.id = e.reference_line_id " +
      "join purchase_order_line l on l.id = rl.purchase_order_line_id " +
      "where e.move = 'receipt' and e.quantity_micros > 0 group by e.material_id, e.product_id, e.warehouse",
  ).all<{
    material_id: string | null;
    product_id: string | null;
    warehouse: StockWarehouse;
    cost: number;
    qty: number;
  }>();
  return (result.results ?? []).map((row) => ({
    materialId: row.material_id,
    productId: row.product_id,
    warehouse: row.warehouse,
    costMicros: Number(row.cost),
    quantityMicros: Number(row.qty),
  }));
}

export async function readSupplyCodes(
  env: Env,
  receiptIds: readonly string[],
  printJobIds: readonly string[],
): Promise<Map<string, string>> {
  const codes = new Map<string, string>();
  if (receiptIds.length > 0) {
    const marks = receiptIds.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `select id, code from receipt where id in (${marks})`,
    )
      .bind(...receiptIds)
      .all<{ id: string; code: string }>();
    for (const row of result.results ?? [])
      codes.set(`receipt:${row.id}`, row.code);
  }
  if (printJobIds.length > 0) {
    const marks = printJobIds.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `select id, code from print_job where id in (${marks})`,
    )
      .bind(...printJobIds)
      .all<{ id: string; code: string }>();
    for (const row of result.results ?? [])
      codes.set(`print_job:${row.id}`, row.code);
  }
  return codes;
}

export async function readStockLatestUnit(
  env: Env,
  materialId: string | null,
  productId: string | null,
): Promise<StockUnit | null> {
  const row = await env.DB.prepare(
    "select unit from stock_ledger_entry where material_id is ? and product_id is ? order by created_at desc, id desc limit 1",
  )
    .bind(materialId, productId)
    .first<{ unit: StockUnit }>();
  return row === null ? null : row.unit;
}

export type AvailableFilmStock = {
  id: string;
  name: string;
  widthMm: number | null;
  thicknessMic: number | null;
  isOffcut: boolean;
  unit: StockUnit;
  quantityMicros: number;
};

type RawAvailableFilmStock = Omit<AvailableFilmStock, "isOffcut"> & {
  isOffcut: number;
};

export function availableFilmStockStatement(env: Env) {
  return env.DB.prepare(
    `select m.id, m.name, m.width_mm as widthMm, m.thickness_mic as thicknessMic, m.is_offcut as isOffcut, e.unit, ${availableFilmMicros} as quantityMicros ` +
      "from stock_ledger_entry e join material m on m.id = e.material_id " +
      "where e.warehouse = 'van_phat' and e.product_id is null and m.material_group = 'film' and m.status = 'active' " +
      "group by m.id, e.unit having quantityMicros > 0 order by m.name, m.id, e.unit",
  );
}

export function availableFilmStockFromStatement(
  result: D1Result<unknown>,
): AvailableFilmStock[] {
  return resultRows<RawAvailableFilmStock>(result).map((row) => ({
    ...row,
    isOffcut: row.isOffcut === 1,
  }));
}

export async function readAvailableFilmStock(
  env: Env,
): Promise<AvailableFilmStock[]> {
  const result =
    await availableFilmStockStatement(env).all<RawAvailableFilmStock>();
  return availableFilmStockFromStatement(result);
}
