import { passwordGuard } from "../access/public.ts";
import type { ApiGateEntry, ApiRoute } from "../platform/public.ts";
import { routeParam } from "../platform/public.ts";
import { purchaseBoard, purchaseScreen } from "./service/board.ts";
import {
  cancelPurchaseOrder,
  closePurchaseOrder,
  createPurchaseOrder,
  editPurchaseOrder,
  getPurchaseOrder,
  togglePurchaseOrderInvoiced,
} from "./service/orders.ts";
import {
  cancelPrintJob,
  createPrintJob,
  getPrintJob,
  returnPrintJob,
  sendPrintJob,
  togglePrintJobInvoiced,
} from "./service/print-jobs.ts";
import {
  cancelReceipt,
  createReceipt,
  createSupplierReturn,
  postReceipt,
} from "./service/receipts.ts";
import { readReturnPhoto, uploadReturnPhoto } from "./service/uploads.ts";

export const gates: ApiGateEntry[] = [
  { path: "/api/purchase/*", handler: passwordGuard },
];

export const routes: ApiRoute[] = [
  {
    method: "GET",
    path: "/api/purchase/board",
    access: "employee",
    handler: (c) => purchaseBoard(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/purchase/screen",
    access: "employee",
    handler: (c) => purchaseScreen(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/purchase/orders",
    access: "employee",
    handler: (c) => createPurchaseOrder(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/purchase/orders/:id",
    access: "employee",
    handler: (c) => getPurchaseOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "PATCH",
    path: "/api/purchase/orders/:id",
    access: "employee",
    handler: (c) => editPurchaseOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/orders/:id/close-short",
    access: "employee",
    handler: (c) => closePurchaseOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/orders/:id/cancel",
    access: "employee",
    handler: (c) => cancelPurchaseOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/orders/:id/invoiced",
    access: "employee",
    handler: (c) =>
      togglePurchaseOrderInvoiced(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/orders/:id/receipts",
    access: "employee",
    handler: (c) => createReceipt(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/receipts/:id/return",
    access: "employee",
    handler: (c) => createSupplierReturn(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/receipts/:id/post",
    access: "employee",
    handler: (c) => postReceipt(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/receipts/:id/cancel",
    access: "employee",
    handler: (c) => cancelReceipt(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/print-jobs",
    access: "employee",
    handler: (c) => createPrintJob(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/purchase/print-jobs/:id",
    access: "employee",
    handler: (c) => getPrintJob(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/print-jobs/:id/send",
    access: "employee",
    handler: (c) => sendPrintJob(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/print-jobs/:id/return",
    access: "employee",
    handler: (c) => returnPrintJob(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/print-jobs/:id/cancel",
    access: "employee",
    handler: (c) => cancelPrintJob(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/print-jobs/:id/invoiced",
    access: "employee",
    handler: (c) =>
      togglePrintJobInvoiced(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/purchase/uploads/return-photo",
    access: "employee",
    handler: (c) => uploadReturnPhoto(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/purchase/photos/:key",
    access: "employee",
    handler: (c) => readReturnPhoto(c.env, c.req.raw, routeParam(c, "key")),
  },
];
