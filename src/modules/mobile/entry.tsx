import type { RouteObject } from "react-router";

import "./public.css";

export const routes: RouteObject[] = [
  {
    path: "overview",
    lazy: () =>
      import("./views/MobileOverview.tsx").then((module) => ({
        Component: module.default,
        loader: module.overviewLoader,
      })),
  },
  {
    path: "more",
    lazy: () =>
      import("./views/MobileMore.tsx").then((module) => ({
        Component: module.default,
      })),
  },
];
