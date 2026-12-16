import { afterEach, describe, expect, it, vi } from "vitest";

import { catalogAction, catalogLoader } from "./CatalogPage.tsx";
import { clearCatalogScreenCache } from "./catalog-screen-cache.ts";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["catalog"],
  actions: ["unlock_locked_account", "create_employee"],
};

const screen = {
  partners: [],
  salespeople: [],
  materials: [],
  products: [],
  printTools: [],
  employees: [],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(
  handler: (request: Request, path: string) => Response | Promise<Response>,
) {
  const calls: Request[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(
        new URL(String(input), "http://localhost:5173").href,
        init,
      );
      calls.push(request);
      return handler(request, new URL(request.url).pathname);
    },
  );
  return calls;
}

function actionForm(intent: string): Request {
  const form = new FormData();
  form.set("intent", intent);
  form.set("id", "target-id");
  form.set("bom", "[]");
  form.set("phone", "0901000001");
  return new Request("http://localhost:5173/catalog", {
    method: "POST",
    body: form,
  });
}

afterEach(() => {
  clearCatalogScreenCache();
  vi.unstubAllGlobals();
});

describe("catalog screen client cache", () => {
  it("loads once in parallel with me and reuses the cached screen on repeat visits", async () => {
    const started: string[] = [];
    let releaseBoth!: () => void;
    const bothStarted = new Promise<void>((resolve) => {
      releaseBoth = resolve;
    });
    const calls = stubFetch(async (_request, path) => {
      started.push(path);
      if (started.length === 2) releaseBoth();
      await bothStarted;
      return path === "/api/access/me" ? json(me) : json(screen);
    });

    const first = await catalogLoader();
    expect(first).toEqual({ screen: "ok", ...screen });
    expect(started).toEqual(["/api/access/me", "/api/catalog/screen"]);
    expect(calls).toHaveLength(2);

    const second = await catalogLoader();
    expect(second).toEqual(first);
    expect(calls).toHaveLength(2);
    expect(
      calls.filter(
        (call) => new URL(call.url).pathname === "/api/catalog/screen",
      ),
    ).toHaveLength(1);
  });

  it("refreshes the screen after a reset when a loader ran during the write", async () => {
    let markResetStarted!: () => void;
    let finishReset!: () => void;
    const resetStarted = new Promise<void>((resolve) => {
      markResetStarted = resolve;
    });
    const resetGate = new Promise<void>((resolve) => {
      finishReset = resolve;
    });
    let screenCalls = 0;
    stubFetch(async (_request, path) => {
      if (path === "/api/access/me") return json(me);
      if (path === "/api/catalog/screen") {
        screenCalls += 1;
        return json(screen);
      }
      if (path.endsWith("/history")) return json({ history: [] });
      markResetStarted();
      await resetGate;
      return json({ employee: { id: "target-id", code: "NV-00001" } });
    });

    await catalogLoader();
    const reset = catalogAction({
      request: actionForm("reset_password"),
      params: {},
      context: {},
    } as never);
    await resetStarted;
    try {
      await catalogLoader();
    } finally {
      finishReset();
      await reset;
    }
    const beforeRevalidation = screenCalls;
    await catalogLoader();
    expect(screenCalls).toBe(beforeRevalidation + 1);
  });

  it("busts the cached screen on every catalog mutation intent", async () => {
    let screenCalls = 0;
    const calls = stubFetch((_request, path) => {
      if (path === "/api/access/me") return json(me);
      if (path === "/api/catalog/screen") {
        screenCalls += 1;
        return json(screen);
      }
      if (path.endsWith("/history")) return json({ history: [] });
      if (path === "/api/access/unlock") return json({ unlocked: true });
      return json({
        partner: { id: "p1", code: "DT-00001", status: "active" },
        material: { id: "m1", code: "NVL-00001" },
        product: { id: "sp1", code: "SP-00001" },
        printTool: { id: "ct1", code: "CT-00001" },
        employee: { id: "e1", code: "NV-00001" },
      });
    });

    const primed = await catalogLoader();
    expect(screenCalls).toBe(1);
    const requestsBeforeMutations = calls.length;

    const intents = [
      "create_partner",
      "update_partner",
      "deactivate_partner",
      "create_material",
      "update_material",
      "create_product",
      "update_product",
      "save_bom",
      "create_print_tool",
      "update_print_tool",
      "unlock",
      "create_employee",
      "update_employee_role",
      "deactivate_employee",
      "reset_password",
    ];
    for (const intent of intents) {
      await catalogAction({
        request: actionForm(intent),
        params: {},
        context: {},
      } as never);
      const before = screenCalls;
      const reloaded = await catalogLoader();
      expect(reloaded).toEqual(primed);
      expect(screenCalls).toBe(before + 1);
    }
    expect(
      calls
        .slice(requestsBeforeMutations)
        .filter((call) => new URL(call.url).pathname === "/api/catalog/screen"),
    ).toHaveLength(intents.length);
  });
});
