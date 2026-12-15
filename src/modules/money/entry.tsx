import type { RouteObject } from "react-router";

import "./public.css";

export const routes: RouteObject[] = [
  {
    path: "money/approve",
    lazy: () =>
      import("./views/ApprovePage.tsx").then((module) => ({
        Component: module.default,
        loader: module.approveLoader,
      })),
  },
  {
    path: "money",
    lazy: () =>
      Promise.all([
        import("./views/MoneyPage.tsx"),
        import("./views/post.ts"),
      ]).then(([page, post]) => ({
        Component: page.default,
        loader: post.moneyLoader,
        action: post.moneyAction,
      })),
  },
  {
    path: "blowing",
    lazy: () =>
      Promise.all([
        import("./views/BlowingPage.tsx"),
        import("./views/post.ts"),
      ]).then(([page, post]) => ({
        Component: page.BlowingCashPage,
        loader: post.blowingLoader,
        action: post.blowingAction,
      })),
  },
  {
    path: "blowing-documents",
    lazy: () =>
      Promise.all([
        import("./views/BlowingPage.tsx"),
        import("./views/post.ts"),
      ]).then(([page, post]) => ({
        Component: page.BlowingDocumentsPage,
        loader: post.blowingLoader,
        action: post.blowingAction,
      })),
  },
];
