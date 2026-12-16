import { isRecord } from "../../platform/public.ts";

type SalesIntent = {
  intent: string;
  method: string;
  path: (id: string, form: FormData) => string;
  body?: (form: FormData) => string | undefined;
  historyBase?: string;
};

type SalesIntentTable = Record<string, SalesIntent>;

function jsonField(form: FormData, name: string, fallback: unknown): unknown {
  const raw = form.get(name);
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `${name} field is not JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

export const salesIntents: SalesIntentTable = {
  create: {
    intent: "create",
    method: "POST",
    path: () => "/api/sales/orders",
    body: (form) =>
      JSON.stringify({
        customerId: String(form.get("customerId") ?? ""),
        brand: String(form.get("brand") ?? ""),
        orderType: String(form.get("orderType") ?? ""),
        designFileKey: String(form.get("designFileKey") ?? ""),
        cylinderQuantity: form.get("cylinderQuantity") ?? 0,
        cylinderUnitPrice: form.get("cylinderUnitPrice") ?? 0,
        plateFee: form.get("plateFee") ?? 0,
        note: String(form.get("note") ?? ""),
        lines: jsonField(form, "lines", []),
      }),
  },
  edit: {
    intent: "edit",
    method: "PATCH",
    path: (id) => `/api/sales/orders/${id}`,
    historyBase: "/api/sales/orders",
    body: (form) =>
      JSON.stringify({
        reason: String(form.get("reason") ?? ""),
        customerId: String(form.get("customerId") ?? ""),
        brand: form.get("brand"),
        orderType: form.get("orderType"),
        designFileKey: form.get("designFileKey"),
        ...(form.has("cylinderQuantity")
          ? { cylinderQuantity: form.get("cylinderQuantity") }
          : {}),
        ...(form.has("cylinderUnitPrice")
          ? { cylinderUnitPrice: form.get("cylinderUnitPrice") }
          : {}),
        ...(form.has("plateFee") ? { plateFee: form.get("plateFee") } : {}),
        note: form.get("note"),
        lines:
          form.get("lines") === null ? undefined : jsonField(form, "lines", []),
        ...(form.has("updatedAt")
          ? { updatedAt: String(form.get("updatedAt") ?? "") }
          : {}),
      }),
  },
  confirm: {
    intent: "confirm",
    method: "POST",
    path: (id) => `/api/sales/orders/${id}/confirm`,
  },
  route: {
    intent: "route",
    method: "POST",
    path: (id) => `/api/sales/orders/${id}/route`,
    historyBase: "/api/sales/orders",
    body: (form) => JSON.stringify({ route: String(form.get("route") ?? "") }),
  },
  invoiced: {
    intent: "invoiced",
    method: "POST",
    path: (id) => `/api/sales/orders/${id}/invoiced`,
    body: (form) =>
      JSON.stringify({
        invoiced: form.get("invoiced") === "true",
        ...(form.has("invoiceNumber")
          ? { invoiceNumber: form.get("invoiceNumber") }
          : {}),
      }),
  },
  "cancel-draft": {
    intent: "cancel-draft",
    method: "POST",
    path: (id) => `/api/sales/orders/${id}/cancel-draft`,
  },
  cancel: {
    intent: "cancel",
    method: "POST",
    path: (id) => `/api/sales/orders/${id}/cancel`,
    body: (form) =>
      JSON.stringify({ reason: String(form.get("reason") ?? "") }),
  },
  design: {
    intent: "design",
    method: "POST",
    path: (id) => `/api/sales/orders/${id}/design-file`,
    historyBase: "/api/sales/orders",
    body: (form) => JSON.stringify({ key: String(form.get("key") ?? "") }),
  },
  "create-tool-charge": {
    intent: "create-tool-charge",
    method: "POST",
    path: (id) => `/api/sales/orders/${id}/tool-charges`,
    body: (form) =>
      JSON.stringify({
        amount: String(form.get("amount") ?? ""),
        printToolId: String(form.get("printToolId") ?? ""),
        note: String(form.get("note") ?? ""),
      }),
  },
  "update-tool-charge": {
    intent: "update-tool-charge",
    method: "PATCH",
    path: (id, form) =>
      `/api/sales/orders/${String(form.get("orderId") ?? "")}/tool-charges/${id}`,
    body: (form) =>
      JSON.stringify({
        amount: String(form.get("amount") ?? ""),
        printToolId: String(form.get("printToolId") ?? ""),
        note: String(form.get("note") ?? ""),
        ...(form.has("updatedAt")
          ? { updatedAt: String(form.get("updatedAt") ?? "") }
          : {}),
      }),
  },
  "approve-tool-charge": {
    intent: "approve-tool-charge",
    method: "POST",
    path: (id, form) =>
      `/api/sales/orders/${String(form.get("orderId") ?? "")}/tool-charges/${id}/approve`,
  },
  "cancel-tool-charge": {
    intent: "cancel-tool-charge",
    method: "POST",
    path: (id, form) =>
      `/api/sales/orders/${String(form.get("orderId") ?? "")}/tool-charges/${id}/cancel`,
    body: (form) =>
      JSON.stringify({ reason: String(form.get("reason") ?? "") }),
  },
  "record-pt": {
    intent: "record-pt",
    method: "POST",
    path: () => "/api/money/vouchers",
    body: (form) =>
      JSON.stringify({
        partnerId: String(form.get("partnerId") ?? ""),
        orderId: String(form.get("orderId") ?? ""),
        account: String(form.get("account") ?? "cash"),
        amount: String(form.get("amount") ?? ""),
        note: String(form.get("note") ?? ""),
      }),
  },
  "approve-pt": {
    intent: "approve-pt",
    method: "POST",
    path: (voucherId) => `/api/money/vouchers/${voucherId}/approve`,
  },
  "edit-pt": {
    intent: "edit-pt",
    method: "PATCH",
    path: (voucherId) => `/api/money/vouchers/${voucherId}`,
    body: (form) => {
      const payload: Record<string, unknown> = {
        account: String(form.get("account") ?? "cash"),
        amount: String(form.get("amount") ?? ""),
        note: String(form.get("note") ?? ""),
        allocations: [
          {
            referenceType: "sales_order",
            referenceId: String(form.get("orderId") ?? ""),
            allocatedAmount: String(form.get("allocatedAmount") ?? ""),
          },
        ],
      };
      const updatedAt = form.get("updatedAt");
      if (typeof updatedAt === "string" && updatedAt !== "")
        payload.updatedAt = updatedAt;
      return JSON.stringify(payload);
    },
  },
  "cancel-pt": {
    intent: "cancel-pt",
    method: "POST",
    path: (voucherId) => `/api/money/vouchers/${voucherId}/cancel`,
    body: (form) =>
      JSON.stringify({ reason: String(form.get("reason") ?? "") }),
  },
  "allocate-pt": {
    intent: "allocate-pt",
    method: "POST",
    path: (voucherId) => `/api/money/vouchers/${voucherId}/allocate`,
    body: (form) =>
      JSON.stringify({
        orderId: String(form.get("orderId") ?? ""),
        allocatedAmount: String(form.get("allocatedAmount") ?? ""),
      }),
  },
  "unlink-pt": {
    intent: "unlink-pt",
    method: "POST",
    path: (lineId) => `/api/money/voucher-lines/${lineId}/unlink`,
    body: (form) =>
      JSON.stringify({ reason: String(form.get("reason") ?? "") }),
  },

  "create-quote": {
    intent: "create-quote",
    method: "POST",
    path: () => "/api/sales/quotations",
    body: (form) => String(form.get("payload") ?? "{}"),
  },
  "update-quote": {
    intent: "update-quote",
    method: "PATCH",
    path: (id) => `/api/sales/quotations/${id}`,
    historyBase: "/api/sales/quotations",
    body: (form) => {
      const raw = String(form.get("payload") ?? "{}");
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        throw new Error(
          `payload field is not JSON: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }
      if (!isRecord(parsed)) {
        throw new Error("payload field is not JSON: expected a JSON object");
      }
      const payload: Record<string, unknown> = { ...parsed };
      const updatedAt = form.get("updatedAt");
      if (typeof updatedAt === "string" && updatedAt !== "")
        payload.updatedAt = updatedAt;
      return JSON.stringify(payload);
    },
  },
  "price-quote": {
    intent: "price-quote",
    method: "POST",
    path: (id) => `/api/sales/quotations/${id}/price`,
    historyBase: "/api/sales/quotations",
    body: (form) => String(form.get("payload") ?? "{}"),
  },
  "reject-quote": {
    intent: "reject-quote",
    method: "POST",
    path: (id) => `/api/sales/quotations/${id}/reject`,
    body: (form) =>
      JSON.stringify({ reason: String(form.get("reason") ?? "") }),
  },
  "cancel-quote": {
    intent: "cancel-quote",
    method: "POST",
    path: (id) => `/api/sales/quotations/${id}/cancel`,
    body: (form) =>
      JSON.stringify({ reason: String(form.get("reason") ?? "") }),
  },
  "convert-quote": {
    intent: "convert-quote",
    method: "POST",
    path: (id) => `/api/sales/quotations/${id}/convert`,
    body: (form) => String(form.get("payload") ?? "{}"),
  },
};
