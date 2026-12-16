import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { bomUnits } from "../../catalog/public.ts";
import {
  allocateCode,
  runBatchChanges,
  runChanges,
  tryClaimIdempotencyKey,
  type Env,
} from "../../platform/public.ts";
import {
  assertStockCovers,
  guardedStockLedgerStatement,
  isLedgerGuardAbort,
  printOutstandingMicros,
  type StockMovement,
} from "../../supply/public.ts";
import {
  deliveryLineFacts,
  deliveryLineRefusal,
  deliveryPaymentRefusal,
  deliverySource,
  deliveryStateRefusal,
  deliveryWaitingForAccessories,
  deliveryWorkOrderRefusal,
  isDeliveryPhotoKey,
  parseDeliveryState,
  silkDeliveryRefusal,
  type DeliverySource,
  type DeliveryState,
} from "../model/delivery.ts";
import {
  parseQuantityMicros,
  SalesError,
  type ProductGroup,
} from "../model/order.ts";
import { delivery, deliveryLine } from "../schema.ts";
import type { DeliveryBlocker } from "./delivery-board.ts";
import { readDeliveredMicros } from "./delivered.ts";
import { readLineProduction } from "./line-ledger.ts";
import { loadBundle, loadOrderView } from "./orders.ts";

export {
  readDeliveryBoard,
  type DeliveryBlocker,
  type DeliveryBoard,
  type DeliveryCandidate,
  type DeliveryCandidateLine,
  type DeliveryNoteLine,
  type DeliveryNoteView,
  type DeliveryUnit,
} from "./delivery-board.ts";

export type DeliveryLineRecord = {
  id: string;
  salesOrderLineId: string;
  productId: string;
  quantityMicros: number;
  unitPrice: number;
};

export type DeliveryRecord = {
  id: string;
  code: string;
  salesOrderId: string;
  state: DeliveryState;
  photoKey: string | null;
  photoUploadedBy: string | null;
  postedBy: string | null;
  postedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  lines: DeliveryLineRecord[];
};

export type DeliveryDraftInput = {
  salesOrderId: string;
  lines: readonly { lineId: string; quantity: string | number }[];
  photoKey: string | null;
};

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { delivery, deliveryLine } });
}

async function readSilkReturnedGood(
  env: Env,
  salesOrderId: string,
): Promise<Map<string, number>> {
  const returned = new Map<string, number>();
  const result = await env.DB.prepare(
    "select pl.sales_order_line_id as lineId, coalesce(sum(pl.returned_micros), 0) as returned " +
      "from print_job_line pl join print_job pj on pj.id = pl.print_job_id " +
      "where pj.state <> 'cancel' and pl.sales_order_id = ? group by pl.sales_order_line_id",
  )
    .bind(salesOrderId)
    .all<{ lineId: string; returned: number }>();
  for (const row of result.results ?? [])
    returned.set(row.lineId, Number(row.returned));
  return returned;
}

async function readSilkOutstandingMicros(
  env: Env,
  salesOrderId: string,
): Promise<number> {
  const result = await env.DB.prepare(
    "select pl.sent_micros as sentMicros, pl.returned_micros as returnedMicros, " +
      "pl.damaged_micros as damagedMicros from print_job_line pl " +
      "join print_job pj on pj.id = pl.print_job_id " +
      "where pj.state <> 'cancel' and pl.sales_order_id = ?",
  )
    .bind(salesOrderId)
    .all<{
      sentMicros: number;
      returnedMicros: number;
      damagedMicros: number;
    }>();
  let outstanding = 0;
  for (const row of result.results ?? []) {
    outstanding += printOutstandingMicros({
      sentMicros: Number(row.sentMicros),
      returnedMicros: Number(row.returnedMicros),
      damagedMicros: Number(row.damagedMicros),
    });
  }
  return outstanding;
}

async function accessoriesDone(
  env: Env,
  lineIds: readonly string[],
): Promise<boolean> {
  const unique = [...new Set(lineIds.filter((id) => id !== ""))];
  if (unique.length === 0) return true;
  const marks = unique.map(() => "?").join(",");
  const result = await env.DB.prepare(
    "select wos.done_at as doneAt " +
      "from work_order wo join work_order_stage wos on wos.work_order_id = wo.id " +
      `where wo.sales_order_line_id in (${marks}) and wo.state <> 'cancel' and wos.stage = 'accessories'`,
  )
    .bind(...unique)
    .all<{ doneAt: number | null }>();
  return (result.results ?? []).every((row) => row.doneAt !== null);
}

function chunkOf(values: readonly string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let start = 0; start < values.length; start += size) {
    chunks.push(values.slice(start, start + size));
  }
  return chunks;
}

async function readAccessoryDoneBatch(
  env: Env,
  lineIds: readonly string[],
): Promise<Map<string, boolean>> {
  const unique = [...new Set(lineIds.filter((id) => id !== ""))];
  const doneByLine = new Map<string, boolean>();
  for (const id of unique) doneByLine.set(id, true);
  for (const chunk of chunkOf(unique, 50)) {
    if (chunk.length === 0) continue;
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      "select wo.sales_order_line_id as lineId, wos.done_at as doneAt " +
        "from work_order wo join work_order_stage wos on wos.work_order_id = wo.id " +
        `where wo.sales_order_line_id in (${marks}) and wo.state <> 'cancel' and wos.stage = 'accessories'`,
    )
      .bind(...chunk)
      .all<{ lineId: string; doneAt: number | null }>();
    for (const row of result.results ?? []) {
      if (row.doneAt === null) doneByLine.set(row.lineId, false);
    }
  }
  return doneByLine;
}

export async function readDeliveryBlocker(
  env: Env,
  orderId: string,
  lineIds: readonly string[],
): Promise<DeliveryBlocker | null> {
  const order = await loadOrderView(env, orderId);
  if (order === null) return null;
  const paymentRefusal = deliveryPaymentRefusal({
    paymentMode: order.paymentMode,
    paidMicros: order.orderPaid,
    amountToCollectMicros: order.amountToCollect,
  });
  if (paymentRefusal !== null) return paymentRefusal;
  const allLineIds = order.lines.map((line) => line.id);
  const production = await readLineProduction(env, allLineIds);
  const anyOpen = allLineIds.some(
    (id) => (production.get(id)?.openWorkOrders ?? 0) > 0,
  );
  if (
    deliveryWorkOrderRefusal({
      paymentMode: order.paymentMode,
      openWorkOrders: anyOpen ? 1 : 0,
    }) !== null
  ) {
    return "work_order_open";
  }
  if (order.paymentMode === "credit") {
    const doneByLine = await readAccessoryDoneBatch(env, lineIds);
    const anyPending = lineIds.some((id) => doneByLine.get(id) === false);
    if (anyPending) return "accessories_pending";
  } else if (
    deliveryWaitingForAccessories({
      paymentMode: order.paymentMode,
      accessoryDone: await accessoriesDone(env, allLineIds),
    })
  ) {
    return "accessories_pending";
  }
  return silkDeliveryRefusal(await readSilkOutstandingMicros(env, orderId));
}

export async function findDeliveryByPhotoKey(
  env: Env,
  photoKey: string,
): Promise<{
  id: string;
  salesOrderId: string;
  photoUploadedBy: string | null;
  createdBy: string;
} | null> {
  const found = await dbFor(env)
    .select({
      id: delivery.id,
      salesOrderId: delivery.salesOrderId,
      photoUploadedBy: delivery.photoUploadedBy,
      createdBy: delivery.createdBy,
    })
    .from(delivery)
    .where(eq(delivery.photoKey, photoKey))
    .get();
  return found ?? null;
}

export async function readDeliveryRecord(
  env: Env,
  deliveryId: string,
): Promise<DeliveryRecord> {
  const db = dbFor(env);
  const row = await db
    .select()
    .from(delivery)
    .where(eq(delivery.id, deliveryId))
    .get();
  if (row === undefined) {
    throw new SalesError(
      "voucher_not_found",
      `${deliveryId} names no delivery`,
    );
  }
  const lineRows = await db
    .select()
    .from(deliveryLine)
    .where(eq(deliveryLine.deliveryId, deliveryId))
    .orderBy(asc(deliveryLine.createdAt), asc(deliveryLine.id))
    .all();
  return {
    id: row.id,
    code: row.code,
    salesOrderId: row.salesOrderId,
    state: parseDeliveryState(row.state),
    photoKey: row.photoKey,
    photoUploadedBy: row.photoUploadedBy,
    postedBy: row.postedBy,
    postedAt: row.postedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    lines: lineRows.map((line) => ({
      id: line.id,
      salesOrderLineId: line.salesOrderLineId,
      productId: line.productId,
      quantityMicros: line.quantityMicros,
      unitPrice: line.unitPrice,
    })),
  };
}

async function validateDraftLines(
  env: Env,
  salesOrderId: string,
  inputLines: DeliveryDraftInput["lines"],
) {
  const bundle = await loadBundle(env, salesOrderId);
  if (bundle === null) {
    throw new SalesError("order_not_found", `${salesOrderId} names no order`);
  }
  if (bundle.order.state !== "sale") {
    throw new SalesError(
      "invalid_order_state",
      "a delivery drafts only against a sale order",
    );
  }
  if (inputLines.length === 0) {
    throw new SalesError(
      "invalid_quantity",
      "a delivery carries at least one line",
    );
  }
  const byId = new Map(bundle.lines.map((line) => [line.id, line]));
  const seen = new Set<string>();
  const parsed = inputLines.map((entry) => {
    if (seen.has(entry.lineId)) {
      throw new SalesError(
        "invalid_quantity",
        `a delivery names ${entry.lineId} once`,
      );
    }
    seen.add(entry.lineId);
    const line = byId.get(entry.lineId);
    if (line === undefined) {
      throw new SalesError(
        "line_not_found",
        `${entry.lineId} is not a line of the order`,
      );
    }
    if (line.unitPrice === null) {
      throw new SalesError(
        "line_missing_price",
        `${line.id} carries no unit price`,
      );
    }
    return {
      line,
      unitPrice: line.unitPrice,
      quantityMicros: parseQuantityMicros(entry.quantity, line.productGroup),
    };
  });

  const lineIds = parsed.map((entry) => entry.line.id);
  const allLineIds = bundle.lines.map((line) => line.id);
  const delivered = await readDeliveredMicros(env, lineIds);
  const production = await readLineProduction(env, lineIds);
  const productionAll =
    bundle.order.paymentMode === "credit"
      ? production
      : await readLineProduction(env, allLineIds);
  const silkReturned = await readSilkReturnedGood(env, bundle.order.id);
  if (bundle.order.paymentMode === "credit") {
    for (const entry of parsed) {
      const openWorkOrders = production.get(entry.line.id)?.openWorkOrders ?? 0;
      if (
        deliveryWorkOrderRefusal({
          paymentMode: bundle.order.paymentMode,
          openWorkOrders,
        }) !== null
      ) {
        throw new SalesError(
          "invalid_voucher_state",
          `a work order on ${entry.line.id} is not done`,
        );
      }
    }
    const doneByLine = await readAccessoryDoneBatch(env, lineIds);
    for (const entry of parsed) {
      if (doneByLine.get(entry.line.id) === false) {
        throw new SalesError(
          "invalid_voucher_state",
          `an accessory step on ${entry.line.id} is not done`,
        );
      }
    }
  } else {
    const openEntry = allLineIds.find(
      (id) => (productionAll.get(id)?.openWorkOrders ?? 0) > 0,
    );
    if (openEntry !== undefined) {
      throw new SalesError(
        "invalid_voucher_state",
        `a work order on ${openEntry} is not done`,
      );
    }
    if (
      deliveryWaitingForAccessories({
        paymentMode: bundle.order.paymentMode,
        accessoryDone: await accessoriesDone(env, allLineIds),
      })
    ) {
      throw new SalesError(
        "invalid_voucher_state",
        "an accessory step on the line is not done",
      );
    }
  }
  for (const entry of parsed) {
    const facts = deliveryLineFacts({
      productGroup: entry.line.productGroup,
      printType: entry.line.printType,
      route: entry.line.route,
      orderedMicros: entry.line.quantityMicros,
      quantityMicros: entry.quantityMicros,
      deliveredMicros: delivered.get(entry.line.id) ?? 0,
      producedMicros: production.get(entry.line.id)?.producedMicros ?? 0,
      silkReturnedGoodMicros: silkReturned.get(entry.line.id) ?? 0,
    });
    const refusal = deliveryLineRefusal(facts, entry.quantityMicros);
    if (refusal !== null) {
      throw new SalesError(
        refusal,
        `${entry.quantityMicros} is not deliverable on ${entry.line.id}`,
      );
    }
  }
  return { bundle, parsed };
}

async function verifyUploadedPhoto(env: Env, photoKey: string): Promise<void> {
  if (
    !isDeliveryPhotoKey(photoKey) ||
    (await env.MEDIA.head(photoKey)) === null
  ) {
    throw new SalesError(
      "missing_proof_photo",
      `${photoKey} is no uploaded delivery photo`,
    );
  }
}

async function assertDeliveryAllowed(
  env: Env,
  salesOrderId: string,
  lineIds: readonly string[],
): Promise<void> {
  const blocker = await readDeliveryBlocker(env, salesOrderId, lineIds);
  if (blocker === "accessories_pending") {
    throw new SalesError(
      "invalid_voucher_state",
      "an accessory step on the line is not done",
    );
  }
  if (blocker === "work_order_open") {
    throw new SalesError(
      "invalid_voucher_state",
      "a work order on the line is not done",
    );
  }
  if (blocker === "delivery_unpaid") {
    throw new SalesError(blocker, "the order is not paid up before delivery");
  }
  if (blocker === "silk_job_pending") {
    throw new SalesError(blocker, "a silk print job line is still unreturned");
  }
}

function buildDeliveryMovements(
  deliveryId: string,
  lines: readonly {
    id: string;
    productId: string;
    productGroup: ProductGroup;
    quantityMicros: number;
  }[],
): StockMovement[] {
  const groups = new Map<
    string,
    {
      productId: string;
      productGroup: ProductGroup;
      quantityMicros: number;
      lineIds: string[];
    }
  >();
  for (const line of lines) {
    const group = groups.get(line.productId) ?? {
      productId: line.productId,
      productGroup: line.productGroup,
      quantityMicros: 0,
      lineIds: [],
    };
    group.quantityMicros += line.quantityMicros;
    group.lineIds.push(line.id);
    groups.set(line.productId, group);
  }
  return [...groups.values()].map((group) => ({
    move: "delivery",
    materialId: null,
    productId: group.productId,
    warehouse: "van_phat",
    unit: bomUnits(group.productGroup).per,
    quantityMicros: -group.quantityMicros,
    referenceType: "delivery",
    referenceId: deliveryId,
    referenceLineId:
      group.lineIds.length === 1 ? (group.lineIds[0] ?? null) : null,
  }));
}

/**
 * Re-evaluates one line's deliverability inside the posting batch, so two
 * notes racing the same produced output resolve to a single winner.
 * `selfDeliveryId` excludes the note being posted from the delivered sums.
 */
export function deliverableGuardSql(input: {
  source: DeliverySource;
  silk: boolean;
  orderId: string;
  lineId: string;
  orderedMicros: number;
  quantityMicros: number;
  selfDeliveryId: string;
  requireClosed: boolean;
}): { sql: string; params: readonly unknown[] } {
  const closedSql =
    "(coalesce((select open_work_orders from sales_line_ledger where sales_order_line_id = ?), 0) = 0)";
  const closedParams = [input.lineId] as const;
  const deliveredSum =
    "coalesce((select sum(dl.quantity_micros) from delivery_line dl join delivery d " +
    "on d.id = dl.delivery_id where d.state = 'delivery_done' and d.is_return = 0 " +
    "and dl.sales_order_line_id = ? and dl.delivery_id <> ?), 0)";
  if (input.silk) {
    return {
      sql:
        "(coalesce((select sum(pl.returned_micros) from print_job_line pl join print_job pj " +
        "on pj.id = pl.print_job_id where pj.state <> 'cancel' and pl.sales_order_id = ? " +
        "and pl.sales_order_line_id = ?), 0) - " +
        deliveredSum +
        " >= ? and not exists (select 1 from print_job_line pl join print_job pj " +
        "on pj.id = pl.print_job_id where pj.state <> 'cancel' and pl.sales_order_id = ? " +
        "and (pl.sent_micros - pl.returned_micros - pl.damaged_micros) > 0))" +
        (input.requireClosed ? ` and ${closedSql}` : ""),
      params: [
        input.orderId,
        input.lineId,
        input.lineId,
        input.selfDeliveryId,
        input.quantityMicros,
        input.orderId,
        ...(input.requireClosed ? closedParams : []),
      ],
    };
  }
  if (input.source === "production") {
    return {
      sql:
        "(coalesce((select produced_micros from sales_line_ledger where sales_order_line_id = ?), 0) - " +
        deliveredSum +
        " >= ?)" +
        (input.requireClosed ? ` and ${closedSql}` : ""),
      params: [
        input.lineId,
        input.lineId,
        input.selfDeliveryId,
        input.quantityMicros,
        ...(input.requireClosed ? closedParams : []),
      ],
    };
  }
  return {
    sql:
      "(? = ? and coalesce((select sum(dl.quantity_micros) from delivery_line dl join delivery d " +
      "on d.id = dl.delivery_id where d.state = 'delivery_done' and d.is_return = 0 " +
      "and dl.sales_order_line_id = ? and dl.delivery_id <> ?), 0) = 0)",
    params: [
      input.quantityMicros,
      input.orderedMicros,
      input.lineId,
      input.selfDeliveryId,
    ],
  };
}

export async function createDeliveryDraft(
  env: Env,
  employeeId: string,
  input: DeliveryDraftInput,
  now: Date = new Date(),
): Promise<DeliveryRecord> {
  const { bundle, parsed } = await validateDraftLines(
    env,
    input.salesOrderId,
    input.lines,
  );

  let photoUploadedBy: string | null = null;
  if (input.photoKey !== null) {
    await verifyUploadedPhoto(env, input.photoKey);
    photoUploadedBy = employeeId;
  }

  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "PX" },
    requestId: `delivery:${id}`,
    at: now,
  });
  const db = dbFor(env);
  await db.insert(delivery).values({
    id,
    code: allocated.code,
    salesOrderId: bundle.order.id,
    state: "delivery_draft",
    isReturn: false,
    photoKey: input.photoKey,
    photoUploadedBy,
    postedBy: null,
    postedAt: null,
    createdBy: employeeId,
    createdAt: now,
    updatedAt: now,
  });
  for (const entry of parsed) {
    await db.insert(deliveryLine).values({
      id: crypto.randomUUID(),
      deliveryId: id,
      salesOrderLineId: entry.line.id,
      productId: entry.line.productId,
      quantityMicros: entry.quantityMicros,
      unitPrice: entry.unitPrice,
      createdAt: now,
    });
  }
  return readDeliveryRecord(env, id);
}

export async function createAndConfirmDelivery(
  env: Env,
  employeeId: string,
  input: DeliveryDraftInput,
  now: Date = new Date(),
  idempotencyKey: string | null = null,
): Promise<DeliveryRecord> {
  if (input.photoKey === null) {
    throw new SalesError(
      "photo_required",
      "a delivery posts only with a signed proof photo",
    );
  }
  await verifyUploadedPhoto(env, input.photoKey);
  const { bundle, parsed } = await validateDraftLines(
    env,
    input.salesOrderId,
    input.lines,
  );
  await assertDeliveryAllowed(
    env,
    bundle.order.id,
    parsed.map((entry) => entry.line.id),
  );

  const id = crypto.randomUUID();
  const deliveryLines = parsed.map((entry) => ({
    id: crypto.randomUUID(),
    salesOrderLineId: entry.line.id,
    productId: entry.line.productId,
    productGroup: entry.line.productGroup,
    quantityMicros: entry.quantityMicros,
    unitPrice: entry.unitPrice,
  }));
  const movements = buildDeliveryMovements(id, deliveryLines);
  await assertStockCovers(env, movements);

  if (idempotencyKey !== null) {
    const claimed = await tryClaimIdempotencyKey(env, {
      route: "delivery-dispatch",
      resourceId: bundle.order.id,
      key: idempotencyKey,
      at: now,
    });
    if (!claimed) {
      throw new SalesError(
        "invalid_voucher_state",
        "a delivery posts only once for an idempotency key",
      );
    }
  }

  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "PX" },
    requestId: `delivery:${id}`,
    at: now,
  });
  const at = Math.floor(now.getTime() / 1000);
  const requireClosed = bundle.order.paymentMode !== "credit";
  const lineGuards = parsed.map((entry) =>
    deliverableGuardSql({
      source: deliverySource(entry.line),
      silk: entry.line.printType === "silk_screen",
      orderId: bundle.order.id,
      lineId: entry.line.id,
      orderedMicros: entry.line.quantityMicros,
      quantityMicros: entry.quantityMicros,
      selfDeliveryId: id,
      requireClosed,
    }),
  );
  const postingGuard =
    "exists (select 1 from sales_order where id = ? and state = 'sale')" +
    lineGuards.map((guard) => ` and (${guard.sql})`).join("");
  const postingParams: unknown[] = [
    bundle.order.id,
    ...lineGuards.flatMap((guard) => guard.params),
  ];
  const deliveryStmt = env.DB.prepare(
    "insert into delivery (id, code, sales_order_id, state, is_return, return_against, return_reason, " +
      "photo_key, photo_uploaded_by, posted_by, posted_at, created_by, created_at, updated_at) " +
      "select ?, ?, ?, 'delivery_draft', 0, null, null, ?, ?, null, null, ?, ?, ? where " +
      postingGuard,
  ).bind(
    id,
    allocated.code,
    bundle.order.id,
    input.photoKey,
    employeeId,
    employeeId,
    at,
    at,
    ...postingParams,
  );
  const lineStmts = deliveryLines.map((line) =>
    env.DB.prepare(
      "insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) " +
        "select ?, ?, ?, ?, ?, ?, ? where " +
        postingGuard,
    ).bind(
      line.id,
      id,
      line.salesOrderLineId,
      line.productId,
      line.quantityMicros,
      line.unitPrice,
      at,
      ...postingParams,
    ),
  );
  const postStmt = env.DB.prepare(
    "update delivery set state = 'delivery_done', posted_by = ?, posted_at = ?, updated_at = ? " +
      "where id = ? and state = 'delivery_draft' and " +
      postingGuard,
  ).bind(employeeId, at, at, id, ...postingParams);
  const movementStmts = movements.map((movement) =>
    guardedStockLedgerStatement(
      env,
      employeeId,
      movement,
      now,
      postingGuard,
      ...postingParams,
    ),
  );
  let posted: readonly unknown[] | undefined;
  try {
    posted = await env.DB.batch([
      deliveryStmt,
      ...lineStmts,
      postStmt,
      ...movementStmts,
    ]);
  } catch (error) {
    if (!isLedgerGuardAbort(error)) throw error;
  }
  if (runBatchChanges(posted, 0) !== 1) {
    await validateDraftLines(env, bundle.order.id, input.lines);
    throw new SalesError(
      "invalid_quantity",
      "a concurrent note consumed the deliverable quantity",
    );
  }
  return readDeliveryRecord(env, id);
}

export async function replaceDeliveryPhoto(
  env: Env,
  employeeId: string,
  deliveryId: string,
  photoKey: string,
  now: Date = new Date(),
): Promise<DeliveryRecord> {
  const current = await readDeliveryRecord(env, deliveryId);
  if (current.state === "cancel") {
    throw new SalesError(
      "invalid_voucher_state",
      "a cancelled delivery photo is never replaced",
    );
  }
  if (current.state !== "delivery_draft") {
    throw new SalesError(
      "invalid_voucher_state",
      "a posted delivery photo is never replaced",
    );
  }
  if (
    current.photoUploadedBy !== null &&
    current.photoUploadedBy !== employeeId
  ) {
    throw new SalesError(
      "no_permission",
      "only the uploader replaces the delivery photo",
    );
  }
  await verifyUploadedPhoto(env, photoKey);
  const at = Math.floor(now.getTime() / 1000);
  const replaced = await env.DB.prepare(
    "update delivery set photo_key = ?, photo_uploaded_by = ?, updated_at = ? " +
      "where id = ? and state = 'delivery_draft'",
  )
    .bind(photoKey, employeeId, at, deliveryId)
    .run();
  if (runChanges(replaced) !== 1) {
    const reread = await readDeliveryRecord(env, deliveryId);
    throw new SalesError(
      "invalid_voucher_state",
      reread.state === "cancel"
        ? "a cancelled delivery photo is never replaced"
        : "a posted delivery photo is never replaced",
    );
  }
  return readDeliveryRecord(env, deliveryId);
}

export async function confirmDelivery(
  env: Env,
  employeeId: string,
  deliveryId: string,
  now: Date = new Date(),
  idempotencyKey: string | null = null,
): Promise<DeliveryRecord> {
  if (idempotencyKey !== null) {
    const claimed = await tryClaimIdempotencyKey(env, {
      route: "delivery-confirm",
      resourceId: deliveryId,
      key: idempotencyKey,
      at: now,
    });
    if (!claimed) {
      const replay = await readDeliveryRecord(env, deliveryId);
      if (replay.state !== "delivery_draft") return replay;
      throw new SalesError(
        "invalid_voucher_state",
        "a delivery posts only once for an idempotency key",
      );
    }
  }
  const current = await readDeliveryRecord(env, deliveryId);
  const stateRefusal = deliveryStateRefusal({
    action: "post",
    state: current.state,
    photoKey: current.photoKey,
  });
  if (stateRefusal !== null) {
    throw new SalesError(
      stateRefusal,
      "a delivery posts only from a draft that carries its photo",
    );
  }

  const bundle = await loadBundle(env, current.salesOrderId);
  if (bundle === null) {
    throw new SalesError(
      "order_not_found",
      `${current.salesOrderId} names no order`,
    );
  }
  if (bundle.order.state !== "sale") {
    throw new SalesError(
      "invalid_order_state",
      "a delivery posts only against a sale order",
    );
  }
  await assertDeliveryAllowed(
    env,
    current.salesOrderId,
    current.lines.map((line) => line.salesOrderLineId),
  );

  const orderLines = new Map(bundle.lines.map((line) => [line.id, line]));
  const lineIds = current.lines.map((line) => line.salesOrderLineId);
  const delivered = await readDeliveredMicros(env, lineIds);
  const production = await readLineProduction(env, lineIds);
  const silkReturned = await readSilkReturnedGood(env, current.salesOrderId);
  for (const line of current.lines) {
    const sold = orderLines.get(line.salesOrderLineId);
    if (sold === undefined) {
      throw new SalesError(
        "line_not_found",
        `${line.salesOrderLineId} is not a line of the order`,
      );
    }
    const facts = deliveryLineFacts({
      productGroup: sold.productGroup,
      printType: sold.printType,
      route: sold.route,
      orderedMicros: sold.quantityMicros,
      quantityMicros: line.quantityMicros,
      deliveredMicros: delivered.get(line.salesOrderLineId) ?? 0,
      producedMicros:
        production.get(line.salesOrderLineId)?.producedMicros ?? 0,
      silkReturnedGoodMicros: silkReturned.get(line.salesOrderLineId) ?? 0,
    });
    const refusal = deliveryLineRefusal(facts, line.quantityMicros);
    if (refusal !== null) {
      throw new SalesError(
        refusal,
        `${line.quantityMicros} is no longer deliverable on ${line.id}`,
      );
    }
  }

  const movementLines: {
    id: string;
    productId: string;
    productGroup: ProductGroup;
    quantityMicros: number;
  }[] = [];
  for (const line of current.lines) {
    const sold = orderLines.get(line.salesOrderLineId);
    if (sold === undefined) continue;
    movementLines.push({
      id: line.id,
      productId: line.productId,
      productGroup: sold.productGroup,
      quantityMicros: line.quantityMicros,
    });
  }
  const movements = buildDeliveryMovements(current.id, movementLines);
  await assertStockCovers(env, movements);

  const at = Math.floor(now.getTime() / 1000);
  const requireClosed = bundle.order.paymentMode !== "credit";
  const lineGuards = current.lines.map((line) => {
    const sold = orderLines.get(line.salesOrderLineId);
    if (sold === undefined) {
      throw new SalesError(
        "line_not_found",
        `${line.salesOrderLineId} is not a line of the order`,
      );
    }
    return deliverableGuardSql({
      source: deliverySource(sold),
      silk: sold.printType === "silk_screen",
      orderId: current.salesOrderId,
      lineId: line.salesOrderLineId,
      orderedMicros: sold.quantityMicros,
      quantityMicros: line.quantityMicros,
      selfDeliveryId: current.id,
      requireClosed,
    });
  });
  const postingGuard =
    "exists (select 1 from delivery where id = ? and state = 'delivery_draft')" +
    " and exists (select 1 from sales_order where id = ? and state = 'sale')" +
    lineGuards.map((guard) => ` and (${guard.sql})`).join("");
  const postingParams: unknown[] = [
    current.id,
    current.salesOrderId,
    ...lineGuards.flatMap((guard) => guard.params),
  ];
  let posted: readonly unknown[] | undefined;
  try {
    posted = await env.DB.batch([
      ...movements.map((movement) =>
        guardedStockLedgerStatement(
          env,
          employeeId,
          movement,
          now,
          postingGuard,
          ...postingParams,
        ),
      ),
      env.DB.prepare(
        "update delivery set state = 'delivery_done', posted_by = ?, posted_at = ?, updated_at = ? " +
          "where id = ? and state = 'delivery_draft' and " +
          postingGuard,
      ).bind(employeeId, at, at, current.id, ...postingParams),
    ]);
  } catch (error) {
    if (!isLedgerGuardAbort(error)) throw error;
  }
  if (runBatchChanges(posted, movements.length) !== 1) {
    const reread = await readDeliveryRecord(env, current.id);
    if (reread.state === "delivery_done") {
      throw new SalesError(
        "invalid_voucher_state",
        `${current.code} is already posted`,
      );
    }
    if (reread.state !== "delivery_draft") {
      throw new SalesError(
        "invalid_voucher_state",
        `${current.code} is no longer postable`,
      );
    }
    const fresh = await loadBundle(env, current.salesOrderId);
    if (fresh === null || fresh.order.state !== "sale") {
      throw new SalesError(
        "invalid_order_state",
        "a delivery posts only against a sale order",
      );
    }
    await assertDeliveryAllowed(
      env,
      current.salesOrderId,
      current.lines.map((line) => line.salesOrderLineId),
    );
    throw new SalesError(
      "invalid_quantity",
      "a concurrent note consumed the deliverable quantity",
    );
  }
  return readDeliveryRecord(env, current.id);
}

export async function cancelDeliveryDraft(
  env: Env,
  deliveryId: string,
  now: Date = new Date(),
): Promise<DeliveryRecord> {
  const current = await readDeliveryRecord(env, deliveryId);
  const refusal = deliveryStateRefusal({
    action: "cancel",
    state: current.state,
    photoKey: current.photoKey,
  });
  if (refusal !== null) {
    throw new SalesError(refusal, "only a draft delivery cancels");
  }
  const at = Math.floor(now.getTime() / 1000);
  const cancelled = await env.DB.prepare(
    "update delivery set state = 'cancel', updated_at = ? where id = ? and state = 'delivery_draft'",
  )
    .bind(at, deliveryId)
    .run();
  if (runChanges(cancelled) !== 1) {
    throw new SalesError(
      "invalid_voucher_state",
      "only a draft delivery cancels",
    );
  }
  return readDeliveryRecord(env, deliveryId);
}
