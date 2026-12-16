import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  type RouteObject,
} from "react-router";

import {
  cacheScreenLoader,
  clearScreenCache,
  watchApiAuth,
  ErrorBoundary,
  RouteErrorElement,
  registerScreenPreloader,
  registerRoutePreloader,
  shellShouldRevalidate,
  loadPrintProfileOnce,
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

void loadPrintProfileOnce();

const modules = await Promise.all(entryLoaders.map(([, load]) => load()));

const shell = modules.find((module) => module.shell !== undefined)?.shell;
if (shell === undefined) throw new Error("no module owns the shell route");

const cacheable = new Set([
  "sales",
  "quotations",
  "purchase",
  "production",
  "inventory",
  "money",
  "overview",
]);
const screenRoutes = modules
  .flatMap((module) => module.routes ?? [])
  .map((route) => {
    const { lazy, path } = route;
    if (
      typeof lazy !== "function" ||
      path === undefined ||
      !cacheable.has(path)
    )
      return route;
    return {
      ...route,
      lazy: async () => {
        const loaded = await lazy();
        if (typeof loaded.loader !== "function") return loaded;
        return {
          ...loaded,
          loader: cacheScreenLoader(loaded.loader, refreshScreen),
        };
      },
    } satisfies RouteObject;
  });

function refreshScreen(url: URL, denied = false): void {
  const refreshWhenIdle = () => {
    const { location, navigation } = router.state;
    if (navigation.state !== "idle") return false;
    if (location.pathname === url.pathname && location.search === url.search) {
      if (denied) window.location.reload();
      else void router.revalidate();
    }
    return true;
  };
  if (refreshWhenIdle()) return;
  const unsubscribe = router.subscribe(() => {
    if (router.state.navigation.state !== "idle") return;
    unsubscribe();
    refreshWhenIdle();
  });
}
for (const route of screenRoutes) {
  const { path, lazy } = route;
  if (path !== undefined && typeof lazy === "function") {
    registerRoutePreloader("/" + path, () => lazy());
  }
}
const defaultScreenRoute = screenRoutes.find((route) => route.path === "sales");
if (
  defaultScreenRoute !== undefined &&
  typeof defaultScreenRoute.lazy === "function"
) {
  const loadDefaultScreen = defaultScreenRoute.lazy;
  registerScreenPreloader(() => loadDefaultScreen());
}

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
    shouldRevalidate: shellShouldRevalidate,
    HydrateFallback: RouteHydrateFallback,
    children: screenRoutes,
  },
]);

watchApiAuth((change) => {
  clearScreenCache();
  if (window.location.pathname === "/sign-in") return;
  if (change === "signed-in") window.location.reload();
  else window.location.replace("/sign-in");
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>
  </StrictMode>,
);
