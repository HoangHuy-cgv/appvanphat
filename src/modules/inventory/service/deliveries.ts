import {
  isRecord,
  readIdempotencyKey,
  type Env,
} from "../../platform/public.ts";
import {
  cancelDeliveryDraft,
  confirmDelivery as confirmDeliveryRecord,
  createAndConfirmDelivery,
  createDeliveryDraft,
  readDeliveryBoard,
  replaceDeliveryPhoto as replaceDeliveryPhotoRecord,
  SalesError,
} from "../../sales/public.ts";
import {
  allowed,
  json,
  optionalText,
  readBody,
  withSession,
} from "./session.ts";

function parseLines(
  raw: unknown,
): { lineId: string; quantity: string | number }[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new SalesError(
      "invalid_quantity",
      "a delivery carries at least one line",
    );
  }
  return raw.map((entry) => {
    if (!isRecord(entry)) {
      throw new SalesError("invalid_quantity", "a delivery line is an object");
    }
    const lineId = optionalText(entry.lineId);
    if (lineId === null) {
      throw new SalesError(
        "line_not_found",
        "a delivery line names its order line",
      );
    }
    const quantity = entry.quantity;
    if (typeof quantity !== "string" && typeof quantity !== "number") {
      throw new SalesError(
        "invalid_quantity",
        "a delivery line carries a quantity",
      );
    }
    return { lineId, quantity };
  });
}

export function listDeliveries(env: Env, request: Request): Promise<Response> {
  return withSession(env, request, { screen: true }, async () => {
    return json(await readDeliveryBoard(env), 200);
  });
}

export function createDelivery(env: Env, request: Request): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!allowed(session, "draft_delivery_note_with_one_photo")) {
      return json({ error: "no_permission" }, 403);
    }
    const body = await readBody(request);
    const salesOrderId = optionalText(body.salesOrderId);
    if (salesOrderId === null) {
      throw new SalesError("order_not_found", "a delivery names its order");
    }
    const confirm = body.confirm === true;
    if (confirm && !allowed(session, "confirm_delivery")) {
      return json({ error: "no_permission" }, 403);
    }
    const input = {
      salesOrderId,
      lines: parseLines(body.lines),
      photoKey: optionalText(body.photoKey),
    };
    const record = confirm
      ? await createAndConfirmDelivery(
          env,
          session.employeeId,
          input,
          new Date(),
          readIdempotencyKey(request),
        )
      : await createDeliveryDraft(env, session.employeeId, input);
    return json({ delivery: record }, 201);
  });
}

export function replaceDeliveryPhoto(
  env: Env,
  request: Request,
  deliveryId: string,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!allowed(session, "draft_delivery_note_with_one_photo")) {
      return json({ error: "no_permission" }, 403);
    }
    const body = await readBody(request);
    const photoKey = optionalText(body.photoKey);
    if (photoKey === null) {
      throw new SalesError(
        "missing_proof_photo",
        "a delivery photo names its key",
      );
    }
    const record = await replaceDeliveryPhotoRecord(
      env,
      session.employeeId,
      deliveryId,
      photoKey,
    );
    return json({ delivery: record }, 200);
  });
}

export function confirmDelivery(
  env: Env,
  request: Request,
  deliveryId: string,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!allowed(session, "confirm_delivery")) {
      return json({ error: "no_permission" }, 403);
    }
    const record = await confirmDeliveryRecord(
      env,
      session.employeeId,
      deliveryId,
      new Date(),
      readIdempotencyKey(request),
    );
    return json({ delivery: record }, 200);
  });
}

export function cancelDelivery(
  env: Env,
  request: Request,
  deliveryId: string,
): Promise<Response> {
  return withSession(env, request, { screen: false }, async (session) => {
    if (!allowed(session, "cancel_draft_delivery")) {
      return json({ error: "no_permission" }, 403);
    }
    const record = await cancelDeliveryDraft(env, deliveryId);
    return json({ delivery: record }, 200);
  });
}
