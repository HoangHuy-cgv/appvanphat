import type { RouteObject } from "react-router";

import "./public.css";

export const routes: RouteObject[] = [
  {
    path: "production",
    lazy: () =>
      import("./views/ProductionPage.tsx").then((module) => ({
        Component: module.default,
        loader: module.productionLoader,
        action: module.productionAction,
      })),
  },
];
