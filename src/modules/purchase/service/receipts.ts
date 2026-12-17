import { assertBlowingMonthOpen } from "../../cash/public.ts";
import { readIdempotencyKey, type Env } from "../../platform/public.ts";
import { syncPrintedFilmPrep } from "../../production/public.ts";
import {
  cancelDraftReceipt,
  closePurchaseOrderRecord,
  findPurchaseOrderIdForReceipt,
  member,
  parseMicros,
  attachReturnPhoto,
  postDraftReceipt,
  receiveGoods,
  RETURN_REASONS,
  returnGoods,
  SupplyError,
  type PurchaseOrderRecord,
  type ReceiptLineInput,
} from "../../supply/public.ts";
import { loadPurchaseOrder, originAction, respondWithOrder } from "./orders.ts";
import {
  allowed,
  isRecord,
  json,
  optionalText,
  readBody,
  seesPrices,
  withSession,
  type PurchaseSession,
} from "./session.ts";
import { receiptView } from "./views.ts";
import { assertPhotoStored } from "./uploads.ts";

function parseReceiptLines(
  record: PurchaseOrderRecord,
  raw: unknown,
): ReceiptLineInput[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new SupplyError(
      "invalid_quantity",
      "a receipt carries at least one line",
    );
  }
  const byId = new Map(record.lines.map((line) => [line.id, line]));
  return raw.map((entry) => {
    const item = isRecord(entry) ? entry : {};
    const lineId = optionalText(item.lineId) ?? "";
    const line = byId.get(lineId);
    if (!line)
      throw new SupplyError(
        "line_not_found",
        `${lineId} is not a line of ${record.code}`,
      );
    return {
      purchaseOrderLineId: line.id,
      quantityMicros: parseMicros(item.quantity, line.unit),
    };
  });
}

async function respond(
  env: Env,
  session: PurchaseSession,
  record: PurchaseOrderRecord,
  receiptId: string,
  status: number,
) {
  if (seesPrices(session)) return respondWithOrder(env, record.id, status);
  const fresh = await loadPurchaseOrder(env, record.id);
  const entry = fresh.receipts.find((item) => item.id === receiptId);
  return json(
    { receipt: entry === undefined ? null : receiptView(entry), order: null },
    status,
  );
}

async function syncPrintedReceiptPrep(
  env: Env,
  record: PurchaseOrderRecord,
  purchaseOrderLineIds: readonly string[],
) {
  const lineIdSet = new Set(purchaseOrderLineIds);
  const salesOrderLineIds = record.lines
    .filter(
      (line) =>
        lineIdSet.has(line.id) &&
        line.kind === "printed_film" &&
        line.salesOrderLineId !== null,
    )
    .flatMap((line) =>
      line.salesOrderLineId === null ? [] : [line.salesOrderLineId],
    );
  if (salesOrderLineIds.length > 0) {
    await syncPrintedFilmPrep(env, {
      purchaseOrderId: record.id,
      salesOrderLineIds,
      status: "ready",
    });
  }
}

export function createReceipt(
  env: Env,
  request: Request,
  orderId: string,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    const body = await readBody(request);
    const post = body.draft !== true;
    if (!allowed(session, post ? "post_receipt" : "draft_receipt"))
      return json({ error: "no_permission" }, 403);
    const record = await loadPurchaseOrder(env, orderId);
    if (
      body.closeShort === true &&
      (!post || !allowed(session, originAction(record.origin)))
    ) {
      return json({ error: "no_permission" }, 403);
    }
    if (body.closeShort === true)
      await assertBlowingMonthOpen(env, record.unit, record.createdAt);
    const receiptLines = parseReceiptLines(record, body.lines);
    const entry = await receiveGoods(
      env,
      session.actor,
      session.employeeId,
      record,
      {
        lines: receiptLines,
        note: optionalText(body.note),
        post,
      },
    );
    if (post) {
      await syncPrintedReceiptPrep(
        env,
        record,
        receiptLines.map((line) => line.purchaseOrderLineId),
      );
    }
    if (body.closeShort === true) {
      const fresh = await loadPurchaseOrder(env, record.id);
      if (fresh.state === "partial_receipt")
        await closePurchaseOrderRecord(env, session.actor, fresh);
    }
    return respond(env, session, record, entry.id, 201);
  });
}

export function createSupplierReturn(
  env: Env,
  request: Request,
  receiptId: string,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    const body = await readBody(request);
    const post = body.draft !== true;
    if (
      !allowed(session, post ? "post_supplier_return" : "draft_supplier_return")
    ) {
      return json({ error: "no_permission" }, 403);
    }
    const record = await recordForReceipt(env, receiptId);
    const source = record.receipts.find((entry) => entry.id === receiptId);
    if (!source || source.isReturn || source.state !== "receipt_done") {
      throw new SupplyError(
        "invalid_receipt_state",
        "a return reverses a posted goods receipt",
      );
    }
    if (!member(RETURN_REASONS, body.reason)) {
      throw new SupplyError(
        "invalid_return_reason",
        "reason is wrong_spec, damaged, or print_error",
      );
    }
    const proofPhotoKey = optionalText(body.proofPhotoKey);
    if (proofPhotoKey === null) {
      if (post)
        throw new SupplyError(
          "missing_proof_photo",
          "a supplier return needs its proof photo before posting",
        );
    } else {
      await assertPhotoStored(env, proofPhotoKey);
    }
    const entry = await returnGoods(
      env,
      session.actor,
      session.employeeId,
      record,
      {
        lines: parseReceiptLines(record, body.lines),
        note: optionalText(body.note),
        post,
        ret: { returnAgainst: receiptId, reason: body.reason, proofPhotoKey },
      },
    );
    return respond(env, session, record, entry.id, 201);
  });
}

async function recordForReceipt(
  env: Env,
  receiptId: string,
): Promise<PurchaseOrderRecord> {
  const orderId = await findPurchaseOrderIdForReceipt(env, receiptId);
  if (orderId === null)
    throw new SupplyError("receipt_not_found", `${receiptId} names no receipt`);
  return loadPurchaseOrder(env, orderId);
}

export function postReceipt(
  env: Env,
  request: Request,
  receiptId: string,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async (session) => {
    let record = await recordForReceipt(env, receiptId);
    const entry = record.receipts.find((item) => item.id === receiptId);
    if (
      !allowed(
        session,
        entry?.isReturn === true ? "post_supplier_return" : "post_receipt",
      )
    ) {
      return json({ error: "no_permission" }, 403);
    }
    if (entry?.isReturn === true && entry.proofPhotoKey === null) {
      const body = await readBody(request);
      const proofPhotoKey = optionalText(body.proofPhotoKey);
      if (proofPhotoKey === null) {
        throw new SupplyError(
          "missing_proof_photo",
          "a supplier return needs its proof photo before posting",
        );
      }
      await assertPhotoStored(env, proofPhotoKey);
      await attachReturnPhoto(
        env,
        session.actor,
        record,
        receiptId,
        proofPhotoKey,
      );
      record = await recordForReceipt(env, receiptId);
    }
    await postDraftReceipt(
      env,
      session.actor,
      session.employeeId,
      record,
      receiptId,
      new Date(),
      readIdempotencyKey(request),
    );
    if (entry && !entry.isReturn) {
      await syncPrintedReceiptPrep(
        env,
        record,
        entry.lines.map((line) => line.purchaseOrderLineId),
      );
    }
    return respond(env, session, record, receiptId, 200);
  });
}

export function cancelReceipt(
  env: Env,
  request: Request,
  receiptId: string,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    const record = await recordForReceipt(env, receiptId);
    const entry = record.receipts.find((item) => item.id === receiptId);
    if (
      !allowed(
        session,
        entry?.isReturn === true ? "draft_supplier_return" : "draft_receipt",
      )
    ) {
      return json({ error: "no_permission" }, 403);
    }
    await cancelDraftReceipt(env, session.actor, record, receiptId);
    return respond(env, session, record, receiptId, 200);
  });
}
