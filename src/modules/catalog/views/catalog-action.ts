import { redirect, type ActionFunctionArgs } from "react-router";

import {
  apiFetch,
  readJson,
  tryReadJson,
  type ChangeRecord,
} from "../../platform/public.ts";
import type { PartnerRow } from "../model/partner.ts";
import type { CatalogIntentTable } from "./catalog-intent.ts";
import { clearCatalogScreenCache } from "./catalog-screen-cache.ts";
import { employeeIntents } from "./employee/intents.ts";
import { materialIntents } from "./material/intents.ts";
import { partnerIntents } from "./partner/intents.ts";
import { printToolIntents } from "./print-tool/intents.ts";
import { productIntents } from "./product/intents.ts";

export type CatalogActionData = {
  status: number;
  error?: string;
  code?: string;
  tempPassword?: string;
  passwordReset?: boolean;
  partnerStatus?: PartnerRow["status"];
  priceRefused?: boolean;
  history?: ChangeRecord[];
  unlock?: "done" | "not_locked";
};

type ActionReply = {
  error?: string;
  unlocked?: boolean;
  priceRefused?: boolean;
  tempPassword?: string;
  passwordReset?: boolean;
  partner?: { id: string; code: string; status: PartnerRow["status"] } | null;
  material?: { id: string; code: string } | null;
  product?: { id: string; code: string } | null;
  printTool?: { id: string; code: string } | null;
  employee?: { id: string; code: string } | null;
};

const INTENTS: CatalogIntentTable = {
  ...partnerIntents,
  ...materialIntents,
  ...productIntents,
  ...printToolIntents,
  ...employeeIntents,
};

async function readHistory(path: string): Promise<ChangeRecord[]> {
  const response = await apiFetch(path);
  const body = await readJson<{ history: ChangeRecord[] }>(response);
  return body.history;
}

export function createSucceeded(
  openedOn: CatalogActionData | undefined,
  actionData: CatalogActionData | undefined,
): boolean {
  if (actionData === undefined || actionData === openedOn) return false;
  return actionData.status >= 200 && actionData.status < 300;
}

export async function catalogAction({
  request,
}: ActionFunctionArgs): Promise<CatalogActionData | Response> {
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const id = String(form.get("id") ?? "");
  const spec = INTENTS[intent];
  if (spec === undefined) return { status: 400, error: "unknown_intent" };
  const body = spec.body === undefined ? undefined : spec.body(form);
  try {
    const response = await apiFetch(spec.path(id), {
      method: spec.method,
      ...(body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body }),
    });
    const result = await tryReadJson<ActionReply>(response);
    if (response.status === 401) return redirect("/sign-in");
    if (response.status === 409 && result?.error === "must_change_password") {
      return redirect("/change-password");
    }
    const saved =
      result?.partner ??
      result?.material ??
      result?.product ??
      result?.printTool ??
      result?.employee;
    const savedId = saved?.id ?? id;
    const history =
      response.ok && savedId !== "" && spec.historyBase !== undefined
        ? await readHistory(`${spec.historyBase}/${savedId}/history`)
        : undefined;
    const unlock =
      intent === "unlock" && response.ok
        ? result?.unlocked === true
          ? "done"
          : "not_locked"
        : undefined;
    return {
      status: response.status,
      ...(result?.error === undefined ? {} : { error: result.error }),
      ...(saved?.code === undefined ? {} : { code: saved.code }),
      ...(result?.tempPassword === undefined
        ? {}
        : { tempPassword: result.tempPassword }),
      ...(result?.passwordReset === true ? { passwordReset: true } : {}),
      ...(result?.partner === undefined || result.partner === null
        ? {}
        : { partnerStatus: result.partner.status }),
      ...(result?.priceRefused === true ? { priceRefused: true } : {}),
      ...(history === undefined ? {} : { history }),
      ...(unlock === undefined ? {} : { unlock }),
    };
  } finally {
    // A loader can read the screen while the mutation is still pending.
    clearCatalogScreenCache();
  }
}
