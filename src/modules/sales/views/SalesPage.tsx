import {
  redirect,
  useActionData,
  useLoaderData,
  type LoaderFunctionArgs,
} from "react-router";

import { readScreenMe, ScreenRefusal, type Role } from "../../access/public.ts";
import {
  apiFetch,
  readJson,
  type ChangeRecord,
} from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";
import { SalesFrame } from "./SalesFrame.tsx";
import { salesAction } from "./sales-action.ts";
import type {
  OptionCustomer,
  OptionProduct,
  OrderHistoryBody,
  OrderWorkspaceBody,
  SalesScreenBody,
} from "./types.ts";

export { salesAction };

type SalesData =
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
  const me = await readScreenMe("sales");
  if (me === null) return { allowed: false };
  const screenResponse = await apiFetch("/api/sales/screen");
  if (screenResponse.status === 401) return redirect("/sign-in");
  if (screenResponse.status === 403) return { allowed: false };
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

export default function SalesPage() {
  const data = useLoaderData<typeof salesLoader>();
  const actionData = useActionData<typeof salesAction>();
  if (!data.allowed) return <ScreenRefusal screen="sales" />;
  return (
    <SalesFrame
      orders={data.orders}
      customers={data.customers}
      products={data.products}
      actionData={actionData}
      actions={data.actions}
      role={data.role}
      initialOrderId={data.initialOrderId}
      initialWorkspace={data.initialWorkspace}
      initialHistory={data.initialHistory}
    />
  );
}
