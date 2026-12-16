import type { CatalogIntentTable } from "../catalog-intent.ts";

function partnerPayload(form: FormData): string {
  const roles = form.getAll("roles").map(String);
  const fullNameRaw = form.get("fullName");
  const contactNameRaw = form.get("contactName");
  const contactPhoneRaw = form.get("contactPhone");
  const shippingAddressRaw = form.get("shippingAddress");
  const updatedAtRaw = form.get("updatedAt");
  const payload: Record<string, unknown> = {
    name: String(form.get("name") ?? ""),
    fullName: fullNameRaw === null ? undefined : String(fullNameRaw),
    taxCode: String(form.get("taxCode") ?? ""),
    contactName: contactNameRaw === null ? undefined : String(contactNameRaw),
    contactPhone:
      contactPhoneRaw === null ? undefined : String(contactPhoneRaw),
    shippingAddress:
      shippingAddressRaw === null ? undefined : String(shippingAddressRaw),
    roles,
  };
  if (typeof updatedAtRaw === "string" && updatedAtRaw !== "")
    payload.updatedAt = updatedAtRaw;
  if (roles.length > 0) {
    payload.paymentMode = String(form.get("paymentMode") ?? "");
  }
  if (roles.includes("customer")) {
    payload.salespersonId = String(form.get("salespersonId") ?? "");
    const brandsRaw = form.get("brands");
    if (brandsRaw !== null) payload.brands = String(brandsRaw);
  }
  if (roles.includes("supplier")) {
    payload.supplierKind = String(form.get("supplierKind") ?? "");
  }
  return JSON.stringify(payload);
}

export const partnerIntents: CatalogIntentTable = {
  create_partner: {
    method: "POST",
    path: () => "/api/catalog/partners",
    historyBase: "/api/catalog/partners",
    body: partnerPayload,
  },
  update_partner: {
    method: "PATCH",
    path: (id) => `/api/catalog/partners/${id}`,
    historyBase: "/api/catalog/partners",
    body: partnerPayload,
  },
  deactivate_partner: {
    method: "POST",
    path: (id) => `/api/catalog/partners/${id}/deactivate`,
    historyBase: "/api/catalog/partners",
  },
};
