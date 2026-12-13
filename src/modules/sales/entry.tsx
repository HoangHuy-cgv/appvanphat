import type { RouteObject } from "react-router";

import { isRecord } from "../platform/public.ts";

import "./public.css";

function isOfflineResult(value: unknown): boolean {
  return isRecord(value) && value.error === "offline";
}

export const routes: RouteObject[] = [
  {
    path: "quotations",
    shouldRevalidate: ({ actionResult, defaultShouldRevalidate }) =>
      isOfflineResult(actionResult) ? false : defaultShouldRevalidate,
    lazy: () =>
      import("./views/QuotationPage.tsx").then((module) => ({
        Component: module.default,
        loader: module.quotationLoader,
        action: module.quotationAction,
      })),
  },
  {
    path: "sales",
    shouldRevalidate: ({ actionResult, defaultShouldRevalidate }) =>
      isOfflineResult(actionResult) ? false : defaultShouldRevalidate,
    lazy: () =>
      import("./views/SalesPage.tsx").then((module) => ({
        Component: module.default,
        loader: module.salesLoader,
        action: module.salesAction,
      })),
  },
];
