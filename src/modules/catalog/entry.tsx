import type { RouteObject } from "react-router";

import "./public.css";

export const routes: RouteObject[] = [
  {
    path: "catalog",
    lazy: () =>
      import("./views/CatalogPage.tsx").then((module) => ({
        Component: module.default,
        loader: module.catalogLoader,
        action: module.catalogAction,
      })),
  },
];
