import { afterEach, describe, expect, it, vi } from "vitest";

import { quotationLoader } from "./quotation-loader.ts";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["quotations"],
  actions: [],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(handler: (path: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const path = new URL(String(input), "http://localhost:5173").pathname;
    calls.push(path);
    return handler(path);
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("quotationLoader", () => {
  it("fires the single quotations screen request in parallel with me", async () => {
    const screen = {
      offcutHints: {},
      quotations: [{ id: "quote-1" }],
      customers: [{ id: "customer-1" }],
      products: [{ id: "product-1" }],
    };
    let releaseMe!: () => void;
    const meGate = new Promise<void>((resolve) => {
      releaseMe = resolve;
    });
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      calls.push(path);
      if (path === "/api/access/me") {
        await meGate;
        return json(me);
      }
      if (path === "/api/sales/quotations/screen") return json(screen);
      return json({ error: "unexpected" }, 500);
    });

    const pending = quotationLoader();
    await Promise.resolve();
    const callsBeforeMe = [...calls];
    releaseMe();
    const result = await pending;
    expect(callsBeforeMe).toContain("/api/sales/quotations/screen");
    expect(result).toEqual({
      allowed: true,
      actions: [],
      offcutHints: {},
      quotations: screen.quotations,
      customers: screen.customers,
      products: screen.products,
    });
    expect(
      calls.filter((path) => path === "/api/sales/quotations/screen"),
    ).toHaveLength(1);
    expect(
      calls.filter(
        (path) =>
          path === "/api/sales/quotations" || path === "/api/sales/options",
      ),
    ).toEqual([]);
  });

  it("redirects to /sign-in on 401", async () => {
    stubFetch((path) => {
      if (path === "/api/access/me") return json(me);
      return json({ error: "unauthorized" }, 401);
    });

    const result = await quotationLoader();
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect((result as Response).headers.get("location")).toBe("/sign-in");
  });

  it("returns { allowed: false } on 403", async () => {
    stubFetch((path) => {
      if (path === "/api/access/me") return json(me);
      return json({ error: "no_permission" }, 403);
    });

    await expect(quotationLoader()).resolves.toEqual({ allowed: false });
  });

  it("returns { allowed: false } when me lacks the quotations screen", async () => {
    stubFetch((path) => {
      if (path === "/api/access/me") {
        return json({ ...me, screens: ["sales"] });
      }
      return json({
        offcutHints: {},
        quotations: [],
        customers: [],
        products: [],
      });
    });

    await expect(quotationLoader()).resolves.toEqual({ allowed: false });
  });

  it("rejects non-OK responses with their status", async () => {
    stubFetch((path) => {
      if (path === "/api/access/me") return json(me);
      return json({ error: "boom" }, 500);
    });

    await expect(quotationLoader()).rejects.toMatchObject({ status: 500 });
  });
});
