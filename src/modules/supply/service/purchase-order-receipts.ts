import { eq } from "drizzle-orm";

import {
  allocateCode,
  recordChange,
  runChanges,
  tryClaimIdempotencyKey,
  type Actor,
  type Env,
} from "../../platform/public.ts";
import { assertBlowingMonthOpen } from "../../cash/public.ts";
import { SupplyError, type ReturnReason } from "../model/supply.ts";
import { receipt, receiptLine } from "../schema.ts";
import { dbFor } from "./db.ts";
import {
  appendStockMovements,
  assertStockCovers,
  type StockMovement,
} from "./stock.ts";
import type {
  PurchaseLineRecord,
  PurchaseOrderRecord,
  ReceiptLineInput,
  ReceiptLineRecord,
  ReceiptRecord,
} from "./purchase-order-types.ts";

type ReturnInput = {
  returnAgainst: string;
  reason: ReturnReason;
  proofPhotoKey: string | null;
};

function stockKey(line: PurchaseLineRecord): {
  materialId: string | null;
  productId: string | null;
} {
  if (line.kind === "printed_film")
    return { materialId: line.materialId, productId: line.productId };
  if (line.kind === "pouch")
    return { materialId: null, productId: line.productId };
  return { materialId: line.materialId, productId: null };
}

function movementsFor(
  record: PurchaseOrderRecord,
  entry: Pick<ReceiptRecord, "id" | "isReturn" | "lines">,
): StockMovement[] {
  const byId = new Map(record.lines.map((line) => [line.id, line]));
  return entry.lines.map((item) => {
    const line = byId.get(item.purchaseOrderLineId);
    if (!line)
      throw new SupplyError("line_not_found", item.purchaseOrderLineId);
    return {
      move: entry.isReturn ? "supplier_return" : "receipt",
      ...stockKey(line),
      warehouse: record.unit,
      unit: line.unit,
      quantityMicros: entry.isReturn
        ? -item.quantityMicros
        : item.quantityMicros,
      referenceType: "receipt",
      referenceId: entry.id,
      referenceLineId: item.id,
    };
  });
}

function assertReceiptLines(
  record: PurchaseOrderRecord,
  lines: readonly ReceiptLineInput[],
): void {
  if (lines.length === 0)
    throw new SupplyError(
      "invalid_quantity",
      "a receipt carries at least one line",
    );
  const ids = new Set(record.lines.map((line) => line.id));
  const seen = new Set<string>();
  for (const line of lines) {
    if (!ids.has(line.purchaseOrderLineId)) {
      throw new SupplyError(
        "line_not_found",
        `${line.purchaseOrderLineId} is not a line of ${record.code}`,
      );
    }
    if (seen.has(line.purchaseOrderLineId)) {
      throw new SupplyError(
        "invalid_quantity",
        `${line.purchaseOrderLineId} appears twice`,
      );
    }
    seen.add(line.purchaseOrderLineId);
  }
}

function assertReturnFits(
  record: PurchaseOrderRecord,
  against: string,
  lines: readonly ReceiptLineInput[],
): void {
  const source = record.receipts.find((entry) => entry.id === against);
  if (!source || source.isReturn || source.state !== "receipt_done") {
    throw new SupplyError(
      "invalid_return_qty",
      "a return points at a posted receipt of this purchase order",
    );
  }
  const priorReturns = record.receipts.filter(
    (entry) =>
      entry.isReturn &&
      entry.state === "receipt_done" &&
      entry.returnAgainst === against,
  );
  for (const line of lines) {
    const received = source.lines
      .filter((item) => item.purchaseOrderLineId === line.purchaseOrderLineId)
      .reduce((sum, item) => sum + item.quantityMicros, 0);
    const returned = priorReturns
      .flatMap((entry) => entry.lines)
      .filter((item) => item.purchaseOrderLineId === line.purchaseOrderLineId)
      .reduce((sum, item) => sum + item.quantityMicros, 0);
    if (line.quantityMicros > received - returned) {
      throw new SupplyError(
        "invalid_return_qty",
        "the return exceeds what that receipt still holds",
      );
    }
  }
}

async function insertReceipt(
  env: Env,
  createdBy: string,
  record: PurchaseOrderRecord,
  input: {
    lines: readonly ReceiptLineInput[];
    note: string | null;
    ret: ReturnInput | null;
  },
  now: Date,
): Promise<ReceiptRecord> {
  await assertBlowingMonthOpen(env, record.unit, now);
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "PN" },
    requestId: `receipt:${id}`,
    at: now,
  });
  const db = dbFor(env);
  await db.insert(receipt).values({
    id,
    code: allocated.code,
    purchaseOrderId: record.id,
    state: "receipt_draft",
    isReturn: input.ret !== null,
    returnAgainst: input.ret?.returnAgainst ?? null,
    returnReason: input.ret?.reason ?? null,
    proofPhotoKey: input.ret?.proofPhotoKey ?? null,
    note: input.note,
    createdBy,
    postedBy: null,
    postedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  const lines: ReceiptLineRecord[] = [];
  for (const line of input.lines) {
    const lineId = crypto.randomUUID();
    await db.insert(receiptLine).values({
      id: lineId,
      receiptId: id,
      purchaseOrderLineId: line.purchaseOrderLineId,
      quantityMicros: line.quantityMicros,
      createdAt: now,
    });
    lines.push({
      id: lineId,
      purchaseOrderLineId: line.purchaseOrderLineId,
      quantityMicros: line.quantityMicros,
    });
  }
  return {
    id,
    code: allocated.code,
    purchaseOrderId: record.id,
    state: "receipt_draft",
    isReturn: input.ret !== null,
    returnAgainst: input.ret?.returnAgainst ?? null,
    returnReason: input.ret?.reason ?? null,
    proofPhotoKey: input.ret?.proofPhotoKey ?? null,
    note: input.note,
    createdBy,
    postedBy: null,
    postedAt: null,
    createdAt: now,
    lines,
  };
}

async function postReceipt(
  env: Env,
  actor: Actor,
  postedBy: string,
  record: PurchaseOrderRecord,
  entry: ReceiptRecord,
  now: Date,
  idempotencyKey: string | null = null,
): Promise<void> {
  await assertBlowingMonthOpen(env, record.unit, entry.createdAt);
  if (idempotencyKey !== null) {
    const claimed = await tryClaimIdempotencyKey(env, {
      route: "receipt-post",
      resourceId: entry.id,
      key: idempotencyKey,
      at: now,
    });
    if (!claimed) {
      const stored = await env.DB.prepare(
        "select state from receipt where id = ?",
      )
        .bind(entry.id)
        .first<{ state: string }>();
      if (stored !== null && stored.state !== "receipt_draft") return;
      throw new SupplyError(
        "invalid_receipt_state",
        `${entry.code} posts only once for an idempotency key`,
      );
    }
  }
  const at = Math.floor(now.getTime() / 1000);
  const claim = await env.DB.prepare(
    "update receipt set state = 'receipt_done', posted_by = ?, posted_at = ?, updated_at = ? " +
      "where id = ? and state = 'receipt_draft'",
  )
    .bind(postedBy, at, at, entry.id)
    .run();
  if (runChanges(claim) !== 1) {
    throw new SupplyError(
      "invalid_receipt_state",
      `${entry.code} is already posted`,
    );
  }
  await appendStockMovements(env, postedBy, movementsFor(record, entry), now);
  await recordChange(env, actor, {
    entity: "receipt",
    entityId: entry.id,
    field: "state",
    before: "receipt_draft",
    after: "receipt_done",
  });
}

function assertReceivable(record: PurchaseOrderRecord): void {
  if (record.state !== "ordered" && record.state !== "partial_receipt") {
    throw new SupplyError(
      "invalid_purchase_order_state",
      `${record.code} takes no further receipt`,
    );
  }
}

export async function receiveGoods(
  env: Env,
  actor: Actor,
  employeeId: string,
  record: PurchaseOrderRecord,
  input: {
    lines: ReceiptLineInput[];
    note: string | null;
    post: boolean;
    idempotencyKey?: string | null;
  },
  now: Date = new Date(),
): Promise<ReceiptRecord> {
  assertReceivable(record);
  assertReceiptLines(record, input.lines);
  const entry = await insertReceipt(
    env,
    employeeId,
    record,
    { lines: input.lines, note: input.note, ret: null },
    now,
  );
  await recordChange(env, actor, {
    entity: "receipt",
    entityId: entry.id,
    field: "state",
    before: null,
    after: "receipt_draft",
  });
  if (input.post)
    await postReceipt(
      env,
      actor,
      employeeId,
      record,
      entry,
      now,
      input.idempotencyKey ?? null,
    );
  return entry;
}

export async function returnGoods(
  env: Env,
  actor: Actor,
  employeeId: string,
  record: PurchaseOrderRecord,
  input: {
    lines: ReceiptLineInput[];
    note: string | null;
    post: boolean;
    idempotencyKey?: string | null;
    ret: ReturnInput;
  },
  now: Date = new Date(),
): Promise<ReceiptRecord> {
  if (record.state === "cancel") {
    throw new SupplyError(
      "invalid_purchase_order_state",
      `${record.code} is cancelled`,
    );
  }
  assertReceiptLines(record, input.lines);
  assertReturnFits(record, input.ret.returnAgainst, input.lines);
  await assertStockCovers(
    env,
    movementsFor(record, {
      id: "pending",
      isReturn: true,
      lines: input.lines.map((line) => ({ id: "pending", ...line })),
    }),
  );
  const entry = await insertReceipt(
    env,
    employeeId,
    record,
    { lines: input.lines, note: input.note, ret: input.ret },
    now,
  );
  await recordChange(env, actor, {
    entity: "receipt",
    entityId: entry.id,
    field: "state",
    before: null,
    after: "receipt_draft",
  });
  if (input.post)
    await postReceipt(
      env,
      actor,
      employeeId,
      record,
      entry,
      now,
      input.idempotencyKey ?? null,
    );
  return entry;
}

export async function attachReturnPhoto(
  env: Env,
  actor: Actor,
  record: PurchaseOrderRecord,
  receiptId: string,
  proofPhotoKey: string,
): Promise<void> {
  const entry = record.receipts.find((item) => item.id === receiptId);
  if (!entry || !entry.isReturn)
    throw new SupplyError("receipt_not_found", receiptId);
  if (entry.state !== "receipt_draft") {
    throw new SupplyError(
      "invalid_receipt_state",
      `${entry.code} is not a draft`,
    );
  }
  const now = new Date();
  await dbFor(env)
    .update(receipt)
    .set({ proofPhotoKey, updatedAt: now })
    .where(eq(receipt.id, receiptId));
  await recordChange(env, actor, {
    entity: "receipt",
    entityId: receiptId,
    field: "proof_photo_key",
    before: entry.proofPhotoKey,
    after: proofPhotoKey,
  });
}

export async function postDraftReceipt(
  env: Env,
  actor: Actor,
  employeeId: string,
  record: PurchaseOrderRecord,
  receiptId: string,
  now: Date = new Date(),
  idempotencyKey: string | null = null,
): Promise<void> {
  const entry = record.receipts.find((item) => item.id === receiptId);
  if (!entry) throw new SupplyError("receipt_not_found", receiptId);
  if (entry.state !== "receipt_draft") {
    if (idempotencyKey !== null) {
      const stored = await env.DB.prepare(
        "select state from receipt where id = ?",
      )
        .bind(receiptId)
        .first<{ state: string }>();
      if (stored !== null && stored.state === "receipt_done") return;
    }
    throw new SupplyError(
      "invalid_receipt_state",
      `${entry.code} is not a draft`,
    );
  }
  if (entry.isReturn) {
    if (record.state === "cancel")
      throw new SupplyError("invalid_purchase_order_state", record.code);
    if (entry.proofPhotoKey === null) {
      throw new SupplyError(
        "missing_proof_photo",
        `${entry.code} needs its proof photo before posting`,
      );
    }
    assertReturnFits(record, entry.returnAgainst ?? "", entry.lines);
  } else {
    assertReceivable(record);
  }
  await postReceipt(env, actor, employeeId, record, entry, now, idempotencyKey);
}

export async function cancelDraftReceipt(
  env: Env,
  actor: Actor,
  record: PurchaseOrderRecord,
  receiptId: string,
  now: Date = new Date(),
): Promise<void> {
  const entry = record.receipts.find((item) => item.id === receiptId);
  if (!entry) throw new SupplyError("receipt_not_found", receiptId);
  if (entry.state !== "receipt_draft") {
    throw new SupplyError(
      "invalid_receipt_state",
      `${entry.code} is posted or cancelled`,
    );
  }
  await assertBlowingMonthOpen(env, record.unit, entry.createdAt);
  await dbFor(env)
    .update(receipt)
    .set({ state: "cancel", updatedAt: now })
    .where(eq(receipt.id, entry.id));
  await recordChange(env, actor, {
    entity: "receipt",
    entityId: entry.id,
    field: "state",
    before: "receipt_draft",
    after: "cancel",
  });
}
