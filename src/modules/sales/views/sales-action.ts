import { redirect, type ActionFunctionArgs } from "react-router";

import {
  apiFetch,
  readJson,
  tryReadJson,
  type ChangeRecord,
} from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";
import type {
  ActionReply,
  OrderHistoryBody,
  OrderWorkspaceBody,
} from "./types.ts";
import { salesIntents } from "./sales-intent.ts";

export type SalesActionData = {
  status: number;
  intent?: string;
  orderId: string;
  order?: OrderView;
  error?: string;
  code?: string;
  convertedOrderId?: string;
  convertedOrderCode?: string;
  children?: { kind: string; id: string | null; code: string | null }[];
  history?: ChangeRecord[];
  workspace?: OrderWorkspaceBody;
};

async function readHistory(path: string): Promise<ChangeRecord[]> {
  const response = await apiFetch(path);
  const body = await readJson<OrderHistoryBody>(response);
  return body.history;
}

async function readWorkspace(
  orderId: string,
): Promise<OrderWorkspaceBody | undefined> {
  const response = await apiFetch(`/api/sales/orders/${orderId}/workspace`);
  if (!response.ok) return undefined;
  return await readJson<OrderWorkspaceBody>(response);
}

export async function salesAction({
  request,
}: ActionFunctionArgs): Promise<SalesActionData | Response> {
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const id = String(form.get("id") ?? "");
  const orderId = String(form.get("orderId") ?? id);
  const spec = salesIntents[intent];
  if (spec === undefined)
    return { status: 400, intent, orderId, error: "unknown_intent" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { status: 0, intent, orderId: orderId || id, error: "offline" };
  }
  const body = spec.body === undefined ? undefined : spec.body(form);
  let response: Response;
  try {
    response = await apiFetch(spec.path(id, form), {
      method: spec.method,
      ...(body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body }),
    });
  } catch {
    return { status: 0, intent, orderId: orderId || id, error: "offline" };
  }
  const result = await tryReadJson<ActionReply>(response);
  if (response.status === 401) return redirect("/sign-in");
  if (response.status === 409 && result?.error === "must_change_password") {
    return redirect("/change-password");
  }
  const savedId = result?.order?.id ?? result?.quotation?.id ?? "";
  const effectiveOrderId =
    intent === "convert-quote"
      ? (result?.orderId ?? "")
      : (result?.order?.id ?? orderId);
  const wantHistory =
    response.ok && savedId !== "" && spec.historyBase !== undefined;
  const wantWorkspace =
    response.ok &&
    effectiveOrderId !== "" &&
    !intent.endsWith("-quote") &&
    intent !== "cancel-draft";
  const [history, workspace] = await Promise.all([
    wantHistory
      ? readHistory(`${spec.historyBase}/${savedId}/history`)
      : Promise.resolve(undefined),
    wantWorkspace
      ? readWorkspace(effectiveOrderId)
      : Promise.resolve(undefined),
  ]);
  return {
    status: response.status,
    intent,
    orderId: effectiveOrderId || orderId,
    ...(result?.order === undefined || result.order === null
      ? {}
      : { order: result.order }),
    ...(result?.error === undefined ? {} : { error: result.error }),
    ...(result?.order?.code !== undefined
      ? { code: result.order.code }
      : result?.quotation?.code !== undefined
        ? { code: result.quotation.code }
        : {}),
    ...(result?.orderId === undefined
      ? {}
      : { convertedOrderId: result.orderId }),
    ...(result?.orderCode === undefined
      ? {}
      : { convertedOrderCode: result.orderCode }),
    ...(result?.children === undefined ? {} : { children: result.children }),
    ...(history === undefined ? {} : { history }),
    ...(workspace === undefined ? {} : { workspace }),
  };
}
