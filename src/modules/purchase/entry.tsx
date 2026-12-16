import type { RouteObject } from "react-router";

import "./public.css";

export const routes: RouteObject[] = [
  {
    path: "purchase",
    lazy: () =>
      import("./views/PurchasePage.tsx").then((module) => ({
        Component: module.default,
        loader: module.purchaseLoader,
        action: module.purchaseAction,
      })),
  },
];
