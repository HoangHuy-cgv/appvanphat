import { periodPath } from "../../platform/public.ts";
import { redirect, type LoaderFunctionArgs } from "react-router";

import { readScreenMe, type Role } from "../../access/public.ts";
import {
  apiFetch,
  readJson,
  type ChangeRecord,
} from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";
import type {
  OptionCustomer,
  OptionProduct,
  OrderHistoryBody,
  OrderWorkspaceBody,
  SalesScreenBody,
} from "./types.ts";

export type SalesData =
  | { allowed: false }
  | {
      allowed: true;
      role: Role;
      actions: string[];
      orders: OrderView[];
      customers: OptionCustomer[];
      products: OptionProduct[];
      initialOrderId: string | null;
      initialWorkspace: OrderWorkspaceBody | null;
      initialHistory: ChangeRecord[] | null;
    };

export async function salesLoader({
  request,
}: LoaderFunctionArgs): Promise<SalesData | Response> {
  const screenPath = periodPath("/api/sales/screen", request, ["open"]);
  const [me, screenResponse] = await Promise.all([
    readScreenMe("sales"),
    apiFetch(screenPath),
  ]);
  if (screenResponse.status === 401) return redirect("/sign-in");
  if (me === null || screenResponse.status === 403) return { allowed: false };
  const screenBody = await readJson<SalesScreenBody>(screenResponse);

  const requestedOrderId = new URL(request.url).searchParams.get("open");
  const matchedOrder =
    requestedOrderId !== null
      ? (screenBody.orders.find((entry) => entry.id === requestedOrderId) ??
        null)
      : null;

  let initialWorkspace: OrderWorkspaceBody | null = null;
  let initialHistory: ChangeRecord[] | null = null;
  if (matchedOrder !== null) {
    const [wsRes, histRes] = await Promise.all([
      apiFetch(`/api/sales/orders/${matchedOrder.id}/workspace`),
      apiFetch(`/api/sales/orders/${matchedOrder.id}/history`),
    ]);
    if (wsRes.ok) initialWorkspace = await readJson<OrderWorkspaceBody>(wsRes);
    if (histRes.ok)
      initialHistory = (await readJson<OrderHistoryBody>(histRes)).history;
  }

  return {
    allowed: true,
    role: me.employee.role,
    actions: me.actions,
    orders: screenBody.orders,
    customers: screenBody.customers,
    products: screenBody.products,
    initialOrderId: matchedOrder?.id ?? null,
    initialWorkspace,
    initialHistory,
  };
}
