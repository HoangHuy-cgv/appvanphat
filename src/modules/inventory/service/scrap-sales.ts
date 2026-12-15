import {
  assertBlowingMonthOpen,
  cancelScrapSaleRecord,
  createVoucherRecord,
  insertScrapSaleRecord,
  listAllVoucherRows,
  listScrapSaleRecords,
  MoneyError,
  parseAccount,
  parseVoucherAmount,
  readScrapSaleById,
  readScrapSaleByVoucher,
  readVoucherRow,
  updateVoucherStateRow,
  type ScrapSaleRow,
} from "../../cash/public.ts";
import {
  allocateCode,
  isOneOf,
  MICROS,
  recordChange,
  type Env,
} from "../../platform/public.ts";
import {
  member,
  parseMicros,
  STOCK_WAREHOUSES,
  stockBalanceMicros,
  stockLedgerStatement,
  SupplyError,
  type StockWarehouse,
} from "../../supply/public.ts";
import { InventoryError } from "../model/inventory.ts";
import { loadItemCatalog, type ItemCatalog } from "./items.ts";
import { json, optionalText, readBody, withSession } from "./session.ts";

function parseWarehouse(value: unknown): StockWarehouse {
  if (!member(STOCK_WAREHOUSES, value)) {
    throw new InventoryError(
      "invalid_warehouse",
      `${String(value)} is not a stock warehouse`,
    );
  }
  return value;
}

const SCRAP_SALE_STATES = ["posted", "cancel"] as const;

const D1_MAX_PARAMS = 100;

function parseScrapState(value: unknown): (typeof SCRAP_SALE_STATES)[number] {
  if (!isOneOf(SCRAP_SALE_STATES, value)) {
    throw new InventoryError(
      "scrap_sale_not_found",
      `${String(value)} is not a scrap sale state`,
    );
  }
  return value;
}

type ScrapSaleView = {
  id: string;
  materialId: string;
  materialCode: string;
  materialName: string;
  materialFullName: string | null;
  warehouse: StockWarehouse;
  quantity: number;
  amount: number;
  note: string | null;
  state: "posted" | "cancel";
  stockCode: string;
  voucherCode: string;
  createdAt: string;
  cancelReason: string | null;
};

async function readAdjustmentCodes(
  env: Env,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const out = new Map<string, string>();
  for (let start = 0; start < unique.length; start += D1_MAX_PARAMS) {
    const chunk = unique.slice(start, start + D1_MAX_PARAMS);
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `select id, code from stock_adjustment where id in (${marks})`,
    )
      .bind(...chunk)
      .all<{ id: string; code: string }>();
    for (const row of result.results ?? []) out.set(row.id, row.code);
  }
  return out;
}

export type ScrapReads = {
  rows: ScrapSaleRow[];
  catalog: ItemCatalog;
  voucherById: Map<string, string>;
  adjustmentCodes: Map<string, string>;
};

export async function loadScrapReads(
  env: Env,
  catalog?: ItemCatalog,
): Promise<ScrapReads> {
  const [loadedCatalog, rows, vouchers] = await Promise.all([
    catalog ?? loadItemCatalog(env),
    listScrapSaleRecords(env),
    listAllVoucherRows(env),
  ]);
  const voucherById = new Map(
    vouchers.map((voucher) => [voucher.id, voucher.code]),
  );
  const adjustmentCodes = await readAdjustmentCodes(
    env,
    rows.map((row) => row.stockAdjustmentId),
  );
  return { rows, catalog: loadedCatalog, voucherById, adjustmentCodes };
}

export function scrapSaleViewsOf(
  reads: ScrapReads,
  rows: readonly ScrapSaleRow[] = reads.rows,
): ScrapSaleView[] {
  return rows.map((row) => {
    const material = reads.catalog.materials.get(row.materialId);
    return {
      id: row.id,
      materialId: row.materialId,
      materialCode: material?.code ?? row.materialId,
      materialName: material?.name ?? row.materialId,
      materialFullName: material?.fullName ?? null,
      warehouse: parseWarehouse(row.warehouse),
      quantity: Number(row.quantityMicros) / MICROS,
      amount: row.amount,
      note: row.note,
      state: parseScrapState(row.state),
      stockCode: reads.adjustmentCodes.get(row.stockAdjustmentId) ?? "",
      voucherCode: reads.voucherById.get(row.cashVoucherId) ?? "",
      createdAt: new Date(Number(row.createdAt) * 1000).toISOString(),
      cancelReason: row.cancelReason,
    };
  });
}

async function toViews(
  env: Env,
  rows: readonly ScrapSaleRow[],
): Promise<ScrapSaleView[]> {
  const [catalog, vouchers] = await Promise.all([
    loadItemCatalog(env),
    listAllVoucherRows(env),
  ]);
  const voucherById = new Map(
    vouchers.map((voucher) => [voucher.id, voucher.code]),
  );
  const adjustmentCodes = await readAdjustmentCodes(
    env,
    rows.map((row) => row.stockAdjustmentId),
  );
  return scrapSaleViewsOf({
    rows: [...rows],
    catalog,
    voucherById,
    adjustmentCodes,
  });
}

export async function createScrapSale(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "record_scrap_sale" },
    async (session) => {
      const raw = await readBody(request);
      const materialId = optionalText(raw.materialId) ?? "";
      if (materialId === "")
        throw new InventoryError(
          "item_not_found",
          "a scrap sale names one material",
        );
      const warehouse = parseWarehouse(optionalText(raw.warehouse));
      const quantityMicros = parseMicros(raw.quantity, "kg");
      const amount = parseVoucherAmount(raw.amount);
      const account = parseAccount(optionalText(raw.account));
      const note = optionalText(raw.note);
      await assertBlowingMonthOpen(env, warehouse, now);

      const catalog = await loadItemCatalog(env);
      const material = catalog.materials.get(materialId);
      if (!material)
        throw new InventoryError(
          "item_not_found",
          `${materialId} names no material`,
        );
      if (!material.active)
        throw new InventoryError(
          "item_inactive",
          `${material.name} left the active list`,
        );
      if (material.group !== "scrap" || (material.unit ?? "kg") !== "kg") {
        throw new InventoryError(
          "not_scrap_material",
          `${material.name} is not scrap weighed in kilograms`,
        );
      }

      const stock = await stockBalanceMicros(env, warehouse, materialId, null);
      if (stock < quantityMicros) {
        throw new SupplyError(
          "negative_stock",
          "scrap stock cannot cover the sold kilograms",
        );
      }

      const book = stock;
      const actual = stock - quantityMicros;
      const adjustmentId = crypto.randomUUID();
      const allocatedAdjustment = await allocateCode(env, {
        request: { kind: "document", prefix: "KK" },
        requestId: `stock-adjustment:${adjustmentId}`,
      });
      const voucher = await createVoucherRecord(
        env,
        session.actor,
        {
          kind: "receive",
          category: "scrap_sale",
          partnerId: null,
          employeeId: null,
          account,
          unit: warehouse,
          amount,
          state: "posted",
          note,
          createdBy: session.employeeId,
          postedBy: session.employeeId,
          postedAt: now,
          settlementMonth: null,
        },
        now,
      );

      try {
        const at = Math.floor(now.getTime() / 1000);
        const writeAdjustment = env.DB.prepare(
          "insert into stock_adjustment (id, code, material_id, product_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, note, created_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).bind(
          adjustmentId,
          allocatedAdjustment.code,
          materialId,
          null,
          warehouse,
          "kg",
          book,
          actual,
          actual - book,
          note,
          session.employeeId,
          at,
        );
        const writeLedger = stockLedgerStatement(
          env,
          session.employeeId,
          {
            move: "adjustment",
            materialId,
            productId: null,
            warehouse,
            unit: "kg",
            quantityMicros: actual - book,
            referenceType: "adjustment",
            referenceId: adjustmentId,
            referenceLineId: null,
          },
          now,
        );
        await env.DB.batch([writeAdjustment, writeLedger]);
        await insertScrapSaleRecord(
          env,
          {
            stockAdjustmentId: adjustmentId,
            cashVoucherId: voucher.id,
            materialId,
            warehouse,
            quantityMicros,
            amount,
            note,
            createdBy: session.employeeId,
          },
          now,
        );
      } catch (error) {
        await updateVoucherStateRow(env, voucher.id, { state: "cancel" }, now);
        await recordChange(env, session.actor, {
          entity: "cash_voucher",
          entityId: voucher.id,
          field: "state",
          before: "posted",
          after: "cancel",
          reason: "scrap sale stock write failed",
        });
        throw error;
      }

      const stored = await readScrapSaleByVoucher(env, voucher.id);
      if (!stored) throw new InventoryError("scrap_sale_not_found", voucher.id);
      const [view] = await toViews(env, [stored]);
      return json({ sale: view }, 201);
    },
  );
}

export async function listScrapSales(
  env: Env,
  request: Request,
  reads?: ScrapReads,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "record_stock_adjustment" },
    async () => {
      const url = new URL(request.url);
      const warehouseParam = optionalText(url.searchParams.get("warehouse"));
      const warehouse =
        warehouseParam === null ? null : parseWarehouse(warehouseParam);
      const loaded = reads ?? (await loadScrapReads(env));
      const rows =
        warehouse === null
          ? loaded.rows
          : loaded.rows.filter((row) => row.warehouse === warehouse);
      return json({ sales: scrapSaleViewsOf(loaded, rows) }, 200);
    },
  );
}

export async function cancelScrapSale(
  env: Env,
  request: Request,
  id: string,
  now: Date = new Date(),
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "record_scrap_sale" },
    async (session) => {
      const stored = await readScrapSaleById(env, id);
      if (!stored)
        throw new InventoryError(
          "scrap_sale_not_found",
          `${id} names no scrap sale`,
        );
      if (stored.state !== "posted") {
        throw new MoneyError(
          "invalid_voucher_state",
          `${stored.id} is already cancelled`,
        );
      }
      const reason = optionalText((await readBody(request)).reason);
      if (reason === null) {
        throw new SupplyError(
          "missing_reason",
          "cancelling a scrap sale requires a reason",
        );
      }
      await assertBlowingMonthOpen(
        env,
        parseWarehouse(stored.warehouse),
        new Date(Number(stored.createdAt) * 1000),
      );

      const voucher = await readVoucherRow(env, stored.cashVoucherId);
      if (!voucher || voucher.state !== "posted") {
        throw new MoneyError(
          "invalid_voucher_state",
          `${stored.id} has no posted voucher to cancel`,
        );
      }

      const stock = await stockBalanceMicros(
        env,
        parseWarehouse(stored.warehouse),
        stored.materialId,
        null,
      );
      const book = stock;
      const actual = stock + Number(stored.quantityMicros);
      const reversalId = crypto.randomUUID();
      const allocatedReversal = await allocateCode(env, {
        request: { kind: "document", prefix: "KK" },
        requestId: `stock-adjustment:${reversalId}`,
      });
      const at = Math.floor(now.getTime() / 1000);
      const writeReversal = env.DB.prepare(
        "insert into stock_adjustment (id, code, material_id, product_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, note, created_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        reversalId,
        allocatedReversal.code,
        stored.materialId,
        null,
        stored.warehouse,
        "kg",
        book,
        actual,
        actual - book,
        stored.note,
        session.employeeId,
        at,
      );
      const writeLedger = stockLedgerStatement(
        env,
        session.employeeId,
        {
          move: "adjustment",
          materialId: stored.materialId,
          productId: null,
          warehouse: parseWarehouse(stored.warehouse),
          unit: "kg",
          quantityMicros: actual - book,
          referenceType: "adjustment",
          referenceId: reversalId,
          referenceLineId: null,
        },
        now,
      );
      await env.DB.batch([writeReversal, writeLedger]);
      await updateVoucherStateRow(env, voucher.id, { state: "cancel" }, now);
      await recordChange(env, session.actor, {
        entity: "cash_voucher",
        entityId: voucher.id,
        field: "state",
        before: "posted",
        after: "cancel",
        reason,
      });
      const cancelled = await cancelScrapSaleRecord(
        env,
        stored.id,
        { reason, cancelledBy: session.employeeId },
        now,
      );
      const [view] = await toViews(env, [cancelled]);
      return json({ sale: view }, 200);
    },
  );
}
