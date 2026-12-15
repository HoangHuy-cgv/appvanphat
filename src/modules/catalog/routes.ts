import { passwordGuard } from "../access/public.ts";
import type { ApiGateEntry, ApiRoute } from "../platform/public.ts";
import { routeParam } from "../platform/public.ts";
import {
  createMaterialMaster,
  deactivateMaterialMaster,
  listMaterialMaster,
  materialHistory,
  updateMaterialMaster,
} from "./service/material.ts";
import {
  createPartnerMaster,
  deactivatePartnerMaster,
  listPartnerMaster,
  partnerHistory,
  updatePartnerMaster,
} from "./service/partners.ts";
import {
  createPrintToolMaster,
  listPrintToolMaster,
  postPrintToolStock,
  printToolHistory,
  updatePrintToolMaster,
} from "./service/print-tool.ts";
import {
  createProductMaster,
  deactivateProductMaster,
  listProductBom,
  listProductMaster,
  productHistory,
  saveProductBom,
  updateProductMaster,
} from "./service/products.ts";
import { catalogScreen } from "./service/catalog-screen.ts";

export const gates: ApiGateEntry[] = [
  { path: "/api/catalog/*", handler: passwordGuard },
];

export const routes: ApiRoute[] = [
  {
    method: "GET",
    path: "/api/catalog/screen",
    access: "employee",
    handler: (c) => catalogScreen(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/catalog/partners",
    access: "employee",
    handler: (c) => listPartnerMaster(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/catalog/partners",
    access: "employee",
    handler: (c) => createPartnerMaster(c.env, c.req.raw),
  },
  {
    method: "PATCH",
    path: "/api/catalog/partners/:id",
    access: "employee",
    handler: (c) => updatePartnerMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/catalog/partners/:id/deactivate",
    access: "employee",
    handler: (c) =>
      deactivatePartnerMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/catalog/partners/:id/history",
    access: "employee",
    handler: (c) => partnerHistory(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/catalog/materials",
    access: "employee",
    handler: (c) => listMaterialMaster(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/catalog/materials",
    access: "employee",
    handler: (c) => createMaterialMaster(c.env, c.req.raw),
  },
  {
    method: "PATCH",
    path: "/api/catalog/materials/:id",
    access: "employee",
    handler: (c) => updateMaterialMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/catalog/materials/:id/deactivate",
    access: "employee",
    handler: (c) =>
      deactivateMaterialMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/catalog/materials/:id/history",
    access: "employee",
    handler: (c) => materialHistory(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/catalog/products",
    access: "employee",
    handler: (c) => listProductMaster(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/catalog/products",
    access: "employee",
    handler: (c) => createProductMaster(c.env, c.req.raw),
  },
  {
    method: "PATCH",
    path: "/api/catalog/products/:id",
    access: "employee",
    handler: (c) => updateProductMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/catalog/products/:id/deactivate",
    access: "employee",
    handler: (c) =>
      deactivateProductMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/catalog/products/:id/history",
    access: "employee",
    handler: (c) => productHistory(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/catalog/products/:id/bom",
    access: "employee",
    handler: (c) => listProductBom(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/catalog/products/:id/bom",
    access: "employee",
    handler: (c) => saveProductBom(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/catalog/print-tools",
    access: "employee",
    handler: (c) => listPrintToolMaster(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/catalog/print-tools",
    access: "employee",
    handler: (c) => createPrintToolMaster(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/catalog/print-tools/:id/history",
    access: "employee",
    handler: (c) => printToolHistory(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/catalog/print-tools/stock",
    access: "employee",
    handler: (c) => postPrintToolStock(c.env, c.req.raw),
  },
  {
    method: "PATCH",
    path: "/api/catalog/print-tools/:id",
    access: "employee",
    handler: (c) =>
      updatePrintToolMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
];
