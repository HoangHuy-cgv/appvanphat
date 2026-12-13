import { eq } from "drizzle-orm";

import {
  allocateCode,
  recordChange,
  recordFields,
  type Actor,
  type Env,
} from "../../platform/public.ts";
import { assertBlowingMonthOpen } from "../../cash/public.ts";
import { SupplyError } from "../model/supply.ts";
import { purchaseOrder, purchaseOrderLine, receipt } from "../schema.ts";
import { dbFor } from "./db.ts";
import { readPurchaseOrderRecord } from "./purchase-order-records.ts";
import type {
  PurchaseLineInput,
  PurchaseOrderInput,
  PurchaseOrderRecord,
} from "./purchase-order-types.ts";

async function insertLines(
  env: Env,
  purchaseOrderId: string,
  lines: readonly PurchaseLineInput[],
  now: Date,
) {
  const db = dbFor(env);
  let position = 0;
  for (const line of lines) {
    position += 1;
    await db.insert(purchaseOrderLine).values({
      id: line.id ?? crypto.randomUUID(),
      purchaseOrderId,
      position,
      kind: line.kind,
      materialId: line.materialId,
      productId: line.productId,
      salesOrderLineId: line.salesOrderLineId,
      name: line.name,
      fullName: line.fullName,
      unit: line.unit,
      quantityMicros: line.quantityMicros,
      unitPrice: line.unitPrice,
      createdAt: now,
      updatedAt: now,
    });
  }
}

export async function createPurchaseOrderRecord(
  env: Env,
  actor: Actor,
  createdBy: string,
  input: PurchaseOrderInput,
  now: Date = new Date(),
): Promise<PurchaseOrderRecord> {
  await assertBlowingMonthOpen(env, input.unit, now);
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "PO" },
    requestId: `purchase-order:${id}`,
    at: now,
  });
  await dbFor(env).insert(purchaseOrder).values({
    id,
    code: allocated.code,
    origin: input.origin,
    salesOrderId: input.salesOrderId,
    supplierId: input.supplierId,
    unit: input.unit,
    vatRate: 8,
    invoiced: false,
    invoiceNumber: null,
    note: input.note,
    closedAt: null,
    cancelledAt: null,
    createdBy,
    createdAt: now,
    updatedAt: now,
  });
  await insertLines(env, id, input.lines, now);
  await recordChange(env, actor, {
    entity: "purchase_order",
    entityId: id,
    field: "state",
    before: null,
    after: "ordered",
  });
  const stored = await readPurchaseOrderRecord(env, id);
  if (!stored) throw new SupplyError("purchase_order_not_found", id);
  return stored;
}

function assertOpenForEdit(record: PurchaseOrderRecord): void {
  if (record.state === "cancel" || record.closedAt !== null) {
    throw new SupplyError(
      "invalid_purchase_order_state",
      `${record.code} is ${record.state}`,
    );
  }
  if (record.hasPostedReceipts) {
    throw new SupplyError(
      "purchase_order_locked",
      `${record.code} froze when its first receipt posted`,
    );
  }
}

function quantityText(micros: number): string {
  return String(micros / 1_000_000);
}

export async function editPurchaseOrderRecord(
  env: Env,
  actor: Actor,
  record: PurchaseOrderRecord,
  edit: { note: string | null; lines: PurchaseLineInput[] },
  reason: string,
  now: Date = new Date(),
): Promise<PurchaseOrderRecord> {
  assertOpenForEdit(record);
  await assertBlowingMonthOpen(env, record.unit, record.createdAt);
  const db = dbFor(env);
  const kept = new Map(record.lines.map((line) => [line.id, line]));
  for (const line of edit.lines) {
    if (line.id !== null && !kept.has(line.id)) {
      throw new SupplyError(
        "line_not_found",
        `${line.id} is not a line of ${record.code}`,
      );
    }
  }
  const nextIds = new Set(
    edit.lines.flatMap((line) => (line.id === null ? [] : [line.id])),
  );
  const drafted = new Set(
    record.receipts.flatMap((entry) =>
      entry.state === "receipt_draft"
        ? entry.lines.map((line) => line.purchaseOrderLineId)
        : [],
    ),
  );
  const blocked = record.lines.find(
    (line) => !nextIds.has(line.id) && drafted.has(line.id),
  );
  if (blocked) {
    throw new SupplyError(
      "purchase_order_locked",
      `${blocked.name} is on a draft receipt; cancel the draft first`,
    );
  }
  for (const line of record.lines) {
    if (nextIds.has(line.id)) continue;
    await db.delete(purchaseOrderLine).where(eq(purchaseOrderLine.id, line.id));
    await recordChange(env, actor, {
      entity: "purchase_order_line",
      entityId: line.id,
      field: "removed",
      before: `${line.name} ${quantityText(line.orderedMicros)}`,
      after: null,
      reason,
    });
  }
  let position = 0;
  for (const line of edit.lines) {
    position += 1;
    const before = line.id === null ? undefined : kept.get(line.id);
    if (before === undefined) {
      const id = crypto.randomUUID();
      await db.insert(purchaseOrderLine).values({
        id,
        purchaseOrderId: record.id,
        position,
        kind: line.kind,
        materialId: line.materialId,
        productId: line.productId,
        salesOrderLineId: line.salesOrderLineId,
        name: line.name,
        fullName: line.fullName,
        unit: line.unit,
        quantityMicros: line.quantityMicros,
        unitPrice: line.unitPrice,
        createdAt: now,
        updatedAt: now,
      });
      await recordChange(env, actor, {
        entity: "purchase_order_line",
        entityId: id,
        field: "added",
        before: null,
        after: `${line.name} ${quantityText(line.quantityMicros)}`,
        reason,
      });
      continue;
    }
    await db
      .update(purchaseOrderLine)
      .set({
        position,
        name: line.name,
        fullName: line.fullName,
        quantityMicros: line.quantityMicros,
        unitPrice: line.unitPrice,
        updatedAt: now,
      })
      .where(eq(purchaseOrderLine.id, before.id));
    await recordFields(
      env,
      actor,
      "purchase_order_line",
      before.id,
      [
        { field: "name", before: before.name, after: line.name },
        { field: "full_name", before: before.fullName, after: line.fullName },
        {
          field: "quantity",
          before: quantityText(before.orderedMicros),
          after: quantityText(line.quantityMicros),
        },
        {
          field: "unit_price",
          before: String(before.unitPrice),
          after: String(line.unitPrice),
        },
      ],
      reason,
    );
  }
  await db
    .update(purchaseOrder)
    .set({ note: edit.note, updatedAt: now })
    .where(eq(purchaseOrder.id, record.id));
  await recordFields(
    env,
    actor,
    "purchase_order",
    record.id,
    [
      { field: "note", before: record.note, after: edit.note },
      { field: "edit", before: null, after: "lines" },
    ],
    reason,
  );
  const stored = await readPurchaseOrderRecord(env, record.id);
  if (!stored) throw new SupplyError("purchase_order_not_found", record.id);
  return stored;
}

export async function closePurchaseOrderRecord(
  env: Env,
  actor: Actor,
  record: PurchaseOrderRecord,
  now: Date = new Date(),
): Promise<void> {
  if (record.state !== "partial_receipt") {
    throw new SupplyError(
      "invalid_purchase_order_state",
      `${record.code} closes short only from partial_receipt`,
    );
  }
  await assertBlowingMonthOpen(env, record.unit, record.createdAt);
  await dbFor(env)
    .update(purchaseOrder)
    .set({ closedAt: now, updatedAt: now })
    .where(eq(purchaseOrder.id, record.id));
  await recordChange(env, actor, {
    entity: "purchase_order",
    entityId: record.id,
    field: "state",
    before: record.state,
    after: "received",
    reason: "closed_short",
  });
}

export async function cancelPurchaseOrderRecord(
  env: Env,
  actor: Actor,
  record: PurchaseOrderRecord,
  paidAmount: number,
  reason: string | null,
  now: Date = new Date(),
): Promise<void> {
  if (record.state === "cancel") {
    throw new SupplyError(
      "invalid_purchase_order_state",
      `${record.code} is already cancelled`,
    );
  }
  if (record.lines.some((line) => line.netReceivedMicros > 0)) {
    throw new SupplyError(
      "po_has_posted_receipts",
      `${record.code} holds received goods`,
    );
  }
  if (paidAmount > 0) {
    throw new SupplyError(
      "po_has_payments",
      `${record.code} carries posted supplier payments`,
    );
  }
  await assertBlowingMonthOpen(env, record.unit, record.createdAt);
  for (const entry of record.receipts.filter(
    (item) => item.state === "receipt_draft",
  )) {
    await assertBlowingMonthOpen(env, record.unit, entry.createdAt);
  }
  const db = dbFor(env);
  await db
    .update(purchaseOrder)
    .set({ cancelledAt: now, updatedAt: now })
    .where(eq(purchaseOrder.id, record.id));
  for (const entry of record.receipts.filter(
    (item) => item.state === "receipt_draft",
  )) {
    await db
      .update(receipt)
      .set({ state: "cancel", updatedAt: now })
      .where(eq(receipt.id, entry.id));
  }
  await recordChange(env, actor, {
    entity: "purchase_order",
    entityId: record.id,
    field: "state",
    before: record.state,
    after: "cancel",
    ...(reason === null ? {} : { reason }),
  });
}

export async function setPurchaseOrderInvoiced(
  env: Env,
  actor: Actor,
  record: PurchaseOrderRecord,
  invoiced: boolean,
  invoiceNumber: string | null | undefined = undefined,
  now: Date = new Date(),
): Promise<void> {
  await assertBlowingMonthOpen(env, record.unit, record.createdAt);
  // Strict invoice rule (Phase 2C, Sếp 2026-12-13): invoiced=true strictly
  // requires a non-empty invoice_number; clearing the number reverts to
  // uninvoiced. A null/empty/whitespace-only number with invoiced=true is
  // rejected instead of stored.
  const trimmed =
    invoiceNumber === undefined
      ? record.invoiceNumber
      : invoiceNumber?.trim() === "" || invoiceNumber === null
        ? null
        : invoiceNumber.trim();
  const nextNumber = invoiced ? trimmed : null;
  if (invoiced && nextNumber === null) {
    throw new SupplyError(
      "invalid_purchase_order_state",
      "invoiced needs a non-empty invoice number",
    );
  }
  await dbFor(env)
    .update(purchaseOrder)
    .set({ invoiced, invoiceNumber: nextNumber, updatedAt: now })
    .where(eq(purchaseOrder.id, record.id));
  await recordChange(env, actor, {
    entity: "purchase_order",
    entityId: record.id,
    field: "invoiced",
    before: String(record.invoiced),
    after: String(invoiced),
  });
  if (nextNumber !== record.invoiceNumber) {
    await recordChange(env, actor, {
      entity: "purchase_order",
      entityId: record.id,
      field: "invoice_number",
      before: record.invoiceNumber ?? "",
      after: nextNumber ?? "",
    });
  }
}
