import { useState } from "react";
import {
  Form,
  Link,
  NavLink,
  Outlet,
  redirect,
  useLoaderData,
} from "react-router";

import { apiFetch, readJson } from "../../platform/public.ts";
import { labelFor } from "../../../labels/index.ts";

import { ScreenIcon, SignOutIcon } from "./icons.tsx";
import { LABEL, SCREEN_LABEL } from "./labels.ts";
import { SCREEN_PATH } from "./screens.ts";

import type { Me } from "./me.ts";

export type { Me } from "./me.ts";

export async function shellLoader() {
  const response = await apiFetch("/api/access/me");
  if (response.status === 401) throw redirect("/sign-in");
  if (response.status === 409) throw redirect("/change-password");
  if (!response.ok) throw new Response(null, { status: response.status });
  return readJson<Me>(response);
}

export async function signOutAction() {
  await apiFetch("/api/auth/sign-out", {
    method: "POST",
    json: {},
  });
  return redirect("/sign-in");
}

export default function ShellLayout() {
  const me = useLoaderData<typeof shellLoader>();
  const [navOpen, setNavOpen] = useState(false);
  return (
    <div
      className="shell"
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
      <main id="main-content" tabIndex={-1} className="shell__main">
        <Outlet context={me} />
      </main>
    </div>
  );
}
