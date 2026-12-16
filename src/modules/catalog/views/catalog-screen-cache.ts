import { redirect } from "react-router";

import type { EmployeeWithLockout } from "../../access/public.ts";
import {
  apiAuthEpoch,
  apiFetch,
  apiTransport,
  readJson,
} from "../../platform/public.ts";
import type { MaterialRow } from "../model/material.ts";
import type { PartnerRow } from "../model/partner.ts";
import type { PrintToolRow } from "../model/print-tool.ts";
import type { ProductRow } from "../model/product.ts";

export type CatalogScreenData = {
  partners: PartnerRow[];
  salespeople: { id: string; name: string }[];
  materials: MaterialRow[];
  products: ProductRow[];
  printTools: PrintToolRow[];
  employees: EmployeeWithLockout[];
};

export type CatalogScreenOutcome =
  { ok: true; data: CatalogScreenData } | { ok: false };

type ScreenEntry = {
  transport: typeof fetch;
  epoch: number;
  promise: Promise<CatalogScreenOutcome>;
};

let entry: ScreenEntry | null = null;

export function clearCatalogScreenCache(): void {
  entry = null;
}

export function readCatalogScreen(): Promise<CatalogScreenOutcome> {
  const transport = apiTransport();
  const epoch = apiAuthEpoch();
  if (
    entry === null ||
    entry.transport !== transport ||
    entry.epoch !== epoch
  ) {
    const promise = fetchCatalogScreen();
    entry = { transport, epoch, promise };
    promise.catch(() => {
      if (entry?.promise === promise) entry = null;
    });
  }
  return entry.promise;
}

async function fetchCatalogScreen(): Promise<CatalogScreenOutcome> {
  const response = await apiFetch("/api/catalog/screen");
  if (response.status === 401) throw redirect("/sign-in");
  if (response.status === 409) throw redirect("/change-password");
  if (response.status === 403) return { ok: false };
  if (!response.ok) throw new Response(null, { status: response.status });
  return { ok: true, data: await readJson<CatalogScreenData>(response) };
}
