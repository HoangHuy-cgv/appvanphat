import { afterEach, describe, expect, it, vi } from "vitest";

import { productionAction, productionLoader } from "./ProductionPage.tsx";
import { postStageReport } from "./report-flow.ts";
import type { WorkOrderView } from "./types.ts";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["production"],
  actions: [],
};

const screen = {
  board: { columns: [] },
  options: { salesOrders: [], stockProducts: [], materials: [] },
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

function orderOf(overrides: Partial<WorkOrderView> = {}): WorkOrderView {
  return {
    id: "wo-1",
    code: "SX-2611-001",
    state: "in_progress",
    origin: "stock",
    productId: "product-1",
    productName: "Tui",
    salesOrderLineId: null,
    productGroup: "tui_ngcs",
    printType: "no_print",
    route: null,
    note: null,
    unit: "piece",
    quantity: 10,
    producedQuantity: 3,
    hasLaminate: false,
    currentStage: "cut",
    laminateTarget: null,
    laminateTargetSuggested: false,
    salesOrderCode: null,
    customerName: null,
    reworkOfCode: null,
    priority: false,
    paused: false,
    pauseReason: null,
    awaitingSettlement: false,
    createdAt: "2026-11-01T00:00:00.000Z",
    approvedAt: "2026-11-01T00:00:00.000Z",
    doneAt: null,
    updatedAt: "2026-11-01T00:00:00.000Z",
    materials: [],
    stages: [
      {
        id: "stage-wo-1-cut",
        stage: "cut",
        sequence: 2,
        outputQuantity: 3,
        targetQuantity: null,
        done: false,
        claimed: true,
        doneAt: null,
        scrapKind: null,
        scrapQuantity: null,
      },
    ],
    issues: [],
    history: [],
    allStagesDone: false,
    canApprove: false,
    canClose: false,
    canCancel: false,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("production loader", () => {
  it("starts the me request and the production screen request in parallel", async () => {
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
    const data = await productionLoader();
    expect(data).toEqual({
      allowed: true,
      role: "director",
      rights: {
        report: true,
        complete: true,
        correct: true,
        create: true,
        claim: true,
        cancel: true,
        priority: true,
        pause: true,
      },
      board: screen.board,
      history: [],
      options: screen.options,
    });
    expect(started).toEqual(["/api/access/me", "/api/production/screen"]);
    expect(calls).toHaveLength(2);
  });

  it("refuses the screen when the employee cannot open production", async () => {
    stubFetch((_request, path) =>
      path === "/api/access/me" ? json({ ...me, screens: [] }) : json(screen),
    );
    await expect(productionLoader()).resolves.toEqual({ allowed: false });
  });

  it("refuses the screen when the screen request fails", async () => {
    stubFetch((_request, path) =>
      path === "/api/access/me" ? json(me) : json({ error: "boom" }, 500),
    );
    await expect(productionLoader()).resolves.toEqual({ allowed: false });
  });

  it("returns no action payload for the production route", async () => {
    await expect(productionAction()).resolves.toBeNull();
  });
});

describe("single-call stage report request", () => {
  it("posts partial output once without rereading the order or the screen", async () => {
    const updated = orderOf();
    const calls = stubFetch(() => json({ order: updated }));
    const result = await postStageReport("wo-1", "cut", {
      quantity: "100",
      complete: false,
      scrapKind: "laminated_film",
      scrapQuantity: "0",
    });
    expect(result).toEqual({ ok: true, order: updated });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("POST");
    expect(new URL(calls[0]!.url).pathname).toBe(
      "/api/production/orders/wo-1/stages/cut/report",
    );
    expect(await calls[0]!.json()).toEqual({
      quantity: "100",
      complete: false,
    });
  });

  it("posts output, complete, and scrap once and leaves auto-close to the server", async () => {
    const updated = orderOf({ state: "done", allStagesDone: true });
    const calls = stubFetch(() => json({ order: updated }));
    const result = await postStageReport("wo-1", "cut", {
      quantity: "3",
      complete: true,
      scrapKind: "mono_film",
      scrapQuantity: "1.5",
    });
    expect(result).toEqual({ ok: true, order: updated });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("POST");
    expect(new URL(calls[0]!.url).pathname).toBe(
      "/api/production/orders/wo-1/stages/cut/report",
    );
    expect(await calls[0]!.json()).toEqual({
      quantity: "3",
      complete: true,
      scrapKind: "mono_film",
      scrapQuantity: "1.5",
    });
  });

  it("returns the server refusal code without issuing another request", async () => {
    const calls = stubFetch(() =>
      json({ error: "gate2_receivable_unpaid" }, 400),
    );
    const result = await postStageReport("wo-1", "accessories", {
      quantity: "100",
      complete: false,
      scrapKind: "laminated_film",
      scrapQuantity: "0",
    });
    expect(result).toEqual({ ok: false, error: "gate2_receivable_unpaid" });
    expect(calls).toHaveLength(1);
  });

  it("returns an empty error when the refusal body has no error field", async () => {
    stubFetch(() => json({ message: "no code" }, 403));
    const result = await postStageReport("wo-1", "cut", {
      quantity: "1",
      complete: false,
      scrapKind: "laminated_film",
      scrapQuantity: "0",
    });
    expect(result).toEqual({ ok: false, error: "" });
  });

  it("returns an empty error when the refusal body is not json", async () => {
    stubFetch(() => new Response("bad gateway", { status: 502 }));
    const result = await postStageReport("wo-1", "cut", {
      quantity: "1",
      complete: false,
      scrapKind: "laminated_film",
      scrapQuantity: "0",
    });
    expect(result).toEqual({ ok: false, error: "" });
  });
});
