import { afterEach, describe, expect, it, vi } from "vitest";

import { salesLoader } from "./sales-loader.ts";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["sales"],
  actions: [],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(handler: (path: string) => Response) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const path = new URL(String(input), "http://localhost:5173").pathname;
    calls.push(path);
    if (path === "/api/access/me") return json(me);
    return handler(path);
  });
  return calls;
}

function callLoader(url: string) {
  return salesLoader({
    request: new Request(`http://localhost:5173${url}`),
    params: {},
    context: {},
  } as never);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("salesLoader", () => {
  it("loads the whole sales screen with one GET /api/sales/screen request", async () => {
    const screen = {
      orders: [{ id: "order-1" }],
      customers: [{ id: "customer-1" }],
      products: [{ id: "product-1" }],
    };
    const calls = stubFetch((path) => {
      if (path === "/api/sales/screen") return json(screen);
      return json({ error: "unexpected" }, 500);
    });

    const result = await callLoader("/sales");
    expect(result).toEqual({
      allowed: true,
      role: "director",
      actions: [],
      orders: screen.orders,
      customers: screen.customers,
      products: screen.products,
      initialOrderId: null,
      initialWorkspace: null,
      initialHistory: null,
    });
    expect(calls.filter((path) => path === "/api/sales/screen")).toHaveLength(
      1,
    );
    expect(
      calls.filter(
        (path) => path === "/api/sales/orders" || path === "/api/sales/options",
      ),
    ).toEqual([]);
  });

  it("starts the me and screen requests in parallel on a cold navigation", async () => {
    const pending = new Map<string, (response: Response) => void>();
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      return new Promise<Response>((resolve) => {
        pending.set(path, resolve);
      });
    });

    const loading = callLoader("/sales");
    await vi.waitFor(() => {
      expect(pending.has("/api/access/me")).toBe(true);
      expect(pending.has("/api/sales/screen")).toBe(true);
    });
    pending.get("/api/access/me")!(json(me));
    pending.get("/api/sales/screen")!(
      json({ orders: [], customers: [], products: [] }),
    );
    await expect(loading).resolves.toMatchObject({ allowed: true });
  });

  it("redirects to /sign-in on 401", async () => {
    stubFetch(() => json({ error: "unauthorized" }, 401));

    const result = await callLoader("/sales");
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect((result as Response).headers.get("location")).toBe("/sign-in");
  });

  it("returns { allowed: false } on 403", async () => {
    stubFetch(() => json({ error: "forbidden" }, 403));

    await expect(callLoader("/sales")).resolves.toEqual({ allowed: false });
  });

  it("returns { allowed: false } when the signed-in employee cannot open sales", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      if (path === "/api/access/me") return json({ ...me, screens: [] });
      return json({ orders: [], customers: [], products: [] });
    });

    await expect(callLoader("/sales")).resolves.toEqual({ allowed: false });
  });

  it("rejects non-OK responses with their status", async () => {
    stubFetch(() => json({ error: "boom" }, 500));

    await expect(callLoader("/sales")).rejects.toMatchObject({ status: 500 });
  });

  it("preloads workspace and history for ?open=<orderId>", async () => {
    const workspace = { order: { id: "order-1" }, vouchers: [] };
    const history = { history: [{ id: "change-1" }], lines: [] };
    const calls = stubFetch((path) => {
      if (path === "/api/sales/screen") {
        return json({
          orders: [{ id: "order-1" }],
          customers: [],
          products: [],
        });
      }
      if (path === "/api/sales/orders/order-1/workspace") {
        return json(workspace);
      }
      if (path === "/api/sales/orders/order-1/history") return json(history);
      return json({ error: "unexpected" }, 500);
    });

    const result = await callLoader("/sales?open=order-1");
    expect(result).toMatchObject({
      allowed: true,
      initialOrderId: "order-1",
      initialWorkspace: workspace,
      initialHistory: history.history,
    });
    expect(calls.filter((path) => path === "/api/sales/screen")).toHaveLength(
      1,
    );
    expect(calls).toContain("/api/sales/orders/order-1/workspace");
    expect(calls).toContain("/api/sales/orders/order-1/history");
    expect(
      calls.filter(
        (path) => path === "/api/sales/orders" || path === "/api/sales/options",
      ),
    ).toEqual([]);
  });
});
