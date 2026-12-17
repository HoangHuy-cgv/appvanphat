import { afterEach, describe, expect, it, vi } from "vitest";

import { purchaseLoader } from "./PurchasePage.tsx";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["purchase"],
  actions: ["see_supplier_prices_and_payables"],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function screenBody() {
  return {
    orderQueue: [],
    silkOrders: [],
    stockOrders: [],
    suppliers: [{ id: "supplier-1" }],
    materials: [{ id: "material-1" }],
    availableFilmStock: [],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("purchaseLoader", () => {
  it("starts the me and screen requests in parallel on a cold navigation", async () => {
    const pending = new Map<string, (response: Response) => void>();
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      return new Promise<Response>((resolve) => {
        pending.set(path, resolve);
      });
    });

    const loading = purchaseLoader();
    await vi.waitFor(() => {
      expect(pending.has("/api/access/me")).toBe(true);
      expect(pending.has("/api/purchase/screen")).toBe(true);
    });
    pending.get("/api/access/me")!(json(me));
    pending.get("/api/purchase/screen")!(json(screenBody()));
    await expect(loading).resolves.toEqual({
      allowed: true,
      role: "director",
      actions: me.actions,
      board: { orderQueue: [], silkOrders: [], stockOrders: [] },
      options: {
        suppliers: [{ id: "supplier-1" }],
        materials: [{ id: "material-1" }],
        availableFilmStock: [],
      },
    });
  });

  it("returns { allowed: false } when the screen is refused or the employee cannot open purchase", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      if (path === "/api/access/me") return json(me);
      return json({ error: "no_permission" }, 403);
    });
    await expect(purchaseLoader()).resolves.toEqual({ allowed: false });

    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      if (path === "/api/access/me") return json({ ...me, screens: [] });
      return json(screenBody());
    });
    await expect(purchaseLoader()).resolves.toEqual({ allowed: false });
  });
});
