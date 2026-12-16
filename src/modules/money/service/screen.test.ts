import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Role } from "../../access/public.ts";
import type {
  MoneyBoard,
  OpeningBalanceMap,
  TransferView,
} from "../../cash/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return { ...actual, sessionFor: async () => holders.session };
});

import { accountExportRows } from "../views/csv-columns.ts";
import { routes } from "../routes.ts";
import { filmPurchaseViews } from "./film-trades.ts";

const NOV = Math.floor(Date.UTC(2026, 10, 10, 3) / 1000);
const DEC = Math.floor(Date.UTC(2026, 11, 10, 3) / 1000);

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${employeeId}`, phone: null, name: role },
    role,
    employeeId,
  };
}

async function callRoute(
  targetEnv: Env,
  pathWithQuery: string,
): Promise<Response> {
  const url = new URL(pathWithQuery, "http://local");
  const found = routes.find(
    (candidate) =>
      candidate.method === "GET" && candidate.path === url.pathname,
  );
  if (!found) throw new Error(`missing route GET ${url.pathname}`);
  return found.handler({
    env: targetEnv,
    req: { raw: new Request(url) },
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
  ] as const;
  for (const [id, userId, code, name, phone, role] of employees) {
    db.prepare(
      'insert into "user" (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 0, 0, 0)',
    ).run(userId, name, `${userId}@x.invalid`);
    db.prepare(
      "insert into employee (id, code, name, full_name, phone, role, must_change_password, user_id, status, created_at) values (?, ?, ?, ?, ?, ?, 0, ?, 'active', 0)",
    ).run(id, code, name, `${name} Full`, phone, role, userId);
  }
  db.exec(
    "insert into partner (id, code, name, name_key, full_name, tax_code, contact_name, contact_phone, shipping_address, is_customer, payment_mode, salesperson_id, is_supplier, supplier_kind, brands_json, status, created_at, updated_at) values " +
      "('partner-customer', 'DT-00001', 'An', 'an', 'CÔNG TY AN', '0311111111', 'Anh', '0909000001', 'HN', 1, 'credit', null, 0, null, '[\"An\",\"An Nhiên\"]', 'active', 1, 100), " +
      "('partner-prepaid', 'DT-00002', 'Binh', 'binh', null, null, null, '0909000002', null, 1, 'prepaid', null, 0, null, '[]', 'active', 1, 101), " +
      "('partner-supplier', 'DT-00003', 'Mang', 'mang', 'CÔNG TY MÀNG', null, null, null, null, 0, 'postpaid', null, 1, 'material', '[]', 'active', 1, 102), " +
      "('partner-silk', 'DT-00004', 'Xuong In', 'xuong in', 'XƯỞNG IN', null, null, null, null, 0, 'credit', null, 1, 'silk', '[]', 'active', 1, 103), " +
      "('partner-old', 'DT-00005', 'Cu', 'cu', 'CÔNG TY CŨ', null, null, null, null, 1, 'prepaid', null, 0, null, '[]', 'inactive', 1, 104)",
  );
  db.exec(
    "insert into material (id, code, name, name_key, full_name, material_group, material_spec, material_unit, width_mm, thickness_mic, kind, pack_kg, mix_note, size_mm, colour, length_mm, height_mm, ply, status, created_at, updated_at) values " +
      "('material-film', 'NVL-00001', 'Mang thoi PE', 'mang thoi pe', 'MÀNG THỔI PE', 'film', 'PE', 'kg', 600, 50, null, null, null, null, null, null, null, null, 'active', 1, 100), " +
      "('material-chem', 'NVL-00002', 'Keo', 'keo', 'KEO DÁN', 'chemical', null, 'kg', null, null, null, null, null, null, null, null, null, null, 'active', 1, 101), " +
      "('material-old', 'NVL-00003', 'Cu', 'cu', 'CU', 'chemical', null, 'kg', null, null, null, null, null, null, null, null, null, null, 'inactive', 1, 102)",
  );
  db.exec(
    "insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values " +
      "('product-1', 'SP-00001', 'Tui Nho', 'tui nho', 'TÚI NHỎ', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'red', 9400, null, 0, 'active', 1, 1)",
  );
  db.exec(
    "insert into sales_order (id, code, customer_id, brand, payment_mode, vat_rate, state, created_at, updated_at) values " +
      "('order-1', 'DH-2611-001', 'partner-customer', 'An', 'credit', 8, 'sale', 100, 200)",
  );
  db.exec(
    "insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values " +
      "('line-1', 'order-1', 'product-1', 'Tui Nho', 'tui_ngcs', 'silk_screen', null, 1000000000, 10000, '{}', 1, 1)",
  );
  db.exec(
    "insert into cash_voucher (id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, created_by, posted_by, posted_at, settlement_month, created_at, updated_at) values " +
      "('pt-1', 'PT-2611-001', 'receive', 'customer_receipt', 'partner-customer', null, 'cash', 'van_phat', 4000000, 'posted', 'thu don', 'employee-accountant', 'employee-director', 10, null, 10, 10), " +
      "('pt-3', 'PT-2611-002', 'receive', 'customer_receipt', 'partner-customer', null, 'sacom', 'van_phat', 500000, 'posted', null, 'employee-accountant', 'employee-director', 15, null, 15, 15), " +
      "('pt-2', 'PT-2611-003', 'receive', 'film_sale_receipt', 'partner-customer', null, 'sacom', 'van_phat', 1000000, 'posted', null, 'employee-accountant', 'employee-director', 20, null, 20, 20), " +
      "('pc-1', 'PC-2611-001', 'pay', 'operations', null, null, 'cash', 'blowing_machine', 2000000, 'posted', 'dien', 'employee-accountant', 'employee-director', 30, null, 30, 30), " +
      "('pc-2', 'PC-2611-002', 'pay', 'operations', null, null, 'acb', 'blowing_machine', 500000, 'unapproved', null, 'employee-accountant', null, null, null, 40, 40), " +
      "('pc-3', 'PC-2611-003', 'pay', 'customer_refund', 'partner-customer', null, 'cash', 'van_phat', 150000, 'posted', null, 'employee-accountant', 'employee-director', 50, null, 50, 50), " +
      "('pc-4', 'PC-2611-004', 'pay', 'supplier_payment', 'partner-supplier', null, 'sacom', 'van_phat', 400000, 'posted', null, 'employee-accountant', 'employee-director', 60, null, 60, 60), " +
      "('pt-draft', 'PT-2611-004', 'receive', 'customer_receipt', 'partner-customer', null, 'cash', 'van_phat', 999000, 'draft', null, 'employee-sales', null, null, null, 70, 70)",
  );
  db.exec(
    "insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values " +
      "('cvl-1', 'pt-1', 'sales_order', 'order-1', 4000000, 10, 10), " +
      "('cvl-2', 'pt-2', 'film_sale', 'sale-1', 1000000, 20, 20), " +
      "('cvl-3', 'pc-3', 'cash_voucher', 'pt-3', 150000, 50, 50), " +
      "('cvl-4', 'pc-4', 'purchase_order', 'po-1', 400000, 60, 60), " +
      "('cvl-5', 'pt-draft', 'sales_order', 'order-1', 999000, 70, 70)",
  );
  db.exec(
    "insert into cash_transfer (id, code, from_account, to_account, unit, amount, note, state, created_by, created_at, updated_at) values " +
      "('t1', 'TR-2611-001', 'sacom', 'cash', 'van_phat', 300000, 'nap quy', 'posted', 'employee-accountant', 90, 90), " +
      "('t2', 'TR-2611-002', 'sacom', 'acb', 'van_phat', 100000, null, 'cancel', 'employee-accountant', 95, 95)",
  );
  db.exec(
    "update account_opening_balance set opening_balance = 1000000, updated_by = 'u-director', updated_at = 1 where account = 'cash'",
  );
  db.exec(
    "insert into purchase_order (id, code, origin, supplier_id, unit, vat_rate, invoiced, invoice_number, created_by, created_at, updated_at) values " +
      "('po-1', 'PO-2611-001', 'stock', 'partner-supplier', 'van_phat', 8, 1, 'HD-1', 'employee-accountant', 100, 100), " +
      "('po-2', 'PO-2611-002', 'stock', 'partner-supplier', 'blowing_machine', 8, 0, null, 'employee-accountant', 110, 110)",
  );
  db.exec(
    "insert into purchase_order_line (id, purchase_order_id, position, kind, material_id, name, unit, quantity_micros, unit_price, created_at, updated_at) values " +
      "('pol-1', 'po-1', 1, 'plain_film', 'material-film', 'PET 12', 'meter', 1000000000, 5000, 1, 1), " +
      "('pol-2', 'po-2', 1, 'plain_film', 'material-film', 'Hat nhua', 'kg', 500000000, 20000, 1, 1)",
  );
  db.exec(
    "insert into print_job (id, code, supplier_id, state, invoiced, sent_at, created_by, created_at, updated_at) values " +
      "('in-1', 'IN-2611-001', 'partner-silk', 'closed', 0, 1, 'employee-accountant', 120, 120)",
  );
  db.exec(
    "insert into print_job_line (id, print_job_id, position, sales_order_id, sales_order_line_id, product_id, name, unit, sent_micros, returned_micros, damaged_micros, unit_price, created_at, updated_at) values " +
      "('inl-1', 'in-1', 1, 'order-1', 'line-1', 'product-1', 'Tui NGCS', 'piece', 500000000, 490000000, 10000000, 1000, 1, 1)",
  );
  db.exec(
    "insert into blowing_film_sale (id, code, buyer, partner_id, material_id, quantity_micros, quantity_unit, unit, unit_price, subtotal, vat_rate, vat_amount, total, state, invoiced, invoice_number, note, created_by, created_at, updated_at) values " +
      `('sale-1', 'BM-2611-001', 'van_phat', 'partner-customer', 'material-film', 200000000, 'kg', 'blowing_machine', 30000, 6000000, 8, 480000, 6480000, 'posted', 1, 'HD-BM-1', 'ban mang', 'employee-accountant', ${NOV}, ${NOV}), ` +
      `('sale-2', 'BM-2612-001', 'tue_nhi', 'partner-prepaid', 'material-film', 100000000, 'kg', 'blowing_machine', 25000, 2500000, 8, 200000, 2700000, 'posted', 0, null, null, 'employee-accountant', ${DEC}, ${DEC})`,
  );
  db.exec(
    "insert into film_purchase (id, code, seller, partner_id, film_sale_id, material_id, quantity_micros, quantity_unit, unit, unit_price, subtotal, vat_rate, vat_amount, total, warehouse, state, note, created_by, created_at, updated_at) values " +
      `('purchase-1', 'BM-2611-101', 'blowing_machine', null, 'sale-1', 'material-film', 200000000, 'kg', 'blowing_machine', 30000, 6000000, 8, 480000, 6480000, 'van_phat', 'posted', null, 'employee-accountant', ${NOV}, ${NOV}), ` +
      `('purchase-2', 'BM-2611-102', 'tue_nhi', 'partner-prepaid', null, 'material-film', 50000000, 'kg', 'blowing_machine', 20000, 1000000, 8, 80000, 1080000, 'van_phat', 'posted', 'nhap mang', 'employee-accountant', ${NOV + 10}, ${NOV + 10})`,
  );
  db.exec(
    "insert into blowing_output (id, code, material_id, quantity_micros, note, created_by, created_at) values " +
      `('output-1', 'SL-2611-001', 'material-film', 500000000, 'Ca sang', 'employee-accountant', ${NOV})`,
  );
}

beforeEach(() => {
  holders.session = null;
  ({ db, env } = freshDatabase("v3-money-screen-"));
  seed();
  signIn("director");
});

type BoardBody = MoneyBoard & { transfers: TransferView[] };
type ScreenBody = BoardBody & {
  periodOpeningBalances?: OpeningBalanceMap;
  partners: {
    id: string;
    code: string;
    name: string;
    fullName: string | null;
    brands: string[];
    customer: { salespersonId: string | null } | null;
    supplier: { kind: string } | null;
  }[];
  people: { id: string; name: string }[];
};
type BlowingScreenBody = ScreenBody & {
  materials: {
    id: string;
    code: string;
    name: string;
    fullName: string | null;
    group: string;
    unit: string | null;
  }[];
  outputs: Record<string, unknown>[];
  purchases: Record<string, unknown>[];
};

describe("GET /api/money/screen", () => {
  it("matches the legacy board exactly, keeps open AR across old months, and returns active partners and people", async () => {
    const legacy = await bodyOf<BoardBody>(
      await callRoute(env, "/api/money/board"),
    );
    const screenResponse = await callRoute(env, "/api/money/screen?period=all");
    expect(screenResponse.status).toBe(200);
    const screen = await bodyOf<ScreenBody>(screenResponse);
    const { partners, people, ...board } = screen;
    expect(board).toEqual(legacy);

    expect(screen.receivables.total).toBe(6_800_000);
    expect(screen.payables.total).toBe(16_290_000);
    expect(screen.blowingPayables.total).toBe(10_800_000);
    expect(screen.blowingReceivables.total).toBe(5_480_000);
    expect(screen.accounts.total).toBe(3_950_000);
    expect(screen.vouchers).toHaveLength(8);
    expect(screen.transfers).toHaveLength(2);
    expect(screen.blowing.fund).toBe(-2_000_000);

    expect(partners.map((partner) => partner.id)).toEqual([
      "partner-customer",
      "partner-prepaid",
      "partner-supplier",
      "partner-silk",
    ]);
    expect(partners[0]).toMatchObject({
      name: "An",
      fullName: "CÔNG TY AN",
      brands: ["An", "An Nhiên"],
      customer: { salespersonId: null },
      supplier: null,
    });
    expect(partners[2]).toMatchObject({
      supplier: { kind: "material" },
      customer: null,
    });
    expect(people).toEqual([
      { id: "emp-director", name: "An" },
      { id: "emp-accountant", name: "Binh" },
      { id: "emp-sales", name: "Chi" },
    ]);
  });

  it("scopes vouchers and transfers while keeping cumulative accounts and debts", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T03:00:00Z"));
    try {
      db.exec(`update cash_voucher set created_at = ${NOV} where id = 'pt-1'`);
      db.exec(`update cash_voucher set created_at = ${DEC} where id = 'pt-3'`);
      db.exec(`update cash_transfer set created_at = ${DEC} where id = 't1'`);
      const paths = ["", "?period=today", "?period=last_month", "?period=all"];
      const screens = await Promise.all(
        paths.map(async (query) =>
          bodyOf<ScreenBody>(await callRoute(env, "/api/money/screen" + query)),
        ),
      );
      const [month, today, previous, all] = screens;
      expect(month?.vouchers).toHaveLength(1);
      expect(today?.vouchers).toHaveLength(0);
      expect(previous?.vouchers).toHaveLength(1);
      expect(all?.vouchers).toHaveLength(8);
      expect(month?.transfers).toHaveLength(1);
      expect(all?.transfers).toHaveLength(2);
      for (const screen of screens) {
        expect(screen.accounts).toEqual(all?.accounts);
        expect(screen.receivables).toEqual(all?.receivables);
        expect(screen.payables).toEqual(all?.payables);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("carries a November receipt into December Accounts CSV", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T03:00:00Z"));
    try {
      db.exec(`
        delete from cash_voucher_line;
        delete from cash_voucher where id != 'pt-1';
        delete from cash_transfer;
        update account_opening_balance set opening_balance = 0;
        update cash_voucher set amount = 100, created_at = ${NOV} where id = 'pt-1';
      `);
      for (const [period, opening, movements] of [
        ["month", 100, 0],
        ["today", 100, 0],
        ["last_month", 0, 1],
        ["all", 0, 1],
      ] as const) {
        const screen = await bodyOf<ScreenBody>(
          await callRoute(env, "/api/money/screen?period=" + period),
        );
        const rows = accountExportRows(
          screen.accounts.items,
          screen.vouchers,
          screen.transfers,
          screen.periodOpeningBalances,
        ).filter((row) => row.account === "cash");
        expect(rows.find((row) => row.date === "")?.inbound).toBe(opening);
        expect(rows.filter((row) => row.date !== "")).toHaveLength(movements);
        expect(
          rows.reduce(
            (sum, row) => sum + (row.inbound ?? 0) - (row.outbound ?? 0),
            0,
          ),
        ).toBe(100);
        expect(
          screen.accounts.items.find((item) => item.account === "cash")
            ?.balance,
        ).toBe(100);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the screen reads and shared sales/supply batch reads within budget", async () => {
    const tracked = trackQueries(env);
    const response = await callRoute(
      tracked.env,
      "/api/money/screen?period=all",
    );
    expect(response.status).toBe(200);
    // Four concurrent D1 batches (no duplicate or serial read):
    // 11 screen statements, 15 sales order views, 4 purchase-order records, 2 print-job records.
    expect(tracked.log.batches).toHaveLength(4);
    expect(
      tracked.log.batches
        .map((batch) => batch.sqls.length)
        .sort((a, b) => a - b),
    ).toEqual([2, 4, 11, 15]);
    expect(tracked.log.batches.some((batch) => batch.sqls.length === 11)).toBe(
      true,
    );
    expect(tracked.log.queries.length).toBeLessThanOrEqual(32);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+material\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+cash_transfer\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+account_opening_balance\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
  });

  it("refuses without a session or without the money desk before reading data", async () => {
    holders.session = null;
    const anonymous = trackQueries(env);
    const unauthorized = await callRoute(anonymous.env, "/api/money/screen");
    expect(unauthorized.status).toBe(401);
    expect(await bodyOf<{ error: string }>(unauthorized)).toEqual({
      error: "unauthorized",
    });
    expect(anonymous.log.queries).toHaveLength(0);

    signIn("sales");
    const forbiddenTracked = trackQueries(env);
    const forbidden = await callRoute(
      forbiddenTracked.env,
      "/api/money/screen",
    );
    expect(forbidden.status).toBe(403);
    expect(await bodyOf<{ error: string }>(forbidden)).toEqual({
      error: "no_permission",
    });
    expect(forbiddenTracked.log.queries).toHaveLength(0);
  });
});

describe("GET /api/money/blowing-screen", () => {
  it("matches the legacy month board, purchases, outputs, active materials, partners, and people", async () => {
    const legacyBoard = await bodyOf<BoardBody>(
      await callRoute(env, "/api/money/board?month=2026-11"),
    );
    const response = await callRoute(
      env,
      "/api/money/blowing-screen?month=2026-11",
    );
    expect(response.status).toBe(200);
    const screen = await bodyOf<BlowingScreenBody>(response);
    const { partners, people, materials, outputs, purchases, ...board } =
      screen;
    expect(board).toEqual(legacyBoard);
    expect(screen.blowingInternalDebts.total).toBe(6_480_000);
    expect(partners.map((partner) => partner.id)).toEqual([
      "partner-customer",
      "partner-prepaid",
      "partner-supplier",
      "partner-silk",
    ]);
    expect(people).toHaveLength(3);
    expect(materials.map((material) => material.id)).toEqual([
      "material-film",
      "material-chem",
    ]);
    expect(materials[0]).toMatchObject({
      code: "NVL-00001",
      name: "Mang thoi PE",
      fullName: "MÀNG THỔI PE",
      group: "film",
      unit: "kg",
    });
    expect(outputs).toEqual([
      {
        id: "output-1",
        code: "SL-2611-001",
        materialId: "material-film",
        materialName: "Mang thoi PE",
        materialFullName: "MÀNG THỔI PE",
        quantity: 500,
        note: "Ca sang",
        createdBy: "employee-accountant",
        createdAt: new Date(NOV * 1000).toISOString(),
        month: "2026-11",
      },
    ]);
    expect(purchases).toEqual(await filmPurchaseViews(env));
  });

  it("keeps the blowing screen reads and shared sales/supply batch reads within budget", async () => {
    const tracked = trackQueries(env);
    const response = await callRoute(
      tracked.env,
      "/api/money/blowing-screen?month=2026-11",
    );
    expect(response.status).toBe(200);
    // Four concurrent D1 batches (no duplicate or serial read):
    // 13 blowing screen statements, 15 sales order views, 4 purchase-order records, 2 print-job records.
    expect(tracked.log.batches).toHaveLength(4);
    expect(
      tracked.log.batches
        .map((batch) => batch.sqls.length)
        .sort((a, b) => a - b),
    ).toEqual([2, 4, 13, 15]);
    expect(tracked.log.batches.some((batch) => batch.sqls.length === 13)).toBe(
      true,
    );
    expect(tracked.log.queries.length).toBeLessThanOrEqual(34);
    expect(tracked.log.queries.every((query) => query.params <= 100)).toBe(
      true,
    );
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+material\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+blowing_output\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
    expect(
      tracked.log.queries.filter((query) =>
        /\bfrom\s+film_purchase\b/i.test(query.sql),
      ),
    ).toHaveLength(1);
  });

  it("refuses unauthorized and forbidden roles with the same 401/403 answers", async () => {
    holders.session = null;
    const anonymous = trackQueries(env);
    const unauthorized = await callRoute(
      anonymous.env,
      "/api/money/blowing-screen",
    );
    expect(unauthorized.status).toBe(401);
    expect(anonymous.log.queries).toHaveLength(0);

    signIn("workshop_manager");
    const forbiddenTracked = trackQueries(env);
    const forbidden = await callRoute(
      forbiddenTracked.env,
      "/api/money/blowing-screen",
    );
    expect(forbidden.status).toBe(403);
    expect(forbiddenTracked.log.queries).toHaveLength(0);
  });
});
