import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return { ...actual, sessionFor: async () => holders.session };
});

import { routes } from "../routes.ts";

const NOW = Math.floor(Date.now() / 1000);

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${employeeId}`, phone: null, name: role },
    role,
    employeeId,
  };
}

async function callRoute(
  env: Env,
  method: string,
  path: string,
): Promise<Response> {
  const found = routes.find(
    (candidate) => candidate.method === method && candidate.path === path,
  );
  if (!found) throw new Error(`missing route ${method} ${path}`);
  return found.handler({
    env,
    req: { raw: new Request(`http://local${path}`) },
  } as never);
}

async function bodyOf<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

let db: DatabaseSync;
let env: Env;

function seed(): void {
  db.exec("pragma foreign_keys = on");
  const employees = [
    ["emp-director", "u-director", "NV-00001", "An", "0901000001", "director"],
    [
      "emp-accountant",
      "u-accountant",
      "NV-00002",
      "Binh",
      "0901000002",
      "accountant",
    ],
    ["emp-sales", "u-sales", "NV-00003", "Chi", "0901000003", "sales"],
    ["emp-sales2", "u-sales2", "NV-00004", "Dung", "0901000004", "sales"],
    ["emp-tech", "u-tech", "NV-00005", "Em", "0901000005", "technician"],
  ] as const;
  for (const [id, userId, code, name, phone, role] of employees) {
    db.prepare(
      'insert into "user" (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 0, 0, 0)',
    ).run(userId, name, `${userId}@x.invalid`);
    db.prepare(
      "insert into employee (id, code, name, full_name, phone, role, must_change_password, user_id, status, created_at) values (?, ?, ?, ?, ?, ?, 0, ?, 'active', 0)",
    ).run(id, code, name, `${name} Full`, phone, role, userId);
  }

  const attempt = db.prepare(
    "insert into sign_in_attempt (phone, employee_id, outcome, attempted_at) values (?, null, ?, ?)",
  );
  for (let count = 0; count < 5; count += 1) {
    attempt.run("0901000004", "wrong_password", NOW);
    attempt.run("0901000001", "wrong_password", NOW - 16 * 60);
  }
  for (let count = 0; count < 4; count += 1) {
    attempt.run("0901000002", "wrong_password", NOW);
  }

  db.exec(
    "insert into partner (id, code, name, name_key, full_name, tax_code, contact_name, contact_phone, shipping_address, is_customer, payment_mode, salesperson_id, is_supplier, supplier_kind, brands_json, status, created_at, updated_at) values " +
      "('partner-own', 'DT-00001', 'An', 'an', 'CÔNG TY AN', '0311111111', 'Anh', '0909000001', 'HN', 1, 'postpaid', 'emp-sales', 0, null, '[\"An\",\"An Nhiên\"]', 'active', 1, 100), " +
      "('partner-other', 'DT-00002', 'Bình', 'binh', 'CÔNG TY BÌNH', null, null, null, null, 1, 'prepaid', 'emp-sales2', 0, null, '[]', 'active', 1, 101), " +
      "('partner-inactive', 'DT-00003', 'Cũ', 'cu', 'CÔNG TY CŨ', null, null, null, null, 1, 'prepaid', 'emp-sales', 0, null, '[]', 'inactive', 1, 102), " +
      "('partner-supplier', 'DT-00004', 'Màng', 'mang', 'CÔNG TY MÀNG', null, null, null, null, 0, 'postpaid', null, 1, 'material', '[]', 'active', 1, 103)",
  );
  db.exec(
    "insert into material (id, code, name, name_key, full_name, material_group, material_spec, material_unit, width_mm, thickness_mic, status, created_at, updated_at) values " +
      "('material-1', 'NVL-00001', 'PET', 'pet', 'MÀNG PET 12', 'film', 'khổ 560', 'roll', 560, 12, 'active', 1, 200), " +
      "('material-2', 'NVL-00002', 'Keo', 'keo', 'KEO ĐẶC', 'chemical', null, 'kg', null, null, 'active', 1, 201)",
  );
  db.exec(
    "insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, material_spec, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values " +
      "('product-1', 'SP-00001', 'Túi Nhỏ', 'tui nho', 'TÚI NHỎ ĐẦY ĐỦ', 'laminated_pouch', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[\"tag\"]', 'fit_handle', 200, 700, 350, 240, 160, 60, 40, null, null, null, 'PET', 9400, null, 'partner-own', 50000, 'active', 1, 300), " +
      "('product-2', 'SP-00002', 'Cuộn', 'cuon', 'CUỘN ĐẦY ĐỦ', 'laminated_roll', 'no_print', null, null, null, '[]', 'none', null, 700, 350, null, null, null, null, null, null, null, null, null, null, null, 0, 'inactive', 1, 301)",
  );
  db.exec(
    "insert into product_component (id, product_id, material_id, quantity_micros, created_at) values " +
      "('bom-1', 'product-1', 'material-2', 250000, 1), " +
      "('bom-2', 'product-1', 'material-1', 1250000, 2)",
  );
  db.exec(
    "insert into print_tool (id, code, product, partner_id, location, created_at, updated_at) values " +
      "('tool-1', 'CT-00002', 'Túi Nhỏ', 'partner-own', 'vanphat', 1, 400), " +
      "('tool-2', 'CT-00001', 'Cuộn', null, 'kien_tam', 1, 401)",
  );
}

beforeEach(() => {
  holders.session = null;
  ({ db, env } = freshDatabase("v3-catalog-screen-"));
  seed();
});

type ScreenBody = {
  partners: {
    id: string;
    name: string;
    fullName: string | null;
    supplier: { kind: string } | null;
    customer: { salespersonId: string | null } | null;
  }[];
  salespeople: { id: string; name: string }[];
  materials: { id: string; name: string; fullName: string | null }[];
  products: {
    id: string;
    name: string;
    status: string;
    lanes: number | null;
    accessorySteps: string[];
    bom: { code: string; name: string; quantity: string }[];
  }[];
  printTools: { id: string; partnerId: string | null }[];
  employees: {
    id: string;
    role: string;
    status: string;
    isLocked: boolean;
  }[];
};

describe("GET /api/catalog/screen", () => {
  it("returns every catalog list in one batch and matches the legacy endpoint shapes", async () => {
    signIn("director", "emp-director");
    const tracked = trackQueries(env);
    const response = await callRoute(tracked.env, "GET", "/api/catalog/screen");
    expect(response.status).toBe(200);
    const screen = await bodyOf<ScreenBody>(response);

    expect(tracked.log.batches).toHaveLength(1);
    expect(tracked.log.batches[0]!.sqls).toHaveLength(7);
    expect(tracked.log.queries).toHaveLength(7);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+partner\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+product\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+material\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+print_tool\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+employee\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+sign_in_attempt\b/i.test(query.sql),
      ),
    ).toHaveLength(1);

    const legacyPartners = await bodyOf<{
      partners: unknown[];
      salespeople: unknown[];
    }>(await callRoute(env, "GET", "/api/catalog/partners"));
    const legacyMaterials = await bodyOf<{ materials: unknown[] }>(
      await callRoute(env, "GET", "/api/catalog/materials"),
    );
    const legacyProducts = await bodyOf<{ products: unknown[] }>(
      await callRoute(env, "GET", "/api/catalog/products"),
    );
    const legacyPrintTools = await bodyOf<{ printTools: unknown[] }>(
      await callRoute(env, "GET", "/api/catalog/print-tools"),
    );
    expect(screen.partners).toEqual(legacyPartners.partners);
    expect(screen.salespeople).toEqual(legacyPartners.salespeople);
    expect(screen.materials).toEqual(legacyMaterials.materials);
    expect(screen.products).toEqual(legacyProducts.products);
    expect(screen.printTools).toEqual(legacyPrintTools.printTools);

    expect(screen.partners.map((partner) => partner.id)).toEqual([
      "partner-own",
      "partner-other",
      "partner-supplier",
    ]);
    expect(screen.partners[0]).toMatchObject({
      name: "An",
      fullName: "CÔNG TY AN",
      customer: { salespersonId: "emp-sales" },
      supplier: null,
    });
    expect(screen.partners[2]?.supplier).toEqual({ kind: "material" });
    expect(screen.salespeople).toEqual([
      { id: "emp-sales", name: "Chi" },
      { id: "emp-sales2", name: "Dung" },
    ]);
    expect(screen.materials[0]).toMatchObject({
      id: "material-1",
      name: "PET",
      fullName: "MÀNG PET 12",
    });
    expect(screen.products[0]).toMatchObject({
      id: "product-1",
      name: "Túi Nhỏ",
      status: "active",
      lanes: 2,
      accessorySteps: ["fit_spout", "fit_handle", "fit_tag"],
      bom: [
        { code: "NVL-00001", name: "PET", quantity: "1.25" },
        { code: "NVL-00002", name: "Keo", quantity: "0.25" },
      ],
    });
    expect(screen.products[1]).toMatchObject({
      id: "product-2",
      name: "Cuộn",
      status: "inactive",
      bom: [],
    });
    expect(screen.printTools.map((tool) => tool.id)).toEqual([
      "tool-2",
      "tool-1",
    ]);
    expect(screen.printTools[0]?.partnerId).toBeNull();
    expect(screen.employees).toEqual([
      {
        id: "emp-director",
        code: "NV-00001",
        name: "An",
        fullName: "An Full",
        phone: "0901000001",
        role: "director",
        status: "active",
        isLocked: false,
      },
      {
        id: "emp-accountant",
        code: "NV-00002",
        name: "Binh",
        fullName: "Binh Full",
        phone: "0901000002",
        role: "accountant",
        status: "active",
        isLocked: false,
      },
      {
        id: "emp-sales",
        code: "NV-00003",
        name: "Chi",
        fullName: "Chi Full",
        phone: "0901000003",
        role: "sales",
        status: "active",
        isLocked: false,
      },
      {
        id: "emp-sales2",
        code: "NV-00004",
        name: "Dung",
        fullName: "Dung Full",
        phone: "0901000004",
        role: "sales",
        status: "active",
        isLocked: true,
      },
      {
        id: "emp-tech",
        code: "NV-00005",
        name: "Em",
        fullName: "Em Full",
        phone: "0901000005",
        role: "technician",
        status: "active",
        isLocked: false,
      },
    ]);
  });

  it("scopes the sales role to own customers and salespeople in two statements", async () => {
    signIn("sales", "emp-sales");
    const tracked = trackQueries(env);
    const response = await callRoute(tracked.env, "GET", "/api/catalog/screen");
    expect(response.status).toBe(200);
    const screen = await bodyOf<ScreenBody>(response);
    expect(tracked.log.batches).toHaveLength(1);
    expect(tracked.log.queries).toHaveLength(2);

    const legacyPartners = await bodyOf<{
      partners: unknown[];
      salespeople: unknown[];
    }>(await callRoute(env, "GET", "/api/catalog/partners"));
    expect(screen).toEqual({
      partners: legacyPartners.partners,
      salespeople: legacyPartners.salespeople,
      materials: [],
      products: [],
      printTools: [],
      employees: [],
    });
    expect(screen.partners.map((partner) => partner.id)).toEqual([
      "partner-own",
    ]);
    expect(screen.salespeople).toEqual([{ id: "emp-sales", name: "Chi" }]);
  });

  it("refuses without a session or without the catalog screen before reading data", async () => {
    const anonymous = trackQueries(env);
    const unauthorized = await callRoute(
      anonymous.env,
      "GET",
      "/api/catalog/screen",
    );
    expect(unauthorized.status).toBe(401);
    expect(await bodyOf<{ error: string }>(unauthorized)).toEqual({
      error: "unauthorized",
    });
    expect(anonymous.log.queries).toHaveLength(0);

    holders.session = {
      actor: { userId: "u-tech", phone: null, name: "Em" },
      role: "technician" as Role,
      employeeId: "emp-tech",
    };
    const forbiddenTracked = trackQueries(env);
    const forbidden = await callRoute(
      forbiddenTracked.env,
      "GET",
      "/api/catalog/screen",
    );
    expect(forbidden.status).toBe(403);
    expect(await bodyOf<{ error: string }>(forbidden)).toEqual({
      error: "no_permission",
    });
    expect(forbiddenTracked.log.queries).toHaveLength(0);
  });
});
