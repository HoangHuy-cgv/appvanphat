import { passwordGuard } from "../access/public.ts";
import type { ApiGateEntry, ApiRoute } from "../platform/public.ts";
import { routeParam } from "../platform/public.ts";
import { cancelConfirmed, cancelDraft } from "./service/cancel.ts";
import { confirmOrder } from "./service/confirm.ts";
import {
  attachDesignFile,
  getOrderWorkspace,
  orderHistory,
  salesOptions,
  salesScreen,
  selectOrderRoute,
  toggleOrderInvoiced,
} from "./service/extras.ts";
import { createOrder, getOrder, listOrders } from "./service/orders.ts";
import {
  approveToolCharge,
  cancelToolCharge,
  createToolCharge,
  updateToolCharge,
} from "./service/tool-charges.ts";
import {
  cancelQuotation,
  convertQuotation,
  createQuotation,
  getQuotation,
  listQuotations,
  priceQuotation,
  quotationHistory,
  quotationsScreen,
  rejectQuotation,
  updateQuotation,
} from "./service/quotations.ts";
import { updateOrder } from "./service/update.ts";
import { readDesignFile, uploadDesignFile } from "./service/uploads.ts";

export const gates: ApiGateEntry[] = [
  { path: "/api/sales/*", handler: passwordGuard },
];

export const routes: ApiRoute[] = [
  {
    method: "GET",
    path: "/api/sales/screen",
    access: "employee",
    handler: (c) => salesScreen(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/sales/options",
    access: "employee",
    handler: (c) => salesOptions(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/sales/uploads/design-file",
    access: "employee",
    handler: (c) => uploadDesignFile(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/sales/designs/:key",
    access: "employee",
    handler: (c) => readDesignFile(c.env, c.req.raw, routeParam(c, "key")),
  },

  {
    method: "GET",
    path: "/api/sales/quotations",
    access: "employee",
    handler: (c) => listQuotations(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/sales/quotations",
    access: "employee",
    handler: (c) => createQuotation(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/sales/quotations/screen",
    access: "employee",
    handler: (c) => quotationsScreen(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/sales/quotations/:id",
    access: "employee",
    handler: (c) => getQuotation(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "PATCH",
    path: "/api/sales/quotations/:id",
    access: "employee",
    handler: (c) => updateQuotation(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/quotations/:id/price",
    access: "employee",
    handler: (c) => priceQuotation(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/quotations/:id/reject",
    access: "employee",
    handler: (c) => rejectQuotation(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/quotations/:id/cancel",
    access: "employee",
    handler: (c) => cancelQuotation(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/quotations/:id/convert",
    access: "employee",
    handler: (c) => convertQuotation(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/sales/quotations/:id/history",
    access: "employee",
    handler: (c) => quotationHistory(c.env, c.req.raw, routeParam(c, "id")),
  },

  {
    method: "GET",
    path: "/api/sales/orders",
    access: "employee",
    handler: (c) => listOrders(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/sales/orders",
    access: "employee",
    handler: (c) => createOrder(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/sales/orders/:id",
    access: "employee",
    handler: (c) => getOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/sales/orders/:id/workspace",
    access: "employee",
    handler: (c) => getOrderWorkspace(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "PATCH",
    path: "/api/sales/orders/:id",
    access: "employee",
    handler: (c) => updateOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/confirm",
    access: "employee",
    handler: (c) => confirmOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/route",
    access: "employee",
    handler: (c) => selectOrderRoute(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/invoiced",
    access: "employee",
    handler: (c) => toggleOrderInvoiced(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/cancel-draft",
    access: "employee",
    handler: (c) => cancelDraft(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/cancel",
    access: "employee",
    handler: (c) => cancelConfirmed(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/design-file",
    access: "employee",
    handler: (c) => attachDesignFile(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/sales/orders/:id/history",
    access: "employee",
    handler: (c) => orderHistory(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/tool-charges",
    access: "employee",
    handler: (c) => createToolCharge(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "PATCH",
    path: "/api/sales/orders/:id/tool-charges/:chargeId",
    access: "employee",
    handler: (c) =>
      updateToolCharge(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "chargeId"),
      ),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/tool-charges/:chargeId/approve",
    access: "employee",
    handler: (c) =>
      approveToolCharge(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "chargeId"),
      ),
  },
  {
    method: "POST",
    path: "/api/sales/orders/:id/tool-charges/:chargeId/cancel",
    access: "employee",
    handler: (c) =>
      cancelToolCharge(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "chargeId"),
      ),
  },
];
