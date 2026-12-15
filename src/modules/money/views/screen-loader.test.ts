import { afterEach, describe, expect, it, vi } from "vitest";

import { blowingLoader, moneyLoader } from "./post.ts";

const me = {
  employee: { name: "Bảo", role: "director", roleLabel: "Giám đốc" },
  screens: ["money", "blowing"],
  actions: [],
};

const baseBoard = {
  receivables: { total: 0, partners: [] },
  payables: { total: 0, partners: [] },
  blowingReceivables: { total: 0, partners: [] },
  blowingPayables: { total: 0, partners: [] },
  blowingInternalDebts: { total: 0, sellers: [] },
  accounts: { total: 0, items: [] },
  vouchers: [],
  transfers: [],
  blowing: { fund: 0, months: [], rows: [], sales: [] },
};

const moneyScreen = {
  ...baseBoard,
  partners: [
    {
      id: "c1",
      code: "DT-00001",
      name: "An",
      paymentMode: "credit",
      customer: { salespersonId: null },
      supplier: null,
    },
    {
      id: "s1",
      code: "DT-00002",
      name: "Mang",
      paymentMode: "postpaid",
      customer: null,
      supplier: { kind: "material" },
    },
  ],
  people: [{ id: "e1", name: "An" }],
};

const filmMaterial = {
  id: "m1",
  code: "NVL-00001",
  name: "Mang PE",
  fullName: "MÀNG PE",
  group: "film",
  spec: "PE",
  unit: "kg",
  widthMm: 600,
  thicknessMic: 50,
  kind: null,
  packKg: null,
  mixNote: null,
  sizeMm: null,
  colour: null,
  lengthMm: null,
  heightMm: null,
  ply: null,
  updatedAt: "2026-11-01T00:00:00.000Z",
};

const blowingScreen = {
  ...moneyScreen,
  materials: [
    filmMaterial,
    {
      ...filmMaterial,
      id: "m2",
      code: "NVL-00002",
      name: "Keo",
      group: "chemical",
    },
  ],
  outputs: [
    {
      id: "o1",
      code: "SL-2611-001",
      materialId: "m1",
      materialName: "Mang PE",
      quantity: 10,
      note: null,
      createdBy: "employee-accountant",
      createdAt: "2026-11-01T00:00:00.000Z",
      month: "2026-11",
    },
  ],
  purchases: [
    {
      id: "p-old",
      code: "BM-2611-001",
      createdAt: "2026-11-01T00:00:00.000Z",
    },
    {
      id: "p-new",
      code: "BM-2611-002",
      createdAt: "2026-11-02T00:00:00.000Z",
    },
  ],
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
    const url = new URL(String(input), "http://localhost:5173");
    calls.push(url.pathname + url.search);
    return handler(url.pathname);
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("moneyLoader", () => {
  it("fires the single money screen request in parallel with me", async () => {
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
      if (path === "/api/money/screen") return json(moneyScreen);
      return json({ error: "unexpected" }, 500);
    });

    const pending = moneyLoader({
      request: new Request("http://localhost/money"),
    } as never);
    await Promise.resolve();
    const callsBeforeMe = [...calls];
    releaseMe();
    const result = await pending;
    expect(callsBeforeMe).toContain("/api/money/screen");
    expect(result).toEqual({
      screen: "open",
      role: "director",
      board: baseBoard,
      transfers: [],
      parties: [
        { id: "c1", code: "DT-00001", name: "An", stands: ["customer"] },
        { id: "s1", code: "DT-00002", name: "Mang", stands: ["supplier"] },
      ],
      people: [{ id: "e1", name: "An" }],
    });
    expect(calls.filter((path) => path === "/api/money/screen")).toHaveLength(
      1,
    );
    expect(
      calls.filter((path) =>
        [
          "/api/money/board",
          "/api/catalog/partners",
          "/api/access/employees",
        ].includes(path),
      ),
    ).toEqual([]);
  });

  it("redirects to /sign-in on 401 and returns refused on 403", async () => {
    stubFetch((path) => {
      if (path === "/api/access/me") return json(me);
      return json({ error: "unauthorized" }, 401);
    });
    const unauthorized = await moneyLoader({
      request: new Request("http://localhost/money"),
    } as never).catch((error: unknown) => error);
    expect(unauthorized).toBeInstanceOf(Response);
    expect((unauthorized as Response).status).toBe(302);
    expect((unauthorized as Response).headers.get("location")).toBe("/sign-in");

    stubFetch((path) => {
      if (path === "/api/access/me") return json(me);
      return json({ error: "no_permission" }, 403);
    });
    await expect(
      moneyLoader({ request: new Request("http://localhost/money") } as never),
    ).resolves.toEqual({ screen: "refused" });
  });

  it("returns refused when the me screen or money role is missing", async () => {
    stubFetch((path) => {
      if (path === "/api/access/me") {
        return json({ ...me, screens: ["sales"] });
      }
      return json(moneyScreen);
    });
    await expect(
      moneyLoader({ request: new Request("http://localhost/money") } as never),
    ).resolves.toEqual({ screen: "refused" });

    stubFetch((path) => {
      if (path === "/api/access/me") {
        return json({
          ...me,
          employee: { ...me.employee, role: "sales" },
        });
      }
      return json(moneyScreen);
    });
    await expect(
      moneyLoader({ request: new Request("http://localhost/money") } as never),
    ).resolves.toEqual({ screen: "refused" });
  });
});

describe("blowingLoader", () => {
  it("fires the single blowing screen request with the month in parallel with me", async () => {
    let releaseMe!: () => void;
    const meGate = new Promise<void>((resolve) => {
      releaseMe = resolve;
    });
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost:5173");
      calls.push(url.pathname + url.search);
      if (url.pathname === "/api/access/me") {
        await meGate;
        return json(me);
      }
      if (url.pathname === "/api/money/blowing-screen") {
        return json(blowingScreen);
      }
      return json({ error: "unexpected" }, 500);
    });

    const pending = blowingLoader({
      request: new Request("http://localhost/blowing?month=2026-11"),
    } as never);
    await Promise.resolve();
    const callsBeforeMe = [...calls];
    releaseMe();
    const result = await pending;
    expect(callsBeforeMe).toContain("/api/money/blowing-screen?month=2026-11");
    expect(result).toMatchObject({
      screen: "open",
      role: "director",
      board: baseBoard,
      transfers: [],
      materials: [{ id: "m1", code: "NVL-00001", name: "Mang PE" }],
      outputs: blowingScreen.outputs,
      trades: [blowingScreen.purchases[1], blowingScreen.purchases[0]],
    });
    expect(result).toHaveProperty("parties");
    expect(
      calls.filter((path) => path.startsWith("/api/money/blowing-screen")),
    ).toHaveLength(1);
    expect(
      calls.filter((path) =>
        [
          "/api/money/board",
          "/api/catalog/partners",
          "/api/access/employees",
          "/api/catalog/materials?active=true",
          "/api/inventory/blowing-output",
          "/api/money/blowing/purchases",
        ].includes(path),
      ),
    ).toEqual([]);
  });

  it("returns refused on 403 and redirects on 409", async () => {
    stubFetch((path) => {
      if (path === "/api/access/me") return json(me);
      return json({ error: "no_permission" }, 403);
    });
    await expect(
      blowingLoader({
        request: new Request("http://localhost/blowing"),
      } as never),
    ).resolves.toEqual({ screen: "refused" });

    stubFetch((path) => {
      if (path === "/api/access/me") return json(me);
      return json({ error: "must_change_password" }, 409);
    });
    const changed = await blowingLoader({
      request: new Request("http://localhost/blowing-documents"),
    } as never).catch((error: unknown) => error);
    expect(changed).toBeInstanceOf(Response);
    expect((changed as Response).status).toBe(302);
    expect((changed as Response).headers.get("location")).toBe(
      "/change-password",
    );
  });
});
