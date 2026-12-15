import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch, registerScreenPreloader } from "../../platform/public.ts";
import { changePasswordAction } from "./ChangePasswordPage.tsx";
import { homeLoader } from "./HomePage.tsx";
import type { Me } from "./me.ts";
import { clearMeCache, readMe } from "./me-cache.ts";
import { readScreenMe } from "./screen-access.ts";
import { shellLoader, signOutAction } from "./ShellLayout.tsx";
import { signInAction, signInLoader } from "./SignInPage.tsx";

const me: Me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["sales", "catalog"],
  actions: [],
};

function stubFetch(handler: (request: Request) => Response) {
  const calls: Request[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(
        new URL(String(input), "http://localhost:5173").href,
        init,
      );
      calls.push(request);
      return handler(request);
    },
  );
  return calls;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function pathOf(call: Request): string {
  return new URL(call.url).pathname;
}

beforeEach(() => {
  clearMeCache();
});

afterEach(() => {
  clearMeCache();
  vi.unstubAllGlobals();
});

describe("me cache", () => {
  it("shares one /api/access/me request across shell and screen loaders", async () => {
    const calls = stubFetch(() => json(me));
    const [shell, sales, catalog] = await Promise.all([
      shellLoader(),
      readScreenMe("sales"),
      readScreenMe("catalog"),
    ]);
    expect(shell).toEqual(me);
    expect(sales).toEqual(me);
    expect(catalog).toEqual(me);
    expect(calls).toHaveLength(1);
    expect(pathOf(calls[0]!)).toBe("/api/access/me");

    await expect(readMe()).resolves.toEqual(me);
    await expect(shellLoader()).resolves.toEqual(me);
    expect(calls).toHaveLength(1);
  });

  it("refetches after another API request answers 401 or 409", async () => {
    let mode: "ok" | "401" | "409" = "ok";
    const calls = stubFetch((request) => {
      const path = pathOf(request);
      if (path === "/api/access/me") {
        if (mode === "401") return json({ error: "unauthorized" }, 401);
        if (mode === "409") return json({ error: "must_change_password" }, 409);
        return json(me);
      }
      return json(
        { error: mode === "409" ? "must_change_password" : "unauthorized" },
        mode === "409" ? 409 : 401,
      );
    });

    await expect(shellLoader()).resolves.toEqual(me);
    mode = "401";
    await apiFetch("/api/other");
    const unauthorized = await shellLoader().catch((error: unknown) => error);
    expect(unauthorized).toBeInstanceOf(Response);
    expect((unauthorized as Response).headers.get("location")).toBe("/sign-in");

    mode = "ok";
    await expect(shellLoader()).resolves.toEqual(me);
    mode = "409";
    await apiFetch("/api/other");
    const mustChange = await shellLoader().catch((error: unknown) => error);
    expect(mustChange).toBeInstanceOf(Response);
    expect((mustChange as Response).headers.get("location")).toBe(
      "/change-password",
    );
    expect(
      calls.filter((call) => pathOf(call) === "/api/access/me"),
    ).toHaveLength(4);
  });

  it("clears on sign-in, sign-out, and password-change actions", async () => {
    const calls = stubFetch((request) => {
      const path = pathOf(request);
      if (path === "/api/access/me") return json(me);
      if (path === "/api/auth/sign-out") return json({ success: true });
      if (path === "/api/auth/sign-in/phone-number") return json({});
      return json({ status: true });
    });
    const meCalls = () =>
      calls.filter((call) => pathOf(call) === "/api/access/me").length;

    await shellLoader();
    expect(meCalls()).toBe(1);

    await signOutAction();
    await shellLoader();
    expect(meCalls()).toBe(2);

    const signInForm = new FormData();
    signInForm.set("phoneNumber", "0901000003");
    signInForm.set("password", "VanPhat!2026");
    await signInAction({
      request: new Request("http://localhost:5173/sign-in", {
        method: "POST",
        body: signInForm,
      }),
      params: {},
      context: {},
    } as never);
    await shellLoader();
    expect(meCalls()).toBe(3);

    const passwordForm = new FormData();
    passwordForm.set("currentPassword", "VanPhat!2026");
    passwordForm.set("newPassword", "VanPhat!2026-doi");
    passwordForm.set("confirmPassword", "VanPhat!2026-doi");
    await changePasswordAction({
      request: new Request("http://localhost:5173/change-password", {
        method: "POST",
        body: passwordForm,
      }),
      params: {},
      context: {},
    } as never);
    await shellLoader();
    expect(meCalls()).toBe(4);
  });
});

describe("home loader", () => {
  it("redirects to sales inside the loader when the role holds it", async () => {
    const calls = stubFetch(() => json(me));
    const thrown = await homeLoader().catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get("location")).toBe("/sales");
    expect(calls).toHaveLength(1);
  });

  it("redirects to the first mapped screen in me.screens otherwise", async () => {
    stubFetch(() => json({ ...me, screens: ["inventory", "catalog"] }));
    const thrown = await homeLoader().catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get("location")).toBe("/inventory");
  });

  it("keeps the HomePage fallback when no screen maps to a path", async () => {
    const calls = stubFetch(() => json({ ...me, screens: [] }));
    await expect(homeLoader()).resolves.toBeNull();
    expect(calls).toHaveLength(1);
  });
});

describe("default screen preload", () => {
  it("starts during the sign-in loader and action", async () => {
    let preloaded = 0;
    registerScreenPreloader(async () => {
      preloaded += 1;
    });
    signInLoader();
    expect(preloaded).toBe(1);

    registerScreenPreloader(async () => {
      preloaded += 1;
    });
    stubFetch(() => json({}));
    const form = new FormData();
    form.set("phoneNumber", "0901000003");
    form.set("password", "VanPhat!2026");
    await signInAction({
      request: new Request("http://localhost:5173/sign-in", {
        method: "POST",
        body: form,
      }),
      params: {},
      context: {},
    } as never);
    expect(preloaded).toBe(2);
  });
});
