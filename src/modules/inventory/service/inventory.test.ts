import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as {
    actor: { userId: string; phone: null; name: string };
    role: string;
    employeeId: string;
  } | null,
}));

vi.mock("../../access/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../access/public.ts")>(
    "../../access/public.ts",
  );
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

import {
  createPurchaseOrderRecord,
  receiveGoods,
} from "../../supply/public.ts";
import { adjustStock } from "./adjust.ts";
import { stockBalance } from "./balances.ts";
import { identityOf } from "./items.ts";
import { stockCard } from "./stock-card.ts";
import { labelFor } from "../../../labels/index.ts";
import { stockErrorLabel } from "../views/StockCardDrawer.tsx";

type BalanceRow = {
  id: string;
  warehouse: string;
  name: string;
  group: string;
  unit: string;
  openingQuantity: number;
  inQuantity: number;
  outQuantity: number;
  closingQuantity: number;
  incomingQuantity: number;
  unitPrice: number | null;
  closingValue: number | null;
  status: string;
  minStock: number | null;
};

type CardRow = {
  move: string;
  referenceCode: string;
  quantity: number;
  runningBalance: number;
};

type Adjustment = {
  code: string;
  itemId: string;
  delta: number;
  bookQuantity: number;
  actualQuantity: number;
};

let db: DatabaseSync;
let env: Env;

const NOW = new Date();
const T = Math.floor(NOW.getTime() / 1000) - 3600;
const ACTOR: Actor = {
  userId: "user-accountant",
  phone: null,
  name: "accountant",
};

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function request(
  query = "",
  init: { body?: unknown; method?: string; itemId?: string } = {},
): Request {
  const route =
    init.itemId === undefined
      ? "/api/inventory/stock-balance"
      : `/api/inventory/stock-card/${init.itemId}`;
  return new Request(`http://local${route}${query}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json" },
    body: init.body === undefined ? null : JSON.stringify(init.body),
  });
}

async function answered(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

function material(
  id: string,
  name: string,
  unit: string,
  group = "film",
): void {
  db.exec(
    `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
      `('${id}', 'NVL-${id}', '${name}', '${name.toLocaleLowerCase("vi")}', '${group}', '${unit}', 'active', 1, 1)`,
  );
}

function product(id: string, name: string, group = "tui_ngcs"): void {
  const ngcs = group === "tui_ngcs";
  db.exec(
    `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, size_class, colour, status, created_at, updated_at) values ` +
      `('${id}', 'SP-${id}', '${name}', '${name.toLocaleLowerCase("vi")}', '${group}', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', ${ngcs ? "'large'" : "null"}, ${ngcs ? "'red'" : "null"}, 'active', 1, 1)`,
  );
}

function minStock(itemId: string, warehouse: string, value: number): void {
  db.exec(
    `insert into stock_min_stock (item_id, warehouse, min_stock) values ('${itemId}', '${warehouse}', ${value})`,
  );
}

function ledger(input: {
  materialId?: string | null;
  productId?: string | null;
  warehouse?: string;
  unit: string;
  micros: number;
  move?: string;
  referenceType?: string;
  referenceId?: string;
  referenceLineId?: string | null;
  at?: number;
}): void {
  db.exec(
    `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, reference_line_id, created_by, created_at) values ` +
      `('${crypto.randomUUID()}', '${input.move ?? "receipt"}', ${input.materialId === undefined || input.materialId === null ? "null" : `'${input.materialId}'`}, ` +
      `${input.productId === undefined || input.productId === null ? "null" : `'${input.productId}'`}, '${input.warehouse ?? "van_phat"}', '${input.unit}', ${input.micros}, ` +
      `'${input.referenceType ?? "receipt"}', '${input.referenceId ?? "reference"}', ${input.referenceLineId === undefined || input.referenceLineId === null ? "null" : `'${input.referenceLineId}'`}, 'employee-accountant', ${input.at ?? T})`,
  );
}

function seedLegacyNegativeLedger(input: {
  materialId?: string | null;
  productId?: string | null;
  warehouse?: string;
  unit: string;
  micros: number;
  move?: string;
}): void {
  db.exec("DROP TRIGGER IF EXISTS stock_ledger_entry_nonnegative");
  ledger({ ...input, referenceType: "receipt", referenceId: "legacy" });
}

function purchaseOrder(input: {
  id: string;
  unit: string;
  lineId: string;
  materialId?: string | null;
  productId?: string | null;
  kind: string;
  orderedMicros: number;
  unitPrice: number;
  closed?: boolean;
}): void {
  db.exec(
    `insert into purchase_order (id, code, origin, supplier_id, unit, closed_at, created_by, created_at, updated_at) values ` +
      `('${input.id}', 'PO-${input.id}', 'stock', 'supplier-1', '${input.unit}', ${input.closed === true ? 2 : "null"}, 'employee-accountant', 1, 1)`,
  );
  db.exec(
    `insert into purchase_order_line (id, purchase_order_id, position, kind, material_id, product_id, name, unit, quantity_micros, unit_price, created_at, updated_at) values ` +
      `('${input.lineId}', '${input.id}', 1, '${input.kind}', ${input.materialId === undefined || input.materialId === null ? "null" : `'${input.materialId}'`}, ` +
      `${input.productId === undefined || input.productId === null ? "null" : `'${input.productId}'`}, 'Line', 'meter', ${input.orderedMicros}, ${input.unitPrice}, 1, 1)`,
  );
}

function receiptLine(
  id: string,
  purchaseOrderId: string,
  purchaseOrderLineId: string,
): string {
  db.exec(
    `insert into receipt (id, code, purchase_order_id, state, posted_by, posted_at, created_by, created_at, updated_at) values ` +
      `('${id}', 'PN-${id}', '${purchaseOrderId}', 'receipt_done', 'employee-accountant', 3, 'employee-accountant', 3, 3)`,
  );
  db.exec(
    `insert into receipt_line (id, receipt_id, purchase_order_line_id, quantity_micros, created_at) values ` +
      `('${id}', '${id}', '${purchaseOrderLineId}', 1000000, 3)`,
  );
  return id;
}

function receipt(input: {
  id: string;
  purchaseOrderId: string;
  lineId: string;
  micros: number;
}): void {
  db.exec(
    `insert into receipt (id, code, purchase_order_id, state, posted_by, posted_at, created_by, created_at, updated_at) values ` +
      `('${input.id}', 'PN-${input.id}', '${input.purchaseOrderId}', 'receipt_done', 'employee-accountant', 3, 'employee-accountant', 3, 3)`,
  );
  db.exec(
    `insert into receipt_line (id, receipt_id, purchase_order_line_id, quantity_micros, created_at) values ` +
      `('line-${input.id}', '${input.id}', '${input.lineId}', ${input.micros}, 3)`,
  );
}

async function balance(query = ""): Promise<BalanceRow[]> {
  signIn("accountant");
  const answer = await answered(await stockBalance(env, request(query)));
  return answer.rows as BalanceRow[];
}

function rowOf(
  rows: readonly BalanceRow[],
  id: string,
  warehouse = "van_phat",
): BalanceRow {
  const found = rows.find(
    (row) => row.id === id && row.warehouse === warehouse,
  );
  if (found === undefined) throw new Error(`no row for ${id} in ${warehouse}`);
  return found;
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-inventory-"));
  db.exec("pragma foreign_keys = on");
});

describe("inventory screen access", () => {
  it("opens the balance and the card to director and accountant only", async () => {
    material("m-1", "Mang PET", "meter");
    ledger({ materialId: "m-1", unit: "meter", micros: 1_000_000 });
    for (const role of ["director", "accountant"] as const) {
      signIn(role);
      expect((await stockBalance(env, request())).status).toBe(200);
      expect(
        (
          await stockCard(
            env,
            request("?warehouse=van_phat", { itemId: "m-1" }),
            "m-1",
          )
        ).status,
      ).toBe(200);
    }
    for (const role of ["sales", "workshop_manager"] as const) {
      signIn(role);
      expect((await stockBalance(env, request())).status).toBe(403);
      expect(
        (
          await stockCard(
            env,
            request("?warehouse=van_phat", { itemId: "m-1" }),
            "m-1",
          )
        ).status,
      ).toBe(403);
    }
    holders.session = null;
    expect((await stockBalance(env, request())).status).toBe(401);
  });

  it("refuses an adjust without the adjustment action", async () => {
    material("m-1", "Mang PET", "meter");
    for (const role of ["sales", "workshop_manager"] as const) {
      signIn(role);
      const response = await adjustStock(
        env,
        request("", {
          body: { itemId: "m-1", warehouse: "van_phat", actualQuantity: 3 },
        }),
      );
      expect(response.status).toBe(403);
    }
  });
});

describe("stock balance", () => {
  it("sorts zero rows below stocked rows and searches inside both tiers", async () => {
    material("m-a", "A film", "meter");
    material("m-b", "B film", "meter");
    material("m-c", "C film", "meter");
    ledger({ materialId: "m-a", unit: "meter", micros: 5_000_000 });
    ledger({ materialId: "m-b", unit: "meter", micros: 5_000_000 });
    ledger({
      materialId: "m-b",
      unit: "meter",
      micros: -5_000_000,
      move: "issue",
    });
    ledger({ materialId: "m-c", unit: "meter", micros: 3_000_000 });

    const rows = await balance();
    expect(rows.map((row) => row.name)).toEqual(["A film", "C film", "B film"]);
    expect(rowOf(rows, "m-b").closingQuantity).toBe(0);
    expect(rowOf(rows, "m-b").status).toBe("out_of_stock");

    const searched = await balance("?search=B%20film");
    expect(searched.map((row) => row.name)).toEqual(["B film"]);
  });

  it("exposes film width/thickness and filters plain_film by multi-token queries", async () => {
    db.exec(
      "insert into material (id, code, name, name_key, material_group, material_unit, width_mm, thickness_mic, is_offcut, status, created_at, updated_at) values " +
        "('f-pet-300', 'NVL-F1', 'Màng PET trong', 'mang pet trong', 'film', 'meter', 300, 12, 1, 'active', 1, 1), " +
        "('f-pe-285', 'NVL-F2', 'Màng PE sữa', 'mang pe sua', 'film', 'meter', 285, 60, 1, 'active', 1, 1), " +
        "('f-pet-620', 'NVL-F3', 'Màng PET nguyên', 'mang pet nguyen', 'film', 'meter', 620, 12, 0, 'active', 1, 1)",
    );
    ledger({ materialId: "f-pet-300", unit: "meter", micros: 120_000_000 });
    ledger({ materialId: "f-pe-285", unit: "meter", micros: 80_000_000 });
    ledger({ materialId: "f-pet-620", unit: "meter", micros: 500_000_000 });

    const allFilm = await balance("?group=plain_film");
    expect(allFilm).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "f-pet-300",
          widthMm: 300,
          thicknessMic: 12,
          isOffcut: true,
        }),
        expect.objectContaining({
          id: "f-pe-285",
          widthMm: 285,
          thicknessMic: 60,
          isOffcut: true,
        }),
      ]),
    );
    expect(
      (await balance("?group=plain_film&search=PET%20300")).map((r) => r.id),
    ).toEqual(["f-pet-300"]);
    expect(
      (await balance("?group=plain_film&search=PE%20285")).map((r) => r.id),
    ).toEqual(["f-pe-285"]);
    expect(
      (await balance("?group=plain_film&search=12mic")).map((r) => r.id),
    ).toEqual(["f-pet-620", "f-pet-300"]);
  });

  it("keeps the two warehouses independent and computes a running balance per warehouse", async () => {
    material("m-1", "Mang PET", "meter");
    ledger({ materialId: "m-1", unit: "meter", micros: 10_000_000, at: T });
    ledger({
      materialId: "m-1",
      unit: "meter",
      micros: -4_000_000,
      move: "issue",
      at: T + 1,
    });
    ledger({
      materialId: "m-1",
      warehouse: "blowing_machine",
      unit: "meter",
      micros: 7_000_000,
      at: T,
    });
    ledger({
      materialId: "m-1",
      warehouse: "blowing_machine",
      unit: "meter",
      micros: -2_000_000,
      move: "issue",
      at: T + 1,
    });

    const rows = await balance();
    expect(rowOf(rows, "m-1").closingQuantity).toBe(6);
    expect(rowOf(rows, "m-1", "blowing_machine").closingQuantity).toBe(5);
    expect(rowOf(rows, "m-1", "blowing_machine").group).toBe("blowing_machine");

    signIn("accountant");
    const card = await answered(
      await stockCard(
        env,
        request("?warehouse=van_phat", { itemId: "m-1" }),
        "m-1",
      ),
    );
    expect((card.rows as CardRow[]).map((row) => row.quantity)).toEqual([
      -4, 10,
    ]);
    expect((card.rows as CardRow[]).map((row) => row.runningBalance)).toEqual([
      6, 10,
    ]);
  });

  it("derives the weighted average cost and leaves an unpriced item null", async () => {
    material("m-priced", "Mang in", "meter");
    material("m-unpriced", "Mang trong", "meter");
    purchaseOrder({
      id: "po-a",
      unit: "van_phat",
      lineId: "pol-a",
      materialId: "m-priced",
      kind: "plain_film",
      orderedMicros: 10_000_000,
      unitPrice: 5000,
    });
    purchaseOrder({
      id: "po-b",
      unit: "van_phat",
      lineId: "pol-b",
      materialId: "m-priced",
      kind: "plain_film",
      orderedMicros: 30_000_000,
      unitPrice: 7000,
    });
    ledger({
      materialId: "m-priced",
      unit: "meter",
      micros: 10_000_000,
      referenceLineId: receiptLine("rl-a", "po-a", "pol-a"),
    });
    ledger({
      materialId: "m-priced",
      unit: "meter",
      micros: 30_000_000,
      referenceLineId: receiptLine("rl-b", "po-b", "pol-b"),
    });
    ledger({
      materialId: "m-unpriced",
      unit: "meter",
      micros: 8_000_000,
      referenceType: "print_job",
      referenceId: "job-1",
    });

    const rows = await balance();
    expect(rowOf(rows, "m-priced").unitPrice).toBe(6500);
    expect(rowOf(rows, "m-priced").closingValue).toBe(260_000);
    expect(rowOf(rows, "m-unpriced").unitPrice).toBeNull();
    expect(rowOf(rows, "m-unpriced").closingValue).toBeNull();
  });

  it("reads a weighted cost from a receipt posted through the goods receipt service", async () => {
    material("m-1", "Mang PET", "meter");
    const record = await createPurchaseOrderRecord(
      env,
      ACTOR,
      "employee-accountant",
      {
        origin: "stock",
        salesOrderId: null,
        supplierId: "supplier-1",
        unit: "van_phat",
        note: null,
        lines: [
          {
            id: null,
            kind: "plain_film",
            materialId: "m-1",
            productId: null,
            salesOrderLineId: null,
            name: "Mang PET",
            fullName: null,
            unit: "meter",
            quantityMicros: 100_000_000,
            unitPrice: 5000,
          },
        ],
      },
      NOW,
    );
    const line = record.lines[0];
    if (line === undefined) throw new Error("the purchase order holds no line");
    await receiveGoods(
      env,
      ACTOR,
      "employee-accountant",
      record,
      {
        lines: [{ purchaseOrderLineId: line.id, quantityMicros: 40_000_000 }],
        note: null,
        post: true,
      },
      NOW,
    );

    const rows = await balance();
    expect(rowOf(rows, "m-1").closingQuantity).toBe(40);
    expect(rowOf(rows, "m-1").unitPrice).toBe(5000);
    expect(rowOf(rows, "m-1").closingValue).toBe(200_000);
  });

  it("shows a zero row for an item that only has an active purchase order", async () => {
    material("m-stock", "A stock", "meter");
    material("m-incoming", "B incoming", "meter");
    ledger({ materialId: "m-stock", unit: "meter", micros: 5_000_000 });
    purchaseOrder({
      id: "po-1",
      unit: "van_phat",
      lineId: "pol-1",
      materialId: "m-incoming",
      kind: "plain_film",
      orderedMicros: 60_000_000,
      unitPrice: 5000,
    });

    const rows = await balance();
    expect(rows.map((row) => row.name)).toEqual(["A stock", "B incoming"]);
    const incoming = rowOf(rows, "m-incoming");
    expect(incoming.closingQuantity).toBe(0);
    expect(incoming.openingQuantity).toBe(0);
    expect(incoming.incomingQuantity).toBe(60);
    expect(incoming.unitPrice).toBeNull();
    expect(incoming.status).toBe("out_of_stock");
  });

  it("counts only active purchase orders as incoming", async () => {
    material("m-1", "Mang PET", "meter");
    purchaseOrder({
      id: "po-partial",
      unit: "van_phat",
      lineId: "pol-partial",
      materialId: "m-1",
      kind: "plain_film",
      orderedMicros: 100_000_000,
      unitPrice: 5000,
    });
    receipt({
      id: "r-1",
      purchaseOrderId: "po-partial",
      lineId: "pol-partial",
      micros: 40_000_000,
    });
    ledger({
      materialId: "m-1",
      unit: "meter",
      micros: 40_000_000,
      referenceId: "r-1",
      referenceLineId: "pol-partial",
    });
    purchaseOrder({
      id: "po-closed",
      unit: "van_phat",
      lineId: "pol-closed",
      materialId: "m-1",
      kind: "plain_film",
      orderedMicros: 50_000_000,
      unitPrice: 5000,
      closed: true,
    });

    const rows = await balance();
    expect(rowOf(rows, "m-1").closingQuantity).toBe(40);
    expect(rowOf(rows, "m-1").incomingQuantity).toBe(60);
  });

  it("applies the min stock thresholds per item x warehouse, with out of stock winning", async () => {
    material("m-out-null", "A out", "meter");
    material("m-in-null", "B in", "meter");
    material("m-low", "C low", "meter");
    material("m-in-min", "D in min", "meter");
    material("m-out-min", "E out min", "meter");
    material("m-split", "F split", "meter");
    ledger({ materialId: "m-out-null", unit: "meter", micros: 5_000_000 });
    ledger({
      materialId: "m-out-null",
      unit: "meter",
      micros: -5_000_000,
      move: "issue",
    });
    ledger({ materialId: "m-in-null", unit: "meter", micros: 5_000_000 });
    ledger({ materialId: "m-low", unit: "meter", micros: 10_000_000 });
    ledger({ materialId: "m-in-min", unit: "meter", micros: 11_000_000 });
    ledger({ materialId: "m-out-min", unit: "meter", micros: 20_000_000 });
    ledger({
      materialId: "m-out-min",
      unit: "meter",
      micros: -20_000_000,
      move: "issue",
    });
    ledger({ materialId: "m-split", unit: "meter", micros: 5_000_000 });
    ledger({
      materialId: "m-split",
      warehouse: "blowing_machine",
      unit: "meter",
      micros: 5_000_000,
    });
    minStock("m-low", "van_phat", 10);
    minStock("m-in-min", "van_phat", 10);
    minStock("m-out-min", "van_phat", 10);
    minStock("m-split", "van_phat", 10);
    minStock("m-split", "blowing_machine", 3);

    const rows = await balance();
    expect(rowOf(rows, "m-out-null").status).toBe("out_of_stock");
    expect(rowOf(rows, "m-in-null").status).toBe("in_stock");
    expect(rowOf(rows, "m-low").status).toBe("low_stock");
    expect(rowOf(rows, "m-in-min").status).toBe("in_stock");
    expect(rowOf(rows, "m-out-min").status).toBe("out_of_stock");
    expect(rowOf(rows, "m-low").minStock).toBe(10);
    expect(rowOf(rows, "m-split").status).toBe("low_stock");
    expect(rowOf(rows, "m-split").minStock).toBe(10);
    expect(rowOf(rows, "m-split", "blowing_machine").status).toBe("in_stock");
    expect(rowOf(rows, "m-split", "blowing_machine").minStock).toBe(3);
  });

  it("reports scrap as scrap in van_phat and as blowing_machine in the blowing warehouse", async () => {
    material("m-scrap", "Phe lieu", "kg", "scrap");
    ledger({
      materialId: "m-scrap",
      unit: "kg",
      micros: 4_000_000,
      move: "scrap_in",
    });
    ledger({
      materialId: "m-scrap",
      warehouse: "blowing_machine",
      unit: "kg",
      micros: 2_000_000,
      move: "scrap_in",
    });
    const vanPhat = await balance("?group=scrap");
    expect(vanPhat.map((row) => row.id)).toEqual(["m-scrap"]);
    expect(rowOf(vanPhat, "m-scrap").group).toBe("scrap");
    const blowing = await balance("?group=blowing_machine");
    expect(blowing.map((row) => row.id)).toEqual(["m-scrap"]);
    expect(rowOf(blowing, "m-scrap", "blowing_machine").group).toBe(
      "blowing_machine",
    );
  });

  it("reports a ready-made pouch as the pouch group and a blowing stock as its own group", async () => {
    product("p-1", "Tui NGCS lon");
    material("m-2", "Hat nhua", "kg");
    ledger({ productId: "p-1", unit: "piece", micros: 12_000_000 });
    ledger({
      materialId: "m-2",
      warehouse: "blowing_machine",
      unit: "kg",
      micros: 4_000_000,
    });

    const rows = await balance("?group=pouch_ngcs");
    expect(rows.map((row) => row.id)).toEqual(["p-1"]);
    expect(rows[0]?.group).toBe("pouch_ngcs");
    const blowing = await balance("?group=blowing_machine");
    expect(blowing.map((row) => row.id)).toEqual(["m-2"]);
  });

  it("ignores an unknown group instead of refusing the balance", async () => {
    material("m-1", "Mang PET", "meter");
    ledger({ materialId: "m-1", unit: "meter", micros: 1_000_000 });
    const rows = await balance("?group=khong_co_nhom_nay");
    expect(rows.map((row) => row.id)).toEqual(["m-1"]);
  });
});

describe("stock groups (Van Phat split)", () => {
  beforeEach(() => {
    material("m-printed", "Mang in 888", "meter", "film");
    material("m-plain", "Mang PE", "meter", "film");
    material("m-glue", "Keo ghep", "kg", "chemical");
    material("m-spout", "Voi 10mm", "piece", "accessory");
    material("m-carton", "Thung carton", "piece", "packaging");
    material("m-scr", "Phe lieu mang", "kg", "scrap");
    product("p-1", "Tui NGCS lon");
    ledger({
      materialId: "m-printed",
      productId: "p-1",
      unit: "meter",
      micros: 9_000_000,
    });
    ledger({ materialId: "m-plain", unit: "meter", micros: 8_000_000 });
    ledger({ materialId: "m-glue", unit: "kg", micros: 7_000_000 });
    ledger({ materialId: "m-spout", unit: "piece", micros: 6_000_000 });
    ledger({ materialId: "m-carton", unit: "piece", micros: 5_000_000 });
    ledger({
      materialId: "m-scr",
      unit: "kg",
      micros: 4_000_000,
      move: "scrap_in",
    });
    ledger({ productId: "p-1", unit: "piece", micros: 3_000_000 });
    ledger({
      materialId: "m-plain",
      warehouse: "blowing_machine",
      unit: "meter",
      micros: 2_000_000,
    });
  });

  it("classifies printed film, bulk film, supplies, and scrap without a schema change", async () => {
    const rows = await balance();
    expect(rowOf(rows, "m-printed:p-1").group).toBe("printed_film");
    expect(rowOf(rows, "m-printed:p-1").name).toContain("Tui NGCS lon");
    expect(rowOf(rows, "m-plain").group).toBe("plain_film");
    expect(rowOf(rows, "m-glue").group).toBe("supplies");
    expect(rowOf(rows, "m-spout").group).toBe("supplies");
    expect(rowOf(rows, "m-carton").group).toBe("supplies");
    expect(rowOf(rows, "m-scr").group).toBe("scrap");
    expect(rowOf(rows, "p-1").group).toBe("pouch_ngcs");
    expect(rowOf(rows, "m-plain", "blowing_machine").group).toBe(
      "blowing_machine",
    );
  });

  it("filters each of the six groups with zero cross-group leakage", async () => {
    const printed = await balance("?group=printed_film");
    expect(printed.map((row) => row.id)).toEqual(["m-printed:p-1"]);
    const plain = await balance("?group=plain_film");
    expect(plain.map((row) => row.id)).toEqual(["m-plain"]);
    const supplies = await balance("?group=supplies");
    expect(supplies.map((row) => row.id).sort()).toEqual([
      "m-carton",
      "m-glue",
      "m-spout",
    ]);
    const scrap = await balance("?group=scrap");
    expect(scrap.map((row) => row.id)).toEqual(["m-scr"]);
    const pouch = await balance("?group=pouch_ngcs");
    expect(pouch.map((row) => row.id)).toEqual(["p-1"]);
    const blowing = await balance("?group=blowing_machine");
    expect(blowing.map((row) => row.id)).toEqual(["m-plain"]);
  });

  it("refuses the removed group=material alias", async () => {
    signIn("accountant");
    const response = await stockBalance(env, request("?group=material"));
    expect(response.status).toBe(400);
    expect(await answered(response)).toEqual({ error: "invalid_group" });
  });

  it("reads a finished non-NGCS product with no material as printed_film", async () => {
    product("p-pouch", "Tui mang ghep", "laminated_pouch");
    ledger({ productId: "p-pouch", unit: "piece", micros: 1_000_000 });
    const rows = await balance();
    expect(rowOf(rows, "p-pouch").group).toBe("printed_film");
    const printed = await balance("?group=printed_film");
    expect(printed.map((row) => row.id).sort()).toEqual([
      "m-printed:p-1",
      "p-pouch",
    ]);
    const pouch = await balance("?group=pouch_ngcs");
    expect(pouch.map((row) => row.id)).toEqual(["p-1"]);
  });

  it("adjusts stock for a finished single-film pouch with no material", async () => {
    product("p-single", "Tui mang don", "single_film_pouch");
    signIn("accountant");
    const response = await adjustStock(
      env,
      request("", {
        body: {
          itemId: "p-single",
          warehouse: "van_phat",
          actualQuantity: 25,
          note: "Seed",
        },
      }),
    );
    expect(response.status).toBe(201);
    expect(rowOf(await balance(), "p-single").group).toBe("printed_film");
  });

  it("still refuses a row with neither a product nor a material group", async () => {
    let code = "";
    try {
      identityOf(
        { materials: new Map(), products: new Map() },
        "m-ghost",
        null,
        "van_phat",
        "meter",
      );
    } catch (error) {
      code = (error as { code?: string }).code ?? "";
    }
    expect(code).toBe("invalid_group");
  });
});

describe("stock card", () => {
  it("requires a warehouse and refuses an unknown item", async () => {
    material("m-1", "Mang PET", "meter");
    signIn("accountant");
    const missing = await answered(
      await stockCard(env, request("", { itemId: "m-1" }), "m-1"),
    );
    expect(missing.error).toBe("invalid_warehouse");
    const unknown = await answered(
      await stockCard(
        env,
        request("?warehouse=van_phat", { itemId: "nope" }),
        "nope",
      ),
    );
    expect(unknown.error).toBe("item_not_found");
  });

  it("reads one item x warehouse newest first, never hiding a move", async () => {
    material("m-1", "Mang PET", "meter");
    ledger({ materialId: "m-1", unit: "meter", micros: 10_000_000, at: T });
    ledger({
      materialId: "m-1",
      unit: "meter",
      micros: -3_000_000,
      move: "issue",
      at: T + 1,
    });
    ledger({
      materialId: "m-1",
      unit: "meter",
      micros: 2_000_000,
      move: "issue_return",
      at: T + 2,
    });
    signIn("accountant");
    const card = await answered(
      await stockCard(
        env,
        request("?warehouse=van_phat", { itemId: "m-1" }),
        "m-1",
      ),
    );
    expect((card.rows as CardRow[]).map((row) => row.move)).toEqual([
      "issue_return",
      "issue",
      "receipt",
    ]);
    expect((card.rows as CardRow[]).map((row) => row.runningBalance)).toEqual([
      9, 7, 10,
    ]);
  });
});

describe("inactive stock item", () => {
  it("keeps the card readable, marks it inactive, and refuses a count", async () => {
    material("m-1", "Mang PET", "meter");
    ledger({ materialId: "m-1", unit: "meter", micros: 10_000_000, at: T });
    db.exec("update material set status = 'inactive' where id = 'm-1'");
    signIn("accountant");

    const card = await answered(
      await stockCard(
        env,
        request("?warehouse=van_phat", { itemId: "m-1" }),
        "m-1",
      ),
    );
    expect(card.error).toBeUndefined();
    expect((card.item as { active: boolean }).active).toBe(false);
    expect(card.rows as CardRow[]).toHaveLength(1);

    const refused = await answered(
      await adjustStock(
        env,
        request("", {
          body: { itemId: "m-1", warehouse: "van_phat", actualQuantity: 12 },
        }),
      ),
    );
    expect(refused.error).toBe("item_inactive");
    expect(
      db.prepare("select count(*) as total from stock_adjustment").get(),
    ).toEqual({ total: 0 });
  });
});

describe("item identity", () => {
  it("refuses an item whose catalog and ledger both carry no unit", () => {
    expect(() =>
      identityOf(
        { materials: new Map(), products: new Map() },
        null,
        "product-ghost",
        "van_phat",
        null,
      ),
    ).toThrow(expect.objectContaining({ code: "item_unit_missing" }));
  });
});

describe("unknown wire codes", () => {
  it("maps unknown_error for a wire code outside the stock card set", () => {
    const fallback = stockErrorLabel("ma_khong_co_trong_switch");
    expect(fallback).toBe(labelFor("refusal", "unknown_error"));
    expect(fallback).not.toBe("");
    expect(stockErrorLabel("ma_khac_nua")).toBe(fallback);
    expect(fallback).not.toBe(stockErrorLabel("item_not_found"));
  });
});

describe("stock card error labels", () => {
  it("maps invalid_stock_window to its own label, not the default", async () => {
    material("m-1", "Mang PET", "meter");
    signIn("accountant");
    const badWindow = await answered(
      await stockCard(
        env,
        request("?warehouse=van_phat&from=khong-phai-ngay", { itemId: "m-1" }),
        "m-1",
      ),
    );
    expect(badWindow.error).toBe("invalid_window");
    if (typeof badWindow.error !== "string")
      throw new Error("expected a refusal code");
    expect(stockErrorLabel(badWindow.error)).toBe(
      labelFor("error", "invalid_stock_window"),
    );
    const missingItem = await answered(
      await stockCard(
        env,
        request("?warehouse=van_phat", { itemId: "nope" }),
        "nope",
      ),
    );
    expect(missingItem.error).toBe("item_not_found");
    const fallback = stockErrorLabel("khong_co_ma_nay");
    expect(stockErrorLabel("invalid_window")).not.toBe(fallback);
    expect(stockErrorLabel("item_not_found")).not.toBe(fallback);
  });

  it("maps stock_item_not_found to its own label, not the default", () => {
    const label = stockErrorLabel("item_not_found");
    expect(label).toBe(labelFor("error", "stock_item_not_found"));
    expect(label).not.toBe(stockErrorLabel("khong_co_ma_nay"));
    expect(stockErrorLabel("item_not_found")).toBe(label);
  });
});

describe("direct adjustment", () => {
  it("writes one adjustment row and one signed ledger row", async () => {
    material("m-1", "Mang PET", "meter");
    ledger({ materialId: "m-1", unit: "meter", micros: 10_000_000 });
    signIn("accountant");
    const first = await answered(
      await adjustStock(
        env,
        request("", {
          body: {
            itemId: "m-1",
            warehouse: "van_phat",
            actualQuantity: 12,
            note: "count",
          },
        }),
      ),
    );
    expect((first.adjustment as Adjustment).delta).toBe(2);
    const rows = db
      .prepare(
        "select move, quantity_micros from stock_ledger_entry order by rowid",
      )
      .all() as {
      move: string;
      quantity_micros: number;
    }[];
    expect(rows.map((row) => row.move)).toEqual(["receipt", "adjustment"]);
    expect(rows[1]?.quantity_micros).toBe(2_000_000);
    expect(
      db.prepare("select count(*) as n from stock_adjustment").get(),
    ).toEqual({ n: 1 });

    const second = await answered(
      await adjustStock(
        env,
        request("", {
          body: { itemId: "m-1", warehouse: "van_phat", actualQuantity: 7 },
        }),
      ),
    );
    expect((second.adjustment as Adjustment).bookQuantity).toBe(12);
    expect((second.adjustment as Adjustment).delta).toBe(-5);
  });

  it("allocates a KK code per month", async () => {
    material("m-1", "Mang PET", "meter");
    signIn("accountant");
    const body = { itemId: "m-1", warehouse: "van_phat", actualQuantity: 5 };
    const november = new Date("2026-11-19T05:00:00Z");
    const laterNovember = new Date("2026-11-20T05:00:00Z");
    const december = new Date("2026-12-02T05:00:00Z");
    expect(
      (
        (
          await answered(
            await adjustStock(env, request("", { body }), november),
          )
        ).adjustment as Adjustment
      ).code,
    ).toBe("KK-2611-001");
    const second = { itemId: "m-1", warehouse: "van_phat", actualQuantity: 8 };
    expect(
      (
        (
          await answered(
            await adjustStock(
              env,
              request("", { body: second }),
              laterNovember,
            ),
          )
        ).adjustment as Adjustment
      ).code,
    ).toBe("KK-2611-002");
    const third = { itemId: "m-1", warehouse: "van_phat", actualQuantity: 9 };
    expect(
      (
        (
          await answered(
            await adjustStock(env, request("", { body: third }), december),
          )
        ).adjustment as Adjustment
      ).code,
    ).toBe("KK-2612-001");
  });

  it("refuses a count on a negative ledger balance", async () => {
    material("m-1", "Mang PET", "meter");
    seedLegacyNegativeLedger({
      materialId: "m-1",
      unit: "meter",
      micros: -5_000_000,
      move: "issue",
    });
    signIn("accountant");
    const answer = await answered(
      await adjustStock(
        env,
        request("", {
          body: { itemId: "m-1", warehouse: "van_phat", actualQuantity: 0 },
        }),
      ),
    );
    expect(answer.error).toBe("negative_book_balance");
  });

  it("adjusts a printed-film pair", async () => {
    material("m-1", "Mang in", "meter");
    product("p-1", "Tui NGCS lon");
    ledger({
      materialId: "m-1",
      productId: "p-1",
      unit: "meter",
      micros: 10_000_000,
    });
    signIn("accountant");
    const answer = await answered(
      await adjustStock(
        env,
        request("", {
          body: { itemId: "m-1:p-1", warehouse: "van_phat", actualQuantity: 7 },
        }),
      ),
    );
    const adjustment = answer.adjustment as Adjustment;
    expect(adjustment.itemId).toBe("m-1:p-1");
    expect(adjustment.delta).toBe(-3);
    const row = db
      .prepare(
        "select material_id, product_id, quantity_micros, reference_type from stock_ledger_entry order by rowid desc limit 1",
      )
      .get();
    expect(row).toEqual({
      material_id: "m-1",
      product_id: "p-1",
      quantity_micros: -3_000_000,
      reference_type: "adjustment",
    });
  });

  it("refuses an unchanged count, a negative count, and an unknown item", async () => {
    material("m-1", "Mang PET", "meter");
    ledger({ materialId: "m-1", unit: "meter", micros: 10_000_000 });
    signIn("accountant");
    const unchanged = await answered(
      await adjustStock(
        env,
        request("", {
          body: { itemId: "m-1", warehouse: "van_phat", actualQuantity: 10 },
        }),
      ),
    );
    expect(unchanged.error).toBe("no_change");
    const negative = await answered(
      await adjustStock(
        env,
        request("", {
          body: { itemId: "m-1", warehouse: "van_phat", actualQuantity: -1 },
        }),
      ),
    );
    expect(negative.error).toBe("invalid_quantity");
    const unknown = await answered(
      await adjustStock(
        env,
        request("", {
          body: { itemId: "nope", warehouse: "van_phat", actualQuantity: 1 },
        }),
      ),
    );
    expect(unknown.error).toBe("item_not_found");
    const noWarehouse = await answered(
      await adjustStock(
        env,
        request("", { body: { itemId: "m-1", actualQuantity: 1 } }),
      ),
    );
    expect(noWarehouse.error).toBe("invalid_warehouse");
  });

  it("adjusts one warehouse without moving the other and leaves the cost alone", async () => {
    material("m-1", "Mang PET", "meter");
    purchaseOrder({
      id: "po-a",
      unit: "van_phat",
      lineId: "pol-a",
      materialId: "m-1",
      kind: "plain_film",
      orderedMicros: 10_000_000,
      unitPrice: 5000,
    });
    ledger({
      materialId: "m-1",
      unit: "meter",
      micros: 10_000_000,
      referenceLineId: receiptLine("rl-a", "po-a", "pol-a"),
    });
    ledger({
      materialId: "m-1",
      warehouse: "blowing_machine",
      unit: "meter",
      micros: 4_000_000,
    });
    signIn("director");
    await adjustStock(
      env,
      request("", {
        body: { itemId: "m-1", warehouse: "van_phat", actualQuantity: 6 },
      }),
    );
    const rows = await balance();
    expect(rowOf(rows, "m-1").closingQuantity).toBe(6);
    expect(rowOf(rows, "m-1", "blowing_machine").closingQuantity).toBe(4);
    expect(rowOf(rows, "m-1").unitPrice).toBe(5000);
  });
});
