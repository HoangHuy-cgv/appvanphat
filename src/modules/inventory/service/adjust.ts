import { allocateCode } from "../../platform/public.ts";
import type { Env } from "../../platform/public.ts";
import { assertBlowingMonthOpen } from "../../cash/public.ts";
import {
  STOCK_WAREHOUSES,
  member,
  parseMicros,
  readStockLatestUnit,
  stockBalanceMicros,
  stockLedgerStatement,
  toQuantity,
  type StockWarehouse,
} from "../../supply/public.ts";
import { InventoryError } from "../model/inventory.ts";
import { identityOf, loadItemCatalog, resolveItem } from "./items.ts";
import { json, optionalText, readBody, withSession } from "./session.ts";

function parseWarehouse(value: string | null): StockWarehouse {
  if (!member(STOCK_WAREHOUSES, value)) {
    throw new InventoryError(
      "invalid_warehouse",
      `${String(value)} is not a stock warehouse`,
    );
  }
  return value;
}

export async function adjustStock(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "record_stock_adjustment" },
    async (session) => {
      const body = await readBody(request);
      const itemId = optionalText(body.itemId);
      if (itemId === null)
        throw new InventoryError(
          "item_not_found",
          "an adjustment names one item",
        );
      const warehouse = parseWarehouse(optionalText(body.warehouse));
      await assertBlowingMonthOpen(env, warehouse, now);

      const catalog = await loadItemCatalog(env);
      const item = resolveItem(catalog, itemId, { allowPair: true });
      const material =
        item.materialId === null
          ? undefined
          : catalog.materials.get(item.materialId);
      const product =
        item.productId === null
          ? undefined
          : catalog.products.get(item.productId);
      if (
        (material !== undefined && !material.active) ||
        (product !== undefined && !product.active)
      ) {
        throw new InventoryError(
          "item_inactive",
          `${itemId} left the active list`,
        );
      }
      const latest = await readStockLatestUnit(
        env,
        item.materialId,
        item.productId,
      );
      const identity = identityOf(
        catalog,
        item.materialId,
        item.productId,
        warehouse,
        latest,
      );

      const actualMicros = parseMicros(
        body.actualQuantity,
        identity.unit,
        true,
      );
      const bookMicros = await stockBalanceMicros(
        env,
        warehouse,
        item.materialId,
        item.productId,
      );
      if (bookMicros < 0) {
        throw new InventoryError(
          "negative_book_balance",
          "the ledger balance is negative; correct it before a count",
        );
      }
      const deltaMicros = actualMicros - bookMicros;
      if (deltaMicros === 0) {
        throw new InventoryError(
          "no_change",
          "the counted quantity matches the ledger balance",
        );
      }

      const id = crypto.randomUUID();
      const allocated = await allocateCode(env, {
        request: { kind: "document", prefix: "KK" },
        requestId: id,
        at: now,
      });
      const note = optionalText(body.note);

      const at = Math.floor(now.getTime() / 1000);
      const writeAdjustment = env.DB.prepare(
        "insert into stock_adjustment (id, code, material_id, product_id, warehouse, unit, book_quantity_micros, actual_quantity_micros, delta_micros, note, created_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        id,
        allocated.code,
        item.materialId,
        item.productId,
        warehouse,
        identity.unit,
        bookMicros,
        actualMicros,
        deltaMicros,
        note,
        session.employeeId,
        at,
      );
      const writeLedger = stockLedgerStatement(
        env,
        session.employeeId,
        {
          move: "adjustment",
          materialId: item.materialId,
          productId: item.productId,
          warehouse,
          unit: identity.unit,
          quantityMicros: deltaMicros,
          referenceType: "adjustment",
          referenceId: id,
          referenceLineId: null,
        },
        now,
      );
      await env.DB.batch([writeAdjustment, writeLedger]);

      return json(
        {
          adjustment: {
            id,
            code: allocated.code,
            itemId: identity.id,
            warehouse,
            unit: identity.unit,
            bookQuantity: toQuantity(bookMicros),
            actualQuantity: toQuantity(actualMicros),
            delta: toQuantity(deltaMicros),
            note,
            createdAt: now.toISOString(),
          },
        },
        201,
      );
    },
  );
}
