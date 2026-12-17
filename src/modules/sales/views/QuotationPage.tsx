import { useActionData, useLoaderData } from "react-router";

import { ScreenRefusal } from "../../access/public.ts";
import { quotationLoader } from "./quotation-loader.ts";
import { QuotationFrame } from "./QuotationFrame.tsx";
import { salesAction } from "./sales-action.ts";

export { quotationLoader, salesAction as quotationAction };

export default function QuotationPage() {
  const data = useLoaderData<typeof quotationLoader>();
  const actionData = useActionData<typeof salesAction>();
  if (!data.allowed) return <ScreenRefusal screen="quotations" />;
  return (
    <QuotationFrame
      quotations={data.quotations}
      offcutHints={data.offcutHints}
      customers={data.customers}
      products={data.products}
      actionData={actionData}
      actions={data.actions}
    />
  );
}
