import { periodPath } from "../../platform/public.ts";
import { redirect } from "react-router";

import { readScreenMe } from "../../access/public.ts";
import { apiFetch, readJson } from "../../platform/public.ts";
import type { QuotationView } from "../model/quotation.ts";
import type {
  OptionCustomer,
  OptionProduct,
  QuotationsScreenBody,
} from "./types.ts";

type QuotationData =
  | { allowed: false }
  | {
      allowed: true;
      actions: string[];
      quotations: QuotationView[];
      offcutHints: QuotationsScreenBody["offcutHints"];
      customers: OptionCustomer[];
      products: OptionProduct[];
    };

export async function quotationLoader({
  request,
}: { request?: Request } = {}): Promise<QuotationData | Response> {
  const [me, screenResponse] = await Promise.all([
    readScreenMe("quotations"),
    apiFetch(periodPath("/api/sales/quotations/screen", request)),
  ]);
  if (screenResponse.status === 401) return redirect("/sign-in");
  if (me === null || screenResponse.status === 403) return { allowed: false };
  const screenBody = await readJson<QuotationsScreenBody>(screenResponse);
  return {
    allowed: true,
    actions: me.actions,
    quotations: screenBody.quotations,
    offcutHints: screenBody.offcutHints,
    customers: screenBody.customers,
    products: screenBody.products,
  };
}
