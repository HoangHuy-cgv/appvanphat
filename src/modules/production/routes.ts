import { slitFilmRoll, slitSources } from "../inventory/public.ts";
import { readWorkOrderRow } from "./service/store.ts";
import { passwordGuard } from "../access/public.ts";
import type { ApiGateEntry, ApiRoute } from "../platform/public.ts";
import { routeParam } from "../platform/public.ts";
import { productionBoard, productionScreen } from "./service/board.ts";
import {
  approveWorkOrder,
  cancelWorkOrder,
  closeWorkOrder,
  createWorkOrder,
  editWorkOrder,
  getWorkOrder,
  issueMaterial,
  updateMaterialPrep,
} from "./service/orders.ts";
import {
  addStageOutput,
  claimWorkOrder,
  completeStage,
  correctStageOutput,
  pauseWorkOrder,
  reportStage,
  resumeWorkOrder,
  setPriority,
} from "./service/stages.ts";

export const gates: ApiGateEntry[] = [
  { path: "/api/production/*", handler: passwordGuard },
];

export const routes: ApiRoute[] = [
  {
    method: "GET",
    path: "/api/production/slit/sources",
    access: "employee",
    handler: (c) => slitSources(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/production/slit",
    access: "employee",
    handler: (c) =>
      slitFilmRoll(c.env, c.req.raw, new Date(), async (id) => {
        const order = await readWorkOrderRow(c.env, id);
        return order && order.state !== "cancel" && order.state !== "done"
          ? order.code
          : null;
      }),
  },
  {
    method: "GET",
    path: "/api/production/board",
    access: "employee",
    handler: (c) => productionBoard(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/production/screen",
    access: "employee",
    handler: (c) => productionScreen(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/production/orders",
    access: "employee",
    handler: (c) => createWorkOrder(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/production/orders/:id",
    access: "employee",
    handler: (c) => getWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "PATCH",
    path: "/api/production/orders/:id/material-prep/:track",
    access: "employee",
    handler: (c) =>
      updateMaterialPrep(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "track"),
      ),
  },
  {
    method: "PATCH",
    path: "/api/production/orders/:id",
    access: "employee",
    handler: (c) => editWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/approve",
    access: "employee",
    handler: (c) => approveWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/issues",
    access: "employee",
    handler: (c) => issueMaterial(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/close",
    access: "employee",
    handler: (c) => closeWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/cancel",
    access: "employee",
    handler: (c) => cancelWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/stages/:stage/output",
    access: "employee",
    handler: (c) =>
      addStageOutput(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "stage"),
      ),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/stages/:stage/correct",
    access: "employee",
    handler: (c) =>
      correctStageOutput(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "stage"),
      ),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/stages/:stage/complete",
    access: "employee",
    handler: (c) =>
      completeStage(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "stage"),
      ),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/stages/:stage/report",
    access: "employee",
    handler: (c) =>
      reportStage(
        c.env,
        c.req.raw,
        routeParam(c, "id"),
        routeParam(c, "stage"),
      ),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/claim",
    access: "employee",
    handler: (c) => claimWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/priority",
    access: "employee",
    handler: (c) => setPriority(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/pause",
    access: "employee",
    handler: (c) => pauseWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/production/orders/:id/resume",
    access: "employee",
    handler: (c) => resumeWorkOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
];
