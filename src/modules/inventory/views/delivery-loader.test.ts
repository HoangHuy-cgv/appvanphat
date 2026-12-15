import { afterEach, describe, expect, it, vi } from "vitest";

import { deliveryLoader } from "./DeliveryPage.tsx";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["delivery"],
  actions: [],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("deliveryLoader", () => {
  it("starts the me and board requests in parallel on a cold navigation", async () => {
    const board = { candidates: [], notes: [] };
    const pending = new Map<string, (response: Response) => void>();
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      return new Promise<Response>((resolve) => {
        pending.set(path, resolve);
      });
    });

    const loading = deliveryLoader();
    await vi.waitFor(() => {
      expect(pending.has("/api/access/me")).toBe(true);
      expect(pending.has("/api/inventory/deliveries")).toBe(true);
    });
    pending.get("/api/access/me")!(json(me));
    pending.get("/api/inventory/deliveries")!(json(board));
    await expect(loading).resolves.toEqual({ allowed: true, board });
  });

  it("returns { allowed: false } when the screen is refused or the employee cannot open delivery", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      if (path === "/api/access/me") return json(me);
      return json({ error: "no_permission" }, 403);
    });
    await expect(deliveryLoader()).resolves.toEqual({ allowed: false });

    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://localhost:5173").pathname;
      if (path === "/api/access/me") return json({ ...me, screens: [] });
      return json({ candidates: [], notes: [] });
    });
    await expect(deliveryLoader()).resolves.toEqual({ allowed: false });
  });
});
