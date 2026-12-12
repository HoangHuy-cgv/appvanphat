import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  type RouteObject,
} from "react-router";

import {
  ErrorBoundary,
  RouteErrorElement,
} from "../src/modules/platform/public.ts";

import "../src/modules/platform/public.css";

type ShellRoute = {
  Component: NonNullable<RouteObject["Component"]>;
  loader?: RouteObject["loader"];
  action?: RouteObject["action"];
};

type ScreenModule = {
  publicRoutes?: RouteObject[];
  shell?: ShellRoute;
  routes?: RouteObject[];
};

const entryLoaders = Object.entries(
  import.meta.glob<ScreenModule>("../src/modules/*/entry.tsx"),
).sort(([left], [right]) => left.localeCompare(right));

const modules = await Promise.all(entryLoaders.map(([, load]) => load()));

const shell = modules.find((module) => module.shell !== undefined)?.shell;
if (shell === undefined) throw new Error("no module owns the shell route");

function RouteHydrateFallback() {
  return null;
}

const router = createBrowserRouter([
  ...modules
    .flatMap((module) => module.publicRoutes ?? [])
    .map((route) => ({ ...route, errorElement: <RouteErrorElement /> })),
  {
    path: "/",
    Component: shell.Component,
    errorElement: <RouteErrorElement />,
    ...(shell.loader === undefined ? {} : { loader: shell.loader }),
    ...(shell.action === undefined ? {} : { action: shell.action }),
    shouldRevalidate: ({ actionResult, defaultShouldRevalidate }) =>
      (actionResult as { error?: string } | null)?.error === "offline"
        ? false
        : defaultShouldRevalidate,
    HydrateFallback: RouteHydrateFallback,
    children: modules.flatMap((module) => module.routes ?? []),
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>
  </StrictMode>,
);
