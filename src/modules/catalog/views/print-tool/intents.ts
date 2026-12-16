import type { CatalogIntentTable } from "../catalog-intent.ts";

function printToolPayload(form: FormData): string {
  const code = String(form.get("code") ?? "").trim();
  const updatedAt = form.get("updatedAt");
  return JSON.stringify({
    ...(code ? { code } : {}),
    product: String(form.get("product") ?? "").trim(),
    partnerId: String(form.get("partnerId") ?? "").trim(),
    location: String(form.get("location") ?? ""),
    ...(typeof updatedAt === "string" && updatedAt !== "" ? { updatedAt } : {}),
  });
}

export const printToolIntents: CatalogIntentTable = {
  create_print_tool: {
    method: "POST",
    path: () => "/api/catalog/print-tools",
    historyBase: "/api/catalog/print-tools",
    body: printToolPayload,
  },
  update_print_tool: {
    method: "PATCH",
    path: (id) => `/api/catalog/print-tools/${id}`,
    historyBase: "/api/catalog/print-tools",
    body: printToolPayload,
  },
};
