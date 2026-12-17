import { passwordGuard } from "../access/public.ts";
import type { ApiGateEntry, ApiRoute } from "../platform/public.ts";
import { routeParam } from "../platform/public.ts";
import { adjustStock } from "./service/adjust.ts";
import { stockBalance } from "./service/balances.ts";
import {
  listBlowingOutputs,
  recordBlowingOutput,
} from "./service/blowing-output.ts";
import {
  cancelDelivery,
  confirmDelivery,
  createDelivery,
  listDeliveries,
  replaceDeliveryPhoto,
} from "./service/deliveries.ts";
import { stockCard } from "./service/stock-card.ts";
import {
  cancelScrapSale,
  createScrapSale,
  listScrapSales,
} from "./service/scrap-sales.ts";
import { inventoryScreen } from "./service/screen.ts";
import { slitFilmRoll } from "./service/slit.ts";
import { readDeliveryPhoto, uploadDeliveryPhoto } from "./service/uploads.ts";

export const gates: ApiGateEntry[] = [
  { path: "/api/inventory/*", handler: passwordGuard },
];

export const routes: ApiRoute[] = [
  {
    method: "GET",
    path: "/api/inventory/stock-balance",
    access: "employee",
    handler: (c) => stockBalance(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/inventory/screen",
    access: "employee",
    handler: (c) => inventoryScreen(c.env, c.req.raw, "van_phat"),
  },
  {
    method: "GET",
    path: "/api/inventory/blowing-screen",
    access: "employee",
    handler: (c) => inventoryScreen(c.env, c.req.raw, "blowing_machine"),
  },
  {
    method: "GET",
    path: "/api/inventory/stock-card/:itemId",
    access: "employee",
    handler: (c) => stockCard(c.env, c.req.raw, routeParam(c, "itemId")),
  },
  {
    method: "POST",
    path: "/api/inventory/adjust",
    access: "employee",
    handler: (c) => adjustStock(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/inventory/slit",
    access: "employee",
    handler: (c) => slitFilmRoll(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/inventory/scrap-sales",
    access: "employee",
    handler: (c) => createScrapSale(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/inventory/scrap-sales",
    access: "employee",
    handler: (c) => listScrapSales(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/inventory/scrap-sales/:id/cancel",
    access: "employee",
    handler: (c) => cancelScrapSale(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/inventory/blowing-output",
    access: "employee",
    handler: (c) => recordBlowingOutput(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/inventory/blowing-output",
    access: "employee",
    handler: (c) => listBlowingOutputs(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/inventory/deliveries",
    access: "employee",
    handler: (c) => listDeliveries(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/inventory/deliveries",
    access: "employee",
    handler: (c) => createDelivery(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/inventory/deliveries/:id/photo",
    access: "employee",
    handler: (c) => replaceDeliveryPhoto(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/inventory/deliveries/:id/confirm",
    access: "employee",
    handler: (c) => confirmDelivery(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/inventory/deliveries/:id/cancel",
    access: "employee",
    handler: (c) => cancelDelivery(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/inventory/uploads/delivery-photo",
    access: "employee",
    handler: (c) => uploadDeliveryPhoto(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/inventory/photos/:key",
    access: "employee",
    handler: (c) => readDeliveryPhoto(c.env, c.req.raw, routeParam(c, "key")),
  },
];
