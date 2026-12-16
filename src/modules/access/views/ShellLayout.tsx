import { useState, useSyncExternalStore } from "react";
import {
  Form,
  Link,
  NavLink,
  Outlet,
  redirect,
  useLoaderData,
  useLocation,
  useNavigation,
} from "react-router";

import {
  apiFetch,
  notifyApiSignOut,
  isMobileViewport,
  preloadRoute,
  preloadRoutes,
  readJson,
  useIsMobile,
} from "../../platform/public.ts";
import { labelFor } from "../../../labels/index.ts";

import { ScreenIcon, SignOutIcon } from "./icons.tsx";
import { LABEL, SCREEN_LABEL } from "./labels.ts";
import { clearMeCache, readMe } from "./me-cache.ts";
import { SCREEN_PATH } from "./screens.ts";
import type { Me } from "./me.ts";
import { mobileTabsFor } from "../model/mobile-tabs.ts";

export type { Me } from "./me.ts";

function topbarTitle(pathname: string): string {
  if (pathname === "/overview") return labelFor("mobile", "overview");
  if (pathname === "/money/approve")
    return labelFor("mobile", "approve_expense");
  if (pathname === "/more") return labelFor("mobile", "more");
  if (pathname.startsWith("/blowing-documents")) return "Chứng từ";
  if (pathname.startsWith("/blowing-inventory")) return "Kho máy thổi";
  return labelFor("accounting_unit", "van_phat");
}

export type ShellLoaderData = Me & { pendingApprovalCount?: number };

const MOBILE_MEDIA_QUERY = "(max-width: 768px)";
let loaderLoadedApprovalCount = false;
let resizedApprovalCount: number | undefined;
let approvalCountInFlight = false;
const approvalListeners = new Set<() => void>();

function notifyApprovalListeners(): void {
  for (const listener of approvalListeners) listener();
}

function resetApprovalState(): void {
  loaderLoadedApprovalCount = false;
  resizedApprovalCount = undefined;
  approvalCountInFlight = false;
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function subscribeDirectorResize(onChange: () => void): () => void {
  approvalListeners.add(onChange);
  const query =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(MOBILE_MEDIA_QUERY)
      : null;
  const onMediaChange = (event: MediaQueryListEvent) => {
    if (
      !event.matches ||
      loaderLoadedApprovalCount ||
      resizedApprovalCount !== undefined ||
      approvalCountInFlight
    ) {
      return;
    }
    approvalCountInFlight = true;
    void readPendingApprovalCount()
      .then((count) => {
        if (count !== undefined) {
          resizedApprovalCount = count;
          notifyApprovalListeners();
        }
      })
      .finally(() => {
        approvalCountInFlight = false;
      });
  };
  query?.addEventListener("change", onMediaChange);
  return () => {
    approvalListeners.delete(onChange);
    query?.removeEventListener("change", onMediaChange);
  };
}

function approvalSnapshot(): number | undefined {
  return resizedApprovalCount;
}

function serverApprovalSnapshot(): number | undefined {
  return undefined;
}

async function readPendingApprovalCount(): Promise<number | undefined> {
  const response = await apiFetch("/api/money/approval-queue");
  if (!response.ok) return undefined;
  const body = await readJson<{ count?: number }>(response);
  return typeof body.count === "number" ? body.count : 0;
}

export async function shellLoader(): Promise<ShellLoaderData> {
  const me = await readMe();
  preloadRoutes(
    me.screens.flatMap((screen) => {
      const path = SCREEN_PATH[screen];
      return path === undefined ? [] : [path];
    }),
  );
  if (me.employee.role !== "director" || !isMobileViewport()) {
    resetApprovalState();
    return me;
  }
  const count = await readPendingApprovalCount();
  if (count === undefined) {
    resetApprovalState();
    return me;
  }
  loaderLoadedApprovalCount = true;
  resizedApprovalCount = undefined;
  return { ...me, pendingApprovalCount: count };
}

export async function signOutAction() {
  clearMeCache();
  resetApprovalState();
  const response = await apiFetch("/api/auth/sign-out", {
    method: "POST",
    json: {},
  });
  if (response.ok) notifyApiSignOut();
  return redirect("/sign-in");
}

export default function ShellLayout() {
  const shellData = useLoaderData<typeof shellLoader>();
  const me: Me = shellData;
  const isMobile = useIsMobile();
  const isDirector = me.employee.role === "director";
  const resizedPendingCount = useSyncExternalStore(
    isDirector ? subscribeDirectorResize : subscribeNoop,
    approvalSnapshot,
    serverApprovalSnapshot,
  );
  const pendingApprovalCount =
    shellData.pendingApprovalCount ?? resizedPendingCount ?? 0;
  const { pathname } = useLocation();
  const navigation = useNavigation();
  const [navOpen, setNavOpen] = useState(false);
  const currentScreen = me.screens.find((screen) => {
    const path = SCREEN_PATH[screen];
    return (
      path !== undefined &&
      (pathname === path || pathname.startsWith(`${path}/`))
    );
  });
  const title =
    pathname === "/overview"
      ? labelFor("mobile", "overview")
      : pathname === "/money/approve"
        ? labelFor("mobile", "approve_expense")
        : pathname === "/more"
          ? labelFor("mobile", "more")
          : currentScreen === undefined
            ? topbarTitle(pathname)
            : SCREEN_LABEL[currentScreen];
  return (
    <div
      className="shell"
      onPointerOver={(event) => {
        const link =
          event.target instanceof Element ? event.target.closest("a") : null;
        if (
          link instanceof HTMLAnchorElement &&
          link.origin === window.location.origin
        )
          preloadRoute(link.pathname);
      }}
      onFocus={(event) => {
        const link = event.target;
        if (
          link instanceof HTMLAnchorElement &&
          link.origin === window.location.origin
        )
          preloadRoute(link.pathname);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setNavOpen(false);
      }}
    >
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Bỏ qua tới nội dung
      </a>
      <header className="shell__topbar">
        <button
          type="button"
          className="shell__nav-toggle"
          data-testid="shell-nav-toggle"
          aria-expanded={navOpen}
          aria-controls="shell-nav"
          aria-label={navOpen ? "Đóng menu" : "Mở menu"}
          onClick={() => setNavOpen((open) => !open)}
        >
          <span className="shell__nav-toggle-bars" aria-hidden />
        </button>
        <span className="shell__topbar-wordmark">
          {labelFor("accounting_unit", "van_phat")}
        </span>
        <span className="shell__topbar-title" data-testid="shell-page-title">
          {title}
        </span>
      </header>
      {navOpen ? (
        <button
          type="button"
          className="shell__backdrop"
          data-testid="shell-nav-backdrop"
          aria-label="Đóng menu"
          onClick={() => setNavOpen(false)}
        />
      ) : null}
      <aside
        id="shell-nav"
        className={navOpen ? "sidebar sidebar--open" : "sidebar"}
      >
        <div className="sidebar__top">
          <Link className="sidebar__brand" to="/">
            <img
              className="sidebar__mark"
              src="/brand/logo-vanphat-mark.svg"
              alt=""
              aria-hidden
            />
            <span className="sidebar__wordmark">
              {labelFor("accounting_unit", "van_phat")}
            </span>
          </Link>
          <nav className="nav" onClick={() => setNavOpen(false)}>
            {me.screens.map((screen) => {
              const path = SCREEN_PATH[screen];
              if (path === undefined) return null;
              if (screen === "blowing") {
                return (
                  <div key="blowing-group" className="nav__group">
                    <div className="nav__sep" aria-hidden />
                    <div className="nav__heading">
                      {labelFor("accounting_unit", "blowing_machine")}
                    </div>
                    <NavLink
                      to="/blowing"
                      end
                      className={({ isActive }) =>
                        isActive
                          ? "nav__item nav__item--blowing nav__item--active"
                          : "nav__item nav__item--blowing"
                      }
                      data-screen="blowing"
                    >
                      <span className="nav__icon">
                        <ScreenIcon screen="money" />
                      </span>
                      <span className="nav__label">
                        {labelFor("money", "cashbook")}
                      </span>
                    </NavLink>
                    <NavLink
                      to="/blowing-documents"
                      className={({ isActive }) =>
                        isActive
                          ? "nav__item nav__item--blowing nav__item--active"
                          : "nav__item nav__item--blowing"
                      }
                      data-screen="blowing-documents"
                      data-testid="nav-blowing-documents"
                    >
                      <span className="nav__icon">
                        <ScreenIcon screen="quotations" />
                      </span>
                      <span className="nav__label">Chứng từ</span>
                    </NavLink>
                    {me.screens.includes("inventory") ? (
                      <NavLink
                        to="/blowing-inventory"
                        className={({ isActive }) =>
                          isActive
                            ? "nav__item nav__item--blowing nav__item--active"
                            : "nav__item nav__item--blowing"
                        }
                        data-screen="blowing-inventory"
                        data-testid="nav-blowing-inventory"
                      >
                        <span className="nav__icon">
                          <ScreenIcon screen="inventory" />
                        </span>
                        <span className="nav__label">Kho máy thổi</span>
                      </NavLink>
                    ) : null}
                  </div>
                );
              }
              return (
                <NavLink
                  key={screen}
                  to={path}
                  className={({ isActive }) =>
                    isActive ? "nav__item nav__item--active" : "nav__item"
                  }
                  data-screen={screen}
                >
                  <span className="nav__icon">
                    <ScreenIcon screen={screen} />
                  </span>
                  <span className="nav__label">{SCREEN_LABEL[screen]}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
        <div className="sidebar__footer">
          <span className="sidebar__name">{me.employee.name}</span>
          <Form method="post" action="/">
            <button
              className="sidebar__sign-out"
              type="submit"
              aria-label={LABEL.sign_out}
              title={LABEL.sign_out}
            >
              <SignOutIcon />
            </button>
          </Form>
        </div>
      </aside>
      {navigation.state !== "idle" ? (
        <div className="shell__progress" aria-hidden="true" />
      ) : null}
      <main id="main-content" tabIndex={-1} className="shell__main">
        <Outlet context={me} />
      </main>
      {isMobile ? (
        <MobileBottomNav me={me} pendingApprovalCount={pendingApprovalCount} />
      ) : null}
    </div>
  );
}

function MobileBottomNav({
  me,
  pendingApprovalCount,
}: {
  me: Me;
  pendingApprovalCount: number;
}) {
  const tabs = mobileTabsFor(me.employee.role, me.screens);
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? "mobile-bottom-nav__link is-active" : "mobile-bottom-nav__link";
  return (
    <nav
      className="mobile-bottom-nav"
      aria-label={labelFor("mobile", "nav_label")}
      data-testid="mobile-bottom-nav"
    >
      {tabs.map((tab) => {
        if (tab === "overview") {
          return (
            <NavLink
              key={tab}
              to="/overview"
              end
              className={linkClass}
              data-testid="mobile-nav-overview"
            >
              <span>{labelFor("mobile", "overview")}</span>
            </NavLink>
          );
        }
        if (tab === "approve") {
          return (
            <NavLink
              key={tab}
              to="/money/approve"
              end
              className={linkClass}
              data-testid="mobile-nav-approve"
            >
              <span>{labelFor("mobile", "approve_expense")}</span>
              {pendingApprovalCount > 0 ? (
                <span
                  className="mobile-bottom-nav__badge"
                  data-testid="mobile-nav-approve-count"
                >
                  {pendingApprovalCount}
                </span>
              ) : null}
            </NavLink>
          );
        }
        if (tab === "production") {
          return (
            <NavLink
              key={tab}
              to="/production"
              end
              className={linkClass}
              data-testid="mobile-nav-production"
            >
              <span>{labelFor("screen", "production")}</span>
            </NavLink>
          );
        }
        return (
          <NavLink
            key={tab}
            to="/more"
            end
            className={linkClass}
            data-testid="mobile-nav-more"
          >
            <span>{labelFor("mobile", "more")}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
