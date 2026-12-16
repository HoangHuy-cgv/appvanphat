import { and, eq, inArray, isNull } from "drizzle-orm";

import { resultRows, type Env } from "../../platform/public.ts";
import {
  purchaseOrderAmount,
  purchaseOrderState,
  parsePurchaseLineKind,
  parsePurchaseOrigin,
  parsePurchaseUnit,
  parseReceiptState,
  parseReturnReason,
  parseStockUnit,
} from "../model/supply.ts";
import {
  purchaseOrder,
  purchaseOrderLine,
  receipt,
  receiptLine,
} from "../schema.ts";
import { dbFor } from "./db.ts";
import type {
  LineRow,
  OrderRow,
  PurchaseLineRecord,
  PurchaseOrderRecord,
  ReceiptLineRow,
  ReceiptRecord,
  ReceiptRow,
} from "./purchase-order-types.ts";

function toReceipt(
  row: ReceiptRow,
  lines: readonly ReceiptLineRow[],
): ReceiptRecord {
  return {
    id: row.id,
    code: row.code,
    purchaseOrderId: row.purchaseOrderId,
    state: parseReceiptState(row.state),
    isReturn: row.isReturn,
    returnAgainst: row.returnAgainst,
    returnReason: parseReturnReason(row.returnReason),
    proofPhotoKey: row.proofPhotoKey,
    note: row.note,
    createdBy: row.createdBy,
    postedBy: row.postedBy,
    postedAt: row.postedAt,
    createdAt: row.createdAt,
    lines: lines
      .filter((line) => line.receiptId === row.id)
      .map((line) => ({
        id: line.id,
        purchaseOrderLineId: line.purchaseOrderLineId,
        quantityMicros: line.quantityMicros,
      })),
  };
}

function assemble(
  order: OrderRow,
  lineRows: readonly LineRow[],
  receipts: readonly ReceiptRecord[],
): PurchaseOrderRecord {
  const posted = receipts.filter((entry) => entry.state === "receipt_done");
  const lines = lineRows
    .filter((line) => line.purchaseOrderId === order.id)
    .sort((left, right) => left.position - right.position)
    .map((line): PurchaseLineRecord => {
      let receivedMicros = 0;
      let returnedMicros = 0;
      for (const entry of posted) {
        for (const item of entry.lines) {
          if (item.purchaseOrderLineId !== line.id) continue;
          if (entry.isReturn) returnedMicros += item.quantityMicros;
          else receivedMicros += item.quantityMicros;
        }
      }
      return {
        id: line.id,
        position: line.position,
        kind: parsePurchaseLineKind(line.kind),
        materialId: line.materialId,
        productId: line.productId,
        salesOrderLineId: line.salesOrderLineId,
        name: line.name,
        fullName: line.fullName,
        unit: parseStockUnit(line.unit),
        unitPrice: line.unitPrice,
        orderedMicros: line.quantityMicros,
        receivedMicros,
        returnedMicros,
        netReceivedMicros: receivedMicros - returnedMicros,
      };
    });
  const state = purchaseOrderState(
    { closed: order.closedAt !== null, cancelled: order.cancelledAt !== null },
    lines,
  );
  return {
    id: order.id,
    code: order.code,
    origin: parsePurchaseOrigin(order.origin),
    salesOrderId: order.salesOrderId,
    supplierId: order.supplierId,
    unit: parsePurchaseUnit(order.unit),
    vatRate: order.vatRate,
    invoiced: order.invoiced,
    invoiceNumber: order.invoiceNumber ?? null,
    note: order.note,
    closedAt: order.closedAt,
    cancelledAt: order.cancelledAt,
    createdBy: order.createdBy,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    state,
    amount: purchaseOrderAmount(state, order.vatRate, lines),
    hasPostedReceipts: posted.length > 0,
    lines,
    receipts: [...receipts].sort(
      (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
    ),
  };
}

type PurchaseOrderRawRow = {
  id: string;
  code: string;
  origin: string;
  sales_order_id: string | null;
  supplier_id: string;
  unit: string;
  vat_rate: number;
  invoiced: number;
  invoice_number: string | null;
  note: string | null;
  closed_at: number | null;
  cancelled_at: number | null;
  created_by: string;
  created_at: number;
  updated_at: number;
};

type PurchaseOrderLineRawRow = {
  id: string;
  purchase_order_id: string;
  position: number;
  kind: string;
  material_id: string | null;
  product_id: string | null;
  sales_order_line_id: string | null;
  name: string;
  full_name: string | null;
  unit: string;
  quantity_micros: number;
  unit_price: number;
  created_at: number;
  updated_at: number;
};

type ReceiptRawRow = {
  id: string;
  code: string;
  purchase_order_id: string;
  state: string;
  is_return: number;
  return_against: string | null;
  return_reason: string | null;
  proof_photo_key: string | null;
  note: string | null;
  created_by: string;
  posted_by: string | null;
  posted_at: number | null;
  created_at: number;
  updated_at: number;
};

type ReceiptLineRawRow = {
  id: string;
  receipt_id: string;
  purchase_order_line_id: string;
  quantity_micros: number;
  created_at: number;
};

function instantOf(value: number): Date {
  return new Date(Number(value) * 1000);
}

function nullableInstantOf(value: number | null): Date | null {
  return value === null ? null : instantOf(value);
}

function orderRowOf(row: PurchaseOrderRawRow): OrderRow {
  return {
    id: row.id,
    code: row.code,
    origin: row.origin,
    salesOrderId: row.sales_order_id,
    supplierId: row.supplier_id,
    unit: row.unit,
    vatRate: Number(row.vat_rate),
    invoiced: Number(row.invoiced) === 1,
    invoiceNumber: row.invoice_number,
    note: row.note,
    closedAt: nullableInstantOf(row.closed_at),
    cancelledAt: nullableInstantOf(row.cancelled_at),
    createdBy: row.created_by,
    createdAt: instantOf(row.created_at),
    updatedAt: instantOf(row.updated_at),
  };
}

function lineRowOf(row: PurchaseOrderLineRawRow): LineRow {
  return {
    id: row.id,
    purchaseOrderId: row.purchase_order_id,
    position: Number(row.position),
    kind: row.kind,
    materialId: row.material_id,
    productId: row.product_id,
    salesOrderLineId: row.sales_order_line_id,
    name: row.name,
    fullName: row.full_name,
    unit: row.unit,
    quantityMicros: Number(row.quantity_micros),
    unitPrice: Number(row.unit_price),
    createdAt: instantOf(row.created_at),
    updatedAt: instantOf(row.updated_at),
  };
}

function receiptRowOf(row: ReceiptRawRow): ReceiptRow {
  return {
    id: row.id,
    code: row.code,
    purchaseOrderId: row.purchase_order_id,
    state: row.state,
    isReturn: Number(row.is_return) === 1,
    returnAgainst: row.return_against,
    returnReason: row.return_reason,
    proofPhotoKey: row.proof_photo_key,
    note: row.note,
    createdBy: row.created_by,
    postedBy: row.posted_by,
    postedAt: nullableInstantOf(row.posted_at),
    createdAt: instantOf(row.created_at),
    updatedAt: instantOf(row.updated_at),
  };
}

function receiptLineRowOf(row: ReceiptLineRawRow): ReceiptLineRow {
  return {
    id: row.id,
    receiptId: row.receipt_id,
    purchaseOrderLineId: row.purchase_order_line_id,
    quantityMicros: Number(row.quantity_micros),
    createdAt: instantOf(row.created_at),
  };
}

export type PurchaseOrderReadStatements = {
  orders: D1PreparedStatement;
  lines: D1PreparedStatement;
  receipts: D1PreparedStatement;
  receiptLines: D1PreparedStatement;
};

export function purchaseOrderReadStatements(
  env: Env,
): PurchaseOrderReadStatements {
  return {
    orders: env.DB.prepare(
      "select id, code, origin, sales_order_id, supplier_id, unit, vat_rate, invoiced, invoice_number, note, " +
        "closed_at, cancelled_at, created_by, created_at, updated_at from purchase_order",
    ),
    lines: env.DB.prepare(
      "select id, purchase_order_id, position, kind, material_id, product_id, sales_order_line_id, name, full_name, " +
        "unit, quantity_micros, unit_price, created_at, updated_at from purchase_order_line",
    ),
    receipts: env.DB.prepare(
      "select id, code, purchase_order_id, state, is_return, return_against, return_reason, proof_photo_key, " +
        "note, created_by, posted_by, posted_at, created_at, updated_at from receipt",
    ),
    receiptLines: env.DB.prepare(
      "select id, receipt_id, purchase_order_line_id, quantity_micros, created_at from receipt_line",
    ),
  };
}

export function purchaseOrderRecordsFromStatements(input: {
  orders: unknown;
  lines: unknown;
  receipts: unknown;
  receiptLines: unknown;
}): PurchaseOrderRecord[] {
  const orders = resultRows<PurchaseOrderRawRow>(input.orders).map(orderRowOf);
  const lines = resultRows<PurchaseOrderLineRawRow>(input.lines).map(lineRowOf);
  const receiptLines = resultRows<ReceiptLineRawRow>(input.receiptLines).map(
    receiptLineRowOf,
  );
  const receipts = resultRows<ReceiptRawRow>(input.receipts).map((row) =>
    toReceipt(receiptRowOf(row), receiptLines),
  );
  return orders
    .map((order) =>
      assemble(
        order,
        lines,
        receipts.filter((entry) => entry.purchaseOrderId === order.id),
      ),
    )
    .sort(
      (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
    );
}

async function loadRecords(
  env: Env,
  orders: readonly OrderRow[],
): Promise<PurchaseOrderRecord[]> {
  if (orders.length === 0) return [];
  const db = dbFor(env);
  const ids = orders.map((order) => order.id);
  const [lineRows, receiptRows] = await Promise.all([
    db
      .select()
      .from(purchaseOrderLine)
      .where(inArray(purchaseOrderLine.purchaseOrderId, ids))
      .all(),
    db
      .select()
      .from(receipt)
      .where(inArray(receipt.purchaseOrderId, ids))
      .all(),
  ]);
  const receiptLineRows =
    receiptRows.length === 0
      ? []
      : await db
          .select()
          .from(receiptLine)
          .where(
            inArray(
              receiptLine.receiptId,
              receiptRows.map((row) => row.id),
            ),
          )
          .all();
  const receipts = receiptRows.map((row) => toReceipt(row, receiptLineRows));
  return orders.map((order) =>
    assemble(
      order,
      lineRows,
      receipts.filter((entry) => entry.purchaseOrderId === order.id),
    ),
  );
}

export async function listPurchaseOrderRecords(
  env: Env,
): Promise<PurchaseOrderRecord[]> {
  const statements = purchaseOrderReadStatements(env);
  const results = await env.DB.batch([
    statements.orders,
    statements.lines,
    statements.receipts,
    statements.receiptLines,
  ]);
  return purchaseOrderRecordsFromStatements({
    orders: results[0],
    lines: results[1],
    receipts: results[2],
    receiptLines: results[3],
  });
}

export async function readPurchaseOrderRecord(
  env: Env,
  id: string,
): Promise<PurchaseOrderRecord | null> {
  const found = await dbFor(env)
    .select()
    .from(purchaseOrder)
    .where(eq(purchaseOrder.id, id))
    .get();
  if (!found) return null;
  const [record] = await loadRecords(env, [found]);
  return record ?? null;
}

export async function findPurchaseOrderIdForReceipt(
  env: Env,
  receiptId: string,
): Promise<string | null> {
  const found = await dbFor(env)
    .select({ purchaseOrderId: receipt.purchaseOrderId })
    .from(receipt)
    .where(eq(receipt.id, receiptId))
    .get();
  return found?.purchaseOrderId ?? null;
}

export async function findReceiptByPhotoKey(
  env: Env,
  photoKey: string,
): Promise<{ id: string; purchaseOrderId: string; createdBy: string } | null> {
  const found = await dbFor(env)
    .select({
      id: receipt.id,
      purchaseOrderId: receipt.purchaseOrderId,
      createdBy: receipt.createdBy,
    })
    .from(receipt)
    .where(eq(receipt.proofPhotoKey, photoKey))
    .get();
  return found ?? null;
}

export async function livePurchaseOrdersForSalesOrders(
  env: Env,
  salesOrderIds: readonly string[],
): Promise<
  { salesOrderId: string; id: string; code: string; createdAt: Date }[]
> {
  if (salesOrderIds.length === 0) return [];
  const rows = await dbFor(env)
    .select({
      salesOrderId: purchaseOrder.salesOrderId,
      id: purchaseOrder.id,
      code: purchaseOrder.code,
      createdAt: purchaseOrder.createdAt,
    })
    .from(purchaseOrder)
    .where(
      and(
        inArray(purchaseOrder.salesOrderId, [...salesOrderIds]),
        isNull(purchaseOrder.cancelledAt),
      ),
    )
    .all();
  return rows.flatMap((row) =>
    row.salesOrderId === null
      ? []
      : [{ ...row, salesOrderId: row.salesOrderId }],
  );
}
