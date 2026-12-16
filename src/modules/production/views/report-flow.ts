import { apiFetch, readJson, tryReadJson } from "../../platform/public.ts";
import type { WorkOrderView } from "./types.ts";

export type StageReportInput = {
  quantity: string;
  complete: boolean;
  scrapKind: string;
  scrapQuantity: string;
};

export type StageReportResult =
  { ok: true; order: WorkOrderView } | { ok: false; error: string };

export async function postStageReport(
  orderId: string,
  stage: string,
  input: StageReportInput,
): Promise<StageReportResult> {
  const response = await apiFetch(
    `/api/production/orders/${orderId}/stages/${stage}/report`,
    {
      method: "POST",
      json: input.complete
        ? {
            quantity: input.quantity,
            complete: true,
            scrapKind: input.scrapKind,
            scrapQuantity: input.scrapQuantity,
          }
        : { quantity: input.quantity, complete: false },
    },
  );
  if (!response.ok) {
    const body = await tryReadJson<{ error?: string }>(response);
    return { ok: false, error: body?.error ?? "" };
  }
  const body = await readJson<{ order: WorkOrderView }>(response);
  return { ok: true, order: body.order };
}
