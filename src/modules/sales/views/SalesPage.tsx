import { useActionData, useLoaderData } from "react-router";

import { ScreenRefusal } from "../../access/public.ts";
import { SalesFrame } from "./SalesFrame.tsx";
import { salesAction } from "./sales-action.ts";
import { salesLoader } from "./sales-loader.ts";

export { salesAction, salesLoader };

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
