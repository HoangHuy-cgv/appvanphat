import { MATERIAL_ATTRIBUTE_KEYS } from "../../model/material.ts";
import type { CatalogIntentTable } from "../catalog-intent.ts";

function materialPayload(form: FormData): string {
  const updatedAt = form.get("updatedAt");
  const payload: Record<string, unknown> = {
    name: String(form.get("name") ?? ""),
    fullName: String(form.get("fullName") ?? ""),
    group: String(form.get("group") ?? ""),
    spec: String(form.get("spec") ?? ""),
    unit: String(form.get("unit") ?? ""),
  };
  if (typeof updatedAt === "string" && updatedAt !== "")
    payload.updatedAt = updatedAt;
  for (const key of MATERIAL_ATTRIBUTE_KEYS) {
    const raw = form.get(key);
    payload[key] = raw === null ? "" : String(raw);
  }
  return JSON.stringify(payload);
}

export const materialIntents: CatalogIntentTable = {
  create_material: {
    method: "POST",
    path: () => "/api/catalog/materials",
    historyBase: "/api/catalog/materials",
    body: materialPayload,
  },
  update_material: {
    method: "PATCH",
    path: (id) => `/api/catalog/materials/${id}`,
    historyBase: "/api/catalog/materials",
    body: materialPayload,
  },
};
