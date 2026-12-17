import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import type { QuotationView } from "../model/quotation.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return { ...actual, sessionFor: async () => holders.session };
});

import { routes } from "../routes.ts";

const SELLER = "employee-sales";
const OTHER_SELLER = "employee-sales-2";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function route(method: string, path: string) {
  const found = routes.find(
    (candidate) => candidate.method === method && candidate.path === path,
  );
  if (!found) throw new Error(`missing route ${method} ${path}`);
  return found;
}

async function callRoute(
  targetEnv: Env,
  method: string,
  path: string,
): Promise<Response> {
  const url = new URL(path, "http://local");
  return route(method, url.pathname).handler({
    env: targetEnv,
    req: { raw: new Request(url) },
  } as never);
}

function seedCatalog(db: DatabaseSync): void {
  db.exec("pragma foreign_keys = on");
  db.exec(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ` +
      `('u-sales', 'Sales A', 'sales-a@x.invalid', 0, 0, 0), ` +
      `('u-sales-2', 'Sales B', 'sales-b@x.invalid', 0, 0, 0)`,
  );
  db.exec(
    `insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values ` +
      `('${SELLER}', 'NV-00010', 'Sales A', '0901000010', 'sales', 0, 'u-sales', 'active', 0), ` +
      `('${OTHER_SELLER}', 'NV-00011', 'Sales B', '0901000011', 'sales', 0, 'u-sales-2', 'active', 0)`,
  );
  db.exec(
    `insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
      `('customer-own', 'DT-00001', 'An', 'an', 'CÔNG TY TNHH AN NHIÊN', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1), ` +
      `('customer-other', 'DT-00002', 'Binh', 'binh', 'CÔNG TY TNHH BÌNH MINH', 1, 'prepaid', '${OTHER_SELLER}', 0, 'active', 1, 1), ` +
      `('customer-inactive', 'DT-00003', 'Cu', 'cu', 'CÔNG TY CŨ', 1, 'prepaid', '${SELLER}', 0, 'inactive', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('product-1', 'SP-00001', 'Tui Nho', 'tui nho', 'TÚI NHỎ ĐẦY ĐỦ', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'red', 9400, null, 0, 'active', 1, 1), ` +
      `('product-2', 'SP-00002', 'Tui Lon', 'tui lon', 'TÚI LỚN ĐẦY ĐỦ', 'laminated_pouch', 'rotogravure', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, 5000, 'customer-own', 0, 'active', 1, 1), ` +
      `('product-inactive', 'SP-00003', 'Tui Cu', 'tui cu', 'TÚI CŨ ĐẦY ĐỦ', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'black', 9400, null, 0, 'inactive', 1, 1)`,
  );
}

type QuotationSeed = {
  id: string;
  customerId?: string;
  state: string;
  expiresAt: number | null;
  createdAt?: number;
};

function insertQuotation(db: DatabaseSync, row: QuotationSeed): void {
  db.prepare(
    `insert into quotation (id, code, customer_id, product_group, print_type, state, created_by, created_at, updated_at, expires_at) values (?, ?, ?, 'laminated_pouch', 'silk_screen', ?, 'employee-sales', ?, ?, ?)`,
  ).run(
    row.id,
    `BG-${row.id}`,
    row.customerId ?? "customer-own",
    row.state,
    row.createdAt ?? 1,
    row.createdAt ?? 1,
    row.expiresAt,
  );
}

async function measureList(expiringCount: number): Promise<{
  queries: number;
  updates: number;
  quotations: QuotationView[];
}> {
  const { db, env } = freshDatabase("v3-quote-budget-");
  seedCatalog(db);
  for (let index = 0; index < expiringCount; index += 1) {
    insertQuotation(db, {
      id: `q-exp-${index}`,
      state: "priced",
      expiresAt: 1,
      createdAt: index + 1,
    });
  }
  signIn("sales", SELLER);
  const tracked = trackQueries(env);
  const response = await callRoute(tracked.env, "GET", "/api/sales/quotations");
  expect(response.status).toBe(200);
  const body = (await response.json()) as { quotations: QuotationView[] };
  return {
    queries: tracked.log.queries.length,
    updates: tracked.log.queries.filter((query) =>
      /^\s*update\s+"?quotation"?\s/i.test(query.sql),
    ).length,
    quotations: body.quotations,
  };
}

describe("quotation list batched expiry", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-quote-expiry-"));
    seedCatalog(db);
    signIn("sales", SELLER);
  });

  it("expires 20 past-due priced quotations with one UPDATE and leaves every other state unchanged", async () => {
    for (let index = 0; index < 20; index += 1) {
      insertQuotation(db, {
        id: `q-exp-${index}`,
        state: "priced",
        expiresAt: 1,
        createdAt: index + 1,
      });
    }
    const future = Math.floor(Date.now() / 1000) + 3600;
    insertQuotation(db, {
      id: "q-pending",
      state: "pending_price",
      expiresAt: 1,
      createdAt: 101,
    });
    insertQuotation(db, {
      id: "q-converted",
      state: "converted",
      expiresAt: 1,
      createdAt: 102,
    });
    insertQuotation(db, {
      id: "q-rejected",
      state: "rejected",
      expiresAt: 1,
      createdAt: 103,
    });
    insertQuotation(db, {
      id: "q-expired",
      state: "expired",
      expiresAt: 1,
      createdAt: 104,
    });
    insertQuotation(db, {
      id: "q-cancel",
      state: "cancel",
      expiresAt: 1,
      createdAt: 105,
    });
    insertQuotation(db, {
      id: "q-no-expiry",
      state: "priced",
      expiresAt: null,
      createdAt: 106,
    });
    insertQuotation(db, {
      id: "q-future",
      state: "priced",
      expiresAt: future,
      createdAt: 107,
    });

    const tracked = trackQueries(env);
    const response = await callRoute(
      tracked.env,
      "GET",
      "/api/sales/quotations",
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { quotations: QuotationView[] };
    expect(
      tracked.log.queries.filter((query) =>
        /^\s*update\s+"?quotation"?\s/i.test(query.sql),
      ),
    ).toHaveLength(1);

    const states = new Map(
      body.quotations.map((view) => [view.id, view.state]),
    );
    for (let index = 0; index < 20; index += 1) {
      expect(states.get(`q-exp-${index}`)).toBe("expired");
    }
    expect(states.get("q-pending")).toBe("pending_price");
    expect(states.get("q-converted")).toBe("converted");
    expect(states.get("q-rejected")).toBe("rejected");
    expect(states.get("q-expired")).toBe("expired");
    expect(states.get("q-cancel")).toBe("cancel");
    expect(states.get("q-no-expiry")).toBe("priced");
    expect(states.get("q-future")).toBe("priced");

    const storedStates = new Map(
      (
        db.prepare("select id, state from quotation order by id").all() as {
          id: string;
          state: string;
        }[]
      ).map((row) => [row.id, row.state]),
    );
    for (let index = 0; index < 20; index += 1) {
      expect(storedStates.get(`q-exp-${index}`)).toBe("expired");
    }
    expect(storedStates.get("q-pending")).toBe("pending_price");
    expect(storedStates.get("q-converted")).toBe("converted");
    expect(storedStates.get("q-rejected")).toBe("rejected");
    expect(storedStates.get("q-expired")).toBe("expired");
    expect(storedStates.get("q-cancel")).toBe("cancel");
    expect(storedStates.get("q-no-expiry")).toBe("priced");
    expect(storedStates.get("q-future")).toBe("priced");
  });

  it("keeps D1 queries bounded independent of how many quotations expire at once", async () => {
    const one = await measureList(1);
    const twenty = await measureList(20);
    expect(one.updates).toBe(1);
    expect(twenty.updates).toBe(1);
    expect(one.quotations).toHaveLength(1);
    expect(twenty.quotations).toHaveLength(20);
    expect(twenty.quotations.every((view) => view.state === "expired")).toBe(
      true,
    );
    expect(twenty.queries).toBe(one.queries);
  });
});

describe("GET /api/sales/quotations/screen", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-quote-screen-"));
    seedCatalog(db);
  });

  it("returns quotations and options in one request matching legacy endpoints", async () => {
    const future = Math.floor(Date.now() / 1000) + 3600;
    insertQuotation(db, {
      id: "q-own",
      state: "pending_price",
      expiresAt: null,
      createdAt: 1,
    });
    insertQuotation(db, {
      id: "q-other",
      customerId: "customer-other",
      state: "priced",
      expiresAt: future,
      createdAt: 2,
    });
    signIn("director");

    const tracked = trackQueries(env);
    const screenResponse = await callRoute(
      tracked.env,
      "GET",
      "/api/sales/quotations/screen?period=all",
    );
    expect(screenResponse.status).toBe(200);
    const screenBody = (await screenResponse.json()) as {
      quotations: QuotationView[];
      customers: { id: string }[];
      products: { id: string }[];
    };
    expect(tracked.log.batches).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+partner\b/i.test(query.sql),
      ),
    ).toHaveLength(1);

    const quotesResponse = await callRoute(env, "GET", "/api/sales/quotations");
    const optionsResponse = await callRoute(env, "GET", "/api/sales/options");
    const quotesBody = (await quotesResponse.json()) as {
      quotations: QuotationView[];
    };
    const optionsBody = (await optionsResponse.json()) as {
      customers: { id: string }[];
      products: { id: string }[];
    };
    expect(screenBody).toEqual({
      offcutHints: {},
      quotations: quotesBody.quotations,
      customers: optionsBody.customers,
      products: optionsBody.products,
    });
    expect(screenBody.quotations.map((view) => view.code)).toEqual([
      "BG-q-other",
      "BG-q-own",
    ]);
    expect(screenBody.customers.map((customer) => customer.id)).toEqual([
      "customer-own",
      "customer-other",
    ]);
    expect(screenBody.products.map((product) => product.id)).toEqual([
      "product-1",
      "product-2",
    ]);
  });

  it("scopes sales role to own customer quotations and only expires visible own rows", async () => {
    insertQuotation(db, {
      id: "q-own-exp",
      state: "priced",
      expiresAt: 1,
      createdAt: 1,
    });
    insertQuotation(db, {
      id: "q-own-pending",
      state: "pending_price",
      expiresAt: null,
      createdAt: 2,
    });
    insertQuotation(db, {
      id: "q-own-inactive-customer",
      customerId: "customer-inactive",
      state: "pending_price",
      expiresAt: null,
      createdAt: 3,
    });
    insertQuotation(db, {
      id: "q-other-exp",
      customerId: "customer-other",
      state: "priced",
      expiresAt: 1,
      createdAt: 4,
    });
    signIn("sales", SELLER);

    const tracked = trackQueries(env);
    const response = await callRoute(
      tracked.env,
      "GET",
      "/api/sales/quotations/screen?period=all",
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      quotations: QuotationView[];
      customers: { id: string }[];
      products: { id: string }[];
    };
    expect(body.quotations.map((view) => view.id)).toEqual([
      "q-own-inactive-customer",
      "q-own-pending",
      "q-own-exp",
    ]);
    expect(body.quotations.find((view) => view.id === "q-own-exp")?.state).toBe(
      "expired",
    );
    expect(body.customers.map((customer) => customer.id)).toEqual([
      "customer-own",
    ]);
    expect(body.products.map((product) => product.id)).toEqual([
      "product-1",
      "product-2",
    ]);
    expect(
      tracked.log.queries.filter((query) =>
        /^\s*update\s+"?quotation"?\s/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      db.prepare("select state from quotation where id = ?").get("q-own-exp"),
    ).toEqual({ state: "expired" });
    expect(
      db.prepare("select state from quotation where id = ?").get("q-other-exp"),
    ).toEqual({ state: "priced" });

    signIn("sales", OTHER_SELLER);
    const otherResponse = await callRoute(
      env,
      "GET",
      "/api/sales/quotations/screen?period=all",
    );
    expect(otherResponse.status).toBe(200);
    const otherBody = (await otherResponse.json()) as {
      quotations: QuotationView[];
      customers: { id: string }[];
    };
    expect(otherBody.quotations.map((view) => view.id)).toEqual([
      "q-other-exp",
    ]);
    expect(otherBody.quotations[0]?.state).toBe("expired");
    expect(otherBody.customers.map((customer) => customer.id)).toEqual([
      "customer-other",
    ]);
    expect(
      db.prepare("select state from quotation where id = ?").get("q-other-exp"),
    ).toEqual({ state: "expired" });
  });

  it("keeps exact 401/403 refusals and legacy individual endpoints intact", async () => {
    holders.session = null;
    const unauthorized = await callRoute(
      env,
      "GET",
      "/api/sales/quotations/screen",
    );
    expect(unauthorized.status).toBe(401);
    expect(await unauthorized.json()).toEqual({ error: "unauthorized" });

    signIn("worker" as Role);
    const forbidden = await callRoute(
      env,
      "GET",
      "/api/sales/quotations/screen",
    );
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toEqual({ error: "no_permission" });

    signIn("director");
    expect((await callRoute(env, "GET", "/api/sales/quotations")).status).toBe(
      200,
    );
    expect((await callRoute(env, "GET", "/api/sales/options")).status).toBe(
      200,
    );
  });

  it("issues no UPDATE when no visible quotation needs expiry", async () => {
    insertQuotation(db, {
      id: "q-pending",
      state: "pending_price",
      expiresAt: 1,
      createdAt: 1,
    });
    signIn("director");
    const tracked = trackQueries(env);
    const response = await callRoute(
      tracked.env,
      "GET",
      "/api/sales/quotations/screen",
    );
    expect(response.status).toBe(200);
    expect(
      tracked.log.queries.filter((query) =>
        /^\s*update\s+"?quotation"?\s/i.test(query.sql),
      ),
    ).toHaveLength(0);
    expect(tracked.log.queries.length).toBeGreaterThan(0);
  });
});
