import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import { hoChiMinhMonth } from "../../cash/public.ts";
import { listChanges, type Env } from "../../platform/public.ts";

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

import { purchaseBoard, purchaseScreen } from "./board.ts";
import { needOf, suggestLines } from "./suggest.ts";
import {
  cancelPurchaseOrder,
  closePurchaseOrder,
  createPurchaseOrder,
  editPurchaseOrder,
  getPurchaseOrder,
  suggestForSalesOrder,
  togglePurchaseOrderInvoiced,
} from "./orders.ts";
import {
  cancelPrintJob,
  createPrintJob,
  getPrintJob,
  returnPrintJob,
  togglePrintJobInvoiced,
} from "./print-jobs.ts";
import {
  cancelReceipt,
  createReceipt,
  createSupplierReturn,
  postReceipt,
} from "./receipts.ts";
import { readReturnPhoto, uploadReturnPhoto } from "./uploads.ts";

const SUPPLIER = "supplier-film";
const MATERIAL = "supplier-material";
const SILK = "supplier-silk";
const SILK_OTHER = "supplier-silk-other";
const SILK_RETIRED = "supplier-silk-retired";
const CUSTOMER = "customer-1";
const ROLL = "product-roll";
const NGCS = "product-ngcs";
const FILM = "material-film";
const ORDER = "order-1";
const ROLL_LINE = "sol-roll";
const NGCS_ORDER = "order-ngcs";
const NGCS_LINE = "sol-ngcs";

type Answer = { status: number; error?: string; [key: string]: unknown };
type Line = { id: string; quantity: number; netReceived: number };
type Receipt = { id: string; code: string; state: string; isReturn: boolean };
type Po = {
  id: string;
  code: string;
  state: string;
  subtotal: number;
  vat: number;
  amount: number;
  paid: number;
  payable: number;
  lines: Line[];
  receipts: Receipt[];
};

let db: DatabaseSync;
let env: Env;
const media = new Map<
  string,
  { bytes: Uint8Array; type: string; uploadedBy: string | null }
>();

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function req(
  body?: unknown,
  init: { type?: string; raw?: Uint8Array; length?: number } = {},
): Request {
  if (init.raw !== undefined) {
    const headers: Record<string, string> = {
      "content-type": init.type ?? "image/png",
    };
    if (init.length !== undefined)
      headers["content-length"] = String(init.length);
    return new Request("http://local/api/purchase", {
      method: "POST",
      headers,
      body: new Blob([init.raw as Uint8Array<ArrayBuffer>]),
    });
  }
  return new Request("http://local/api/purchase", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
}

async function answered(response: Response): Promise<Answer> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

function po(answer: Answer): Po {
  expect(answer.error).toBeUndefined();
  return answer.order as Po;
}

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);

function seed(): void {
  db.exec(
    `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, supplier_kind, status, created_at, updated_at) values ` +
      `('${CUSTOMER}', 'DT-00001', 'An Nhien', 'an nhien', 1, 'postpaid', 'employee-sales', 0, null, 'active', 1, 1), ` +
      `('${SUPPLIER}', 'DT-00002', 'NCC Mang', 'ncc mang', 0, 'postpaid', null, 1, 'printed_film', 'active', 1, 1), ` +
      `('${MATERIAL}', 'DT-00006', 'NCC Vat Tu', 'ncc vat tu', 0, 'postpaid', null, 1, 'material', 'active', 1, 1), ` +
      `('${SILK}', 'DT-00003', 'In Thanh Tung', 'in thanh tung', 0, 'credit', null, 1, 'silk', 'active', 1, 1), ` +
      `('${SILK_OTHER}', 'DT-00004', 'Xuong In Lua', 'xuong in lua', 0, 'credit', null, 1, 'silk', 'active', 1, 1), ` +
      `('${SILK_RETIRED}', 'DT-00005', 'In Thanh Tung Cu', 'in thanh tung cu', 0, 'credit', null, 1, 'silk', 'inactive', 1, 1)`,
  );
  db.exec(
    `insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values ` +
      `('${FILM}', 'NVL-00001', 'PET 12 mic', 'pet 12 mic', 'film', 'meter', 'active', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('${ROLL}', 'SP-00001', 'Cuon An Nhien', 'cuon an nhien', 'laminated_roll', 'rotogravure', null, null, null, '[]', 'none', null, 700, 350, null, null, 60, null, null, null, null, 40000, null, '${CUSTOMER}', 0, 'active', 1, 1), ` +
      `('${NGCS}', 'SP-00002', 'Tui NGCS lon', 'tui ngcs lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'red', 9400, 1000, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ('bom-1', '${ROLL}', '${FILM}', 1000000, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
      `('${ORDER}', 'DH-2611-001', '${CUSTOMER}', 'postpaid', 8, 'sale', 1, 1), ` +
      `('${NGCS_ORDER}', 'DH-2611-002', '${CUSTOMER}', 'postpaid', 8, 'sale', 2, 2)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
      `('${ROLL_LINE}', '${ORDER}', '${ROLL}', 'Cuon An Nhien', 'laminated_roll', 'rotogravure', 1000000000, 40000, '{}', 1, 1), ` +
      `('${NGCS_LINE}', '${NGCS_ORDER}', '${NGCS}', 'Tui NGCS lon', 'tui_ngcs', 'silk_screen', 500000000, 9400, '{}', 2, 2)`,
  );
}

beforeEach(() => {
  const opened = freshDatabase("v3-purchase-");
  db = opened.db;
  db.exec("pragma foreign_keys = on");
  media.clear();
  env = {
    ...opened.env,
    MEDIA: {
      async put(
        key: string,
        bytes: Uint8Array,
        options: {
          httpMetadata: { contentType: string };
          customMetadata?: { uploadedBy: string };
        },
      ) {
        media.set(key, {
          bytes,
          type: options.httpMetadata.contentType,
          uploadedBy: options.customMetadata?.uploadedBy ?? null,
        });
      },
      async head(key: string) {
        const stored = media.get(key);
        return stored === undefined
          ? null
          : {
              key,
              customMetadata:
                stored.uploadedBy === null
                  ? {}
                  : { uploadedBy: stored.uploadedBy },
            };
      },
      async get(key: string) {
        const stored = media.get(key);
        if (stored === undefined) return null;
        return {
          body: stored.bytes,
          httpMetadata: { contentType: stored.type },
          customMetadata:
            stored.uploadedBy === null ? {} : { uploadedBy: stored.uploadedBy },
        };
      },
    },
  } as unknown as Env;
  seed();
});

async function orderPurchase(quantity = 1000, unitPrice = 5000): Promise<Po> {
  signIn("accountant");
  const created = await answered(
    await createPurchaseOrder(
      env,
      req({
        origin: "order",
        salesOrderId: ORDER,
        supplierId: SUPPLIER,
        lines: [
          {
            kind: "printed_film",
            salesOrderLineId: ROLL_LINE,
            materialId: FILM,
            quantity,
            unitPrice,
          },
        ],
      }),
    ),
  );
  expect(created.status).toBe(201);
  return po(created);
}

async function receive(
  order: Po,
  quantity: number,
  draft = false,
): Promise<Po> {
  const body = { lines: [{ lineId: order.lines[0]?.id, quantity }], draft };
  return po(await answered(await createReceipt(env, req(body), order.id)));
}

function ledger(): { move: string; quantity_micros: number }[] {
  return db
    .prepare(
      "select move, quantity_micros from stock_ledger_entry order by rowid",
    )
    .all() as {
    move: string;
    quantity_micros: number;
  }[];
}

async function blowingPurchase(): Promise<Po> {
  const resin = "material-resin";
  db.exec(
    `insert into material (id, code, name, name_key, material_group, material_unit, kind, status, created_at, updated_at) values ` +
      `('${resin}', 'NVL-00091', 'Hat nhua', 'hat nhua', 'chemical', 'kg', 'resin', 'active', 1, 1)`,
  );
  signIn("accountant");
  const created = await answered(
    await createPurchaseOrder(
      env,
      req({
        origin: "stock",
        supplierId: MATERIAL,
        lines: [
          {
            kind: "accessory",
            materialId: resin,
            quantity: 10,
            unitPrice: 1_000,
          },
        ],
      }),
    ),
  );
  expect(created.status).toBe(201);
  return po(created);
}

function closeCurrentMonth(): string {
  const month = hoChiMinhMonth(new Date());
  db.exec(
    `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
      `('${month}', 0, 0, 0, 0, 0, 'employee-director', ${Math.floor(Date.now() / 1000)})`,
  );
  return month;
}

describe("purchase order refusals", () => {
  it("refuses an id that names no purchase order", async () => {
    signIn("accountant");
    const read = await answered(
      await getPurchaseOrder(env, req(), "po-missing"),
    );
    expect(read).toMatchObject({
      status: 404,
      error: "purchase_order_not_found",
    });
    const invoiced = await answered(
      await togglePurchaseOrderInvoiced(
        env,
        req({ invoiced: true }),
        "po-missing",
      ),
    );
    expect(invoiced).toMatchObject({
      status: 404,
      error: "purchase_order_not_found",
    });
  });

  it("refuses a non-boolean invoiced flag and any toggle on a cancelled order", async () => {
    const order = await blowingPurchase();
    const notBoolean = await answered(
      await togglePurchaseOrderInvoiced(
        env,
        req({ invoiced: "yes" }),
        order.id,
      ),
    );
    expect(notBoolean).toMatchObject({
      status: 400,
      error: "invalid_purchase_order_state",
    });

    const cancelled = po(
      await answered(
        await cancelPurchaseOrder(
          env,
          req({ reason: "nha cung cap dung" }),
          order.id,
        ),
      ),
    );
    expect(cancelled.state).toBe("cancel");
    const again = await answered(
      await togglePurchaseOrderInvoiced(env, req({ invoiced: true }), order.id),
    );
    expect(again).toMatchObject({
      status: 400,
      error: "invalid_purchase_order_state",
    });
    const stored = db
      .prepare("select invoiced, cancelled_at from purchase_order where id = ?")
      .get(order.id) as {
      invoiced: number;
      cancelled_at: number | null;
    };
    expect(stored.invoiced).toBe(0);
    expect(stored.cancelled_at).not.toBeNull();
  });

  it("persists, trims, and clears the invoice number note on a purchase order", async () => {
    const order = await orderPurchase();
    signIn("accountant");
    const badType = await answered(
      await togglePurchaseOrderInvoiced(
        env,
        req({ invoiced: true, invoiceNumber: 123 }),
        order.id,
      ),
    );
    expect(badType).toMatchObject({
      status: 400,
      error: "invalid_purchase_order_state",
    });

    const marked = await answered(
      await togglePurchaseOrderInvoiced(
        env,
        req({ invoiced: true, invoiceNumber: "  0005678  " }),
        order.id,
      ),
    );
    expect(marked.status).toBe(200);
    expect(
      db
        .prepare(
          "select invoiced, invoice_number from purchase_order where id = ?",
        )
        .get(order.id),
    ).toEqual({ invoiced: 1, invoice_number: "0005678" });
    const read = po(
      await answered(await getPurchaseOrder(env, req(), order.id)),
    );
    expect(
      (read as unknown as { invoiceNumber: string | null }).invoiceNumber,
    ).toBe("0005678");

    const kept = await answered(
      await togglePurchaseOrderInvoiced(env, req({ invoiced: true }), order.id),
    );
    expect(kept.status).toBe(200);
    expect(
      db
        .prepare("select invoice_number from purchase_order where id = ?")
        .get(order.id),
    ).toEqual({
      invoice_number: "0005678",
    });

    const cleared = await answered(
      await togglePurchaseOrderInvoiced(
        env,
        req({ invoiced: false }),
        order.id,
      ),
    );
    expect(cleared.status).toBe(200);
    expect(
      db
        .prepare(
          "select invoiced, invoice_number from purchase_order where id = ?",
        )
        .get(order.id),
    ).toEqual({
      invoiced: 0,
      invoice_number: null,
    });
    const changes = await listChanges(env, "purchase_order", order.id);
    expect(changes.map((entry) => entry.field)).toContain("invoice_number");
  });

  it("rejects invoiced=true without a non-empty invoice number on a purchase order", async () => {
    const order = await orderPurchase();
    signIn("accountant");
    for (const body of [
      { invoiced: true },
      { invoiced: true, invoiceNumber: null },
      { invoiced: true, invoiceNumber: "" },
      { invoiced: true, invoiceNumber: "   " },
    ]) {
      const refused = await answered(
        await togglePurchaseOrderInvoiced(env, req(body), order.id),
      );
      expect(refused).toMatchObject({
        status: 400,
        error: "invalid_purchase_order_state",
      });
    }
    expect(
      db
        .prepare(
          "select invoiced, invoice_number from purchase_order where id = ?",
        )
        .get(order.id),
    ).toEqual({ invoiced: 0, invoice_number: null });

    const marked = await answered(
      await togglePurchaseOrderInvoiced(
        env,
        req({ invoiced: true, invoiceNumber: "  HD-00456  " }),
        order.id,
      ),
    );
    expect(marked.status).toBe(200);
    expect(
      db
        .prepare(
          "select invoiced, invoice_number from purchase_order where id = ?",
        )
        .get(order.id),
    ).toEqual({ invoiced: 1, invoice_number: "HD-00456" });
  });

  it("refuses an id that names no receipt", async () => {
    signIn("accountant");
    const posted = await answered(
      await postReceipt(env, req(), "receipt-missing"),
    );
    expect(posted).toMatchObject({ status: 404, error: "receipt_not_found" });
    const cancelled = await answered(
      await cancelReceipt(env, req(), "receipt-missing"),
    );
    expect(cancelled).toMatchObject({
      status: 404,
      error: "receipt_not_found",
    });
  });
});

describe("purchase screen access", () => {
  it("opens the board to director and accountant only", async () => {
    for (const role of ["director", "accountant"] as const) {
      signIn(role);
      expect((await answered(await purchaseBoard(env, req()))).status).toBe(
        200,
      );
    }
    for (const role of ["sales", "workshop_manager"] as const) {
      signIn(role);
      expect((await answered(await purchaseBoard(env, req()))).status).toBe(
        403,
      );
    }
    holders.session = null;
    expect((await answered(await purchaseBoard(env, req()))).status).toBe(401);
  });
});

describe("order-driven purchase orders", () => {
  it("suggests printed film with waste and books a PO with VAT", async () => {
    signIn("accountant");
    const suggestion = await answered(
      await suggestForSalesOrder(env, req(), ORDER),
    );
    expect(suggestion.lines).toEqual([
      expect.objectContaining({
        kind: "printed_film",
        materialId: FILM,
        unit: "meter",
        quantity: 1020,
      }),
    ]);
    const order = await orderPurchase();
    expect(order.code).toMatch(/^PO-\d{4}-\d{3}$/);
    expect(order.state).toBe("ordered");
    expect(order.amount).toBe(5_400_000);

    const board = await answered(await purchaseBoard(env, req()));
    const queue = board.orderQueue as { kind: string }[];
    expect(queue.map((row) => row.kind)).toEqual(["purchase_order"]);
    const silk = board.silkOrders as {
      kind: string;
      unitPrice: number | null;
    }[];
    expect(silk).toEqual([
      expect.objectContaining({ kind: "order_line", unitPrice: 1000 }),
    ]);
  });

  it("carries the creator short name and the source order header on the view", async () => {
    db.exec(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('user-employee-accountant', 'Hoàng', 'accountant@x.invalid', 0, 0, 0);` +
        `insert into employee (id, code, name, full_name, phone, role, must_change_password, user_id, status, created_at) values ` +
        `('employee-accountant', 'NV-00001', 'Hoàng', 'Nguyễn Văn Hoàng', '0901000002', 'accountant', 0, 'user-employee-accountant', 'active', 1)`,
    );
    db.exec(
      `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
        `('product-pouch', 'SP-00003', 'Tui ghep', 'tui ghep', 'laminated_pouch', 'rotogravure', 'stand_up_pouch', 'none', 'open', '[]', 'none', null, 700, 350, null, null, 60, null, null, null, null, 50000, null, null, 0, 'active', 3, 3)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, order_type, design_file_key, state, created_at, updated_at) values ` +
        `('order-pouch', 'DH-2611-003', '${CUSTOMER}', 'postpaid', 8, 'new_print', 'design/pouch.png', 'sale', 3, 3)`,
    );
    db.exec(
      `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
        `('sol-pouch', 'order-pouch', 'product-pouch', 'Tui ghep', 'laminated_pouch', 'rotogravure', 'combine', 100000000, 50000, '{}', 3, 3)`,
    );
    signIn("accountant");
    const created = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "order",
          salesOrderId: "order-pouch",
          supplierId: SUPPLIER,
          lines: [
            {
              kind: "pouch",
              salesOrderLineId: "sol-pouch",
              quantity: 100,
              unitPrice: 50000,
            },
          ],
        }),
      ),
    );
    expect(created.status).toBe(201);
    const stored = (
      await answered(
        await getPurchaseOrder(env, req(), (created.order as Po).id),
      )
    ).order as Po & {
      createdByName: string | null;
      orderType: string | null;
      route: string | null;
      designFileKey: string | null;
    };
    expect(stored.createdByName).toBe("Hoàng");
    expect(stored.orderType).toBe("new_print");
    expect(stored.route).toBe("combine");
    expect(stored.designFileKey).toBe("design/pouch.png");
  });

  it("refuses foreign suppliers, wrong kinds, and sales staff", async () => {
    // @P2 https://github.com/HoangHuy-cgv/baobivanphat-v3/pull/117
    signIn("accountant");
    const base = { origin: "order", salesOrderId: ORDER, supplierId: SUPPLIER };
    const silkSupplier = await answered(
      await createPurchaseOrder(
        env,
        req({
          ...base,
          supplierId: SILK,
          lines: [
            {
              kind: "printed_film",
              salesOrderLineId: ROLL_LINE,
              materialId: FILM,
              quantity: 1,
              unitPrice: 1,
            },
          ],
        }),
      ),
    );
    expect(silkSupplier.error).toBe("invalid_partner");
    const pouch = await answered(
      await createPurchaseOrder(
        env,
        req({
          ...base,
          lines: [
            {
              kind: "pouch",
              salesOrderLineId: ROLL_LINE,
              quantity: 1,
              unitPrice: 1,
            },
          ],
        }),
      ),
    );
    expect(pouch.error).toBe("invalid_purchase_line");
    const noOrder = await answered(
      await createPurchaseOrder(
        env,
        req({ ...base, salesOrderId: null, lines: [] }),
      ),
    );
    expect(noOrder.error).toBe("invalid_origin");
    signIn("sales");
    expect(
      (await answered(await createPurchaseOrder(env, req(base)))).status,
    ).toBe(403);
  });

  it("routes order purchases to printed-film suppliers and stock purchases to material suppliers", async () => {
    signIn("accountant");
    const filmLine = {
      kind: "printed_film",
      salesOrderLineId: ROLL_LINE,
      materialId: FILM,
      quantity: 1,
      unitPrice: 1,
    };
    const stockLine = {
      kind: "accessory",
      materialId: "resin-1",
      quantity: 10,
      unit: "kg",
      unitPrice: 1000,
    };
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, kind, status, created_at, updated_at) values ` +
        `('resin-1', 'NVL-00010', 'Hat nhua', 'hat nhua', 'chemical', 'kg', 'resin', 'active', 1, 1)`,
    );
    const wrongStock = await answered(
      await createPurchaseOrder(
        env,
        req({ origin: "stock", supplierId: SUPPLIER, lines: [stockLine] }),
      ),
    );
    expect(wrongStock.error).toBe("invalid_partner");
    const wrongOrder = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "order",
          salesOrderId: ORDER,
          supplierId: SILK,
          lines: [filmLine],
        }),
      ),
    );
    expect(wrongOrder.error).toBe("invalid_partner");
    const materialOrder = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "order",
          salesOrderId: ORDER,
          supplierId: MATERIAL,
          lines: [{ ...filmLine }],
        }),
      ),
    );
    expect(materialOrder.status).toBe(201);
  });

  it("receives in parts, posts stock, locks edits, and closes short", async () => {
    const order = await orderPurchase();
    signIn("accountant");
    const draft = await answered(
      await createReceipt(
        env,
        req({
          lines: [{ lineId: order.lines[0]?.id, quantity: 400 }],
          draft: true,
        }),
        order.id,
      ),
    );
    expect(draft.status).toBe(201);
    expect((draft.order as Po).code).toBe(order.code);
    expect((draft.order as Po).receipts).toHaveLength(1);
    expect((draft.order as Po).receipts[0]?.state).toBe("receipt_draft");
    expect(ledger()).toEqual([]);

    signIn("accountant");
    const withDraft = await answered(
      await editPurchaseOrder(
        env,
        req({
          reason: "price",
          lines: [
            {
              id: order.lines[0]?.id,
              kind: "printed_film",
              salesOrderLineId: ROLL_LINE,
              materialId: FILM,
              quantity: 1000,
              unitPrice: 5500,
            },
          ],
        }),
        order.id,
      ),
    );
    expect(po(withDraft).amount).toBe(5_940_000);
    expect(po(withDraft).subtotal).toBe(5_500_000);
    expect(po(withDraft).vat).toBe(440_000);
    const draftId = (withDraft.order as Po).receipts[0]?.id ?? "";
    const dropDrafted = await answered(
      await editPurchaseOrder(
        env,
        req({
          reason: "swap",
          lines: [
            {
              kind: "printed_film",
              salesOrderLineId: ROLL_LINE,
              materialId: FILM,
              quantity: 1000,
              unitPrice: 5500,
            },
          ],
        }),
        order.id,
      ),
    );
    expect(dropDrafted.error).toBe("purchase_order_locked");
    const posted = po(await answered(await postReceipt(env, req(), draftId)));
    expect(posted.state).toBe("partial_receipt");
    expect(posted.receipts[0]?.code).toMatch(/^PN-\d{4}-\d{3}$/);
    expect(ledger()).toEqual([
      { move: "receipt", quantity_micros: 400_000_000 },
    ]);

    const locked = await answered(
      await editPurchaseOrder(
        env,
        req({
          reason: "x",
          lines: [
            {
              id: order.lines[0]?.id,
              kind: "printed_film",
              salesOrderLineId: ROLL_LINE,
              materialId: FILM,
              quantity: 900,
              unitPrice: 5500,
            },
          ],
        }),
        order.id,
      ),
    );
    expect(locked.error).toBe("purchase_order_locked");
    expect(
      (
        await answered(
          await cancelPurchaseOrder(env, req({ reason: "x" }), order.id),
        )
      ).error,
    ).toBe("po_has_posted_receipts");

    const closed = po(
      await answered(await closePurchaseOrder(env, req(), order.id)),
    );
    expect(closed.state).toBe("received");
    expect(closed.amount).toBe(2_376_000);
    expect(closed.subtotal).toBe(2_200_000);
    expect(closed.vat).toBe(176_000);
  });

  it("records each edited line field with the reason and both values", async () => {
    const order = await orderPurchase();
    const lineId = order.lines[0]?.id ?? "";
    signIn("accountant");
    const edited = po(
      await answered(
        await editPurchaseOrder(
          env,
          req({
            reason: "supplier raised film price",
            lines: [
              {
                id: lineId,
                kind: "printed_film",
                salesOrderLineId: ROLL_LINE,
                materialId: FILM,
                quantity: 1000,
                unitPrice: 6000,
              },
            ],
          }),
          order.id,
        ),
      ),
    );
    expect(edited.subtotal).toBe(6_000_000);
    expect(await listChanges(env, "purchase_order_line", lineId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "unit_price",
          before: "5000",
          after: "6000",
          reason: "supplier raised film price",
        }),
      ]),
    );
  });

  it("returns goods only with an uploaded photo and within the source receipt", async () => {
    const order = await orderPurchase();
    const received = await receive(order, 1000);
    expect(received.state).toBe("received");
    const source = received.receipts[0]?.id ?? "";

    signIn("accountant");
    const bad = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, { type: "image/jpeg", raw: PNG }),
      ),
    );
    expect(bad.error).toBe("invalid_photo");
    const big = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, {
          type: "image/png",
          raw: new Uint8Array(5 * 1024 * 1024 + 1),
        }),
      ),
    );
    expect(big.status).toBe(413);
    expect(big.error).toBe("photo_too_large");
    const photo = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, { type: "image/png", raw: PNG }),
      ),
    );
    expect(photo.status).toBe(201);
    expect(String(photo.key)).toMatch(/^return-photo-[0-9a-f-]{36}\.png$/);
    expect(photo.url).toBe(`/api/purchase/photos/${String(photo.key)}`);
    expect((await readReturnPhoto(env, req(), String(photo.key))).status).toBe(
      200,
    );

    const body = {
      reason: "damaged",
      lines: [{ lineId: order.lines[0]?.id, quantity: 100 }],
    };
    expect(
      (await answered(await createSupplierReturn(env, req(body), source)))
        .error,
    ).toBe("missing_proof_photo");
    expect(
      (
        await answered(
          await createSupplierReturn(
            env,
            req({
              ...body,
              proofPhotoKey:
                "return-photo-00000000-0000-0000-0000-000000000000.png",
            }),
            source,
          ),
        )
      ).error,
    ).toBe("missing_proof_photo");
    expect(
      (
        await answered(
          await createSupplierReturn(
            env,
            req({ ...body, reason: "late", proofPhotoKey: photo.key }),
            source,
          ),
        )
      ).error,
    ).toBe("invalid_return_reason");
    const ghostLine = {
      ...body,
      proofPhotoKey: photo.key,
      lines: [{ lineId: "line-ghost", quantity: 10 }],
    };
    expect(
      (await answered(await createSupplierReturn(env, req(ghostLine), source)))
        .error,
    ).toBe("line_not_found");
    const tooMany = {
      ...body,
      proofPhotoKey: photo.key,
      lines: [{ lineId: order.lines[0]?.id, quantity: 1001 }],
    };
    expect(
      (await answered(await createSupplierReturn(env, req(tooMany), source)))
        .error,
    ).toBe("invalid_return_qty");

    const returned = po(
      await answered(
        await createSupplierReturn(
          env,
          req({ ...body, proofPhotoKey: photo.key }),
          source,
        ),
      ),
    );
    expect(returned.state).toBe("partial_receipt");
    expect(returned.lines[0]?.netReceived).toBe(900);
    const again = await answered(
      await createSupplierReturn(
        env,
        req({ ...body, proofPhotoKey: photo.key }),
        returned.receipts.find((entry) => entry.isReturn)?.id ?? "",
      ),
    );
    expect(again.error).toBe("invalid_receipt_state");
    expect(ledger().map((row) => row.quantity_micros)).toEqual([
      1_000_000_000, -100_000_000,
    ]);
  });

  it("serves hardening headers and restricts orphan return photos to the uploader", async () => {
    signIn("accountant");
    const photo = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, { type: "image/png", raw: PNG }),
      ),
    );
    expect(photo.status).toBe(201);
    const key = String(photo.key);
    const own = await readReturnPhoto(env, req(), key);
    expect(own.status).toBe(200);
    expect(own.headers.get("x-content-type-options")).toBe("nosniff");
    expect(own.headers.get("content-disposition")).toBe(
      `inline; filename="${key}"`,
    );
    expect(own.headers.get("cache-control")).toBe(
      "private, max-age=31536000, immutable",
    );
    signIn("director");
    expect((await readReturnPhoto(env, req(), key)).status).toBe(404);
  });

  it("lets any permitted role read a return photo linked to a receipt", async () => {
    const order = await orderPurchase();
    const received = await receive(order, 1000);
    const source = received.receipts[0]?.id ?? "";
    signIn("accountant");
    const photo = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, { type: "image/png", raw: PNG }),
      ),
    );
    const returned = po(
      await answered(
        await createSupplierReturn(
          env,
          req({
            reason: "damaged",
            lines: [{ lineId: order.lines[0]?.id, quantity: 100 }],
            proofPhotoKey: photo.key,
          }),
          source,
        ),
      ),
    );
    expect(returned.state).toBe("partial_receipt");
    signIn("director");
    const read = await readReturnPhoto(env, req(), String(photo.key));
    expect(read.status).toBe(200);
    expect(read.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("rejects oversize return photos when content-length is spoofed or missing", async () => {
    signIn("accountant");
    const big = new Uint8Array(6 * 1024 * 1024).fill(3);
    const spoofed = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, { type: "image/png", raw: big, length: 12 }),
      ),
    );
    expect(spoofed).toMatchObject({ status: 413, error: "photo_too_large" });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < 12; at += 1)
          controller.enqueue(new Uint8Array(512 * 1024).fill(4));
        controller.close();
      },
    });
    const init = {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: stream,
      duplex: "half",
    };
    const streamed = new Request("http://local/api/purchase", init);
    const missing = await answered(await uploadReturnPhoto(env, streamed));
    expect(missing).toMatchObject({ status: 413, error: "photo_too_large" });
  });

  it("rejects truncated return photo bytes without indexing out of bounds", async () => {
    signIn("accountant");
    const short = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, {
          type: "image/jpeg",
          raw: new Uint8Array([0xff, 0xd8]),
        }),
      ),
    );
    expect(short).toMatchObject({ status: 400, error: "invalid_photo" });
  });

  it("saves a return draft without a photo, blocks posting it, and posts once a photo is attached", async () => {
    const order = await orderPurchase();
    const received = await receive(order, 100);
    const source = received.receipts[0]?.id ?? "";
    signIn("accountant");

    const drafted = po(
      await answered(
        await createSupplierReturn(
          env,
          req({
            draft: true,
            reason: "damaged",
            lines: [{ lineId: order.lines[0]?.id, quantity: 40 }],
          }),
          source,
        ),
      ),
    );
    const draftReturn = drafted.receipts.find((entry) => entry.isReturn);
    expect(draftReturn?.state).toBe("receipt_draft");
    expect(
      db
        .prepare("select proof_photo_key from receipt where id = ?")
        .get(draftReturn?.id ?? ""),
    ).toEqual({ proof_photo_key: null });

    const blocked = await answered(
      await postReceipt(env, req(), draftReturn?.id ?? ""),
    );
    expect(blocked).toMatchObject({
      status: 400,
      error: "missing_proof_photo",
    });
    expect(
      db
        .prepare("select state from receipt where id = ?")
        .get(draftReturn?.id ?? ""),
    ).toEqual({ state: "receipt_draft" });

    const photo = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, { type: "image/png", raw: PNG }),
      ),
    );
    const posted = po(
      await answered(
        await postReceipt(
          env,
          req({ proofPhotoKey: photo.key }),
          draftReturn?.id ?? "",
        ),
      ),
    );
    expect(
      posted.receipts.find((entry) => entry.id === draftReturn?.id)?.state,
    ).toBe("receipt_done");
    expect(
      db
        .prepare("select state from receipt where id = ?")
        .get(draftReturn?.id ?? ""),
    ).toEqual({
      state: "receipt_done",
    });
  });

  it("closes short on the receipt itself and refuses a cancel with no reason", async () => {
    const order = await orderPurchase();
    expect(
      (await answered(await cancelPurchaseOrder(env, req({}), order.id))).error,
    ).toBe("missing_reason");
    signIn("sales");
    const floor = await answered(
      await createReceipt(
        env,
        req({
          lines: [{ lineId: order.lines[0]?.id, quantity: 980 }],
          closeShort: true,
          draft: true,
        }),
        order.id,
      ),
    );
    expect(floor.status).toBe(403);
    signIn("accountant");
    const closed = po(
      await answered(
        await createReceipt(
          env,
          req({
            lines: [{ lineId: order.lines[0]?.id, quantity: 980 }],
            closeShort: true,
          }),
          order.id,
        ),
      ),
    );
    expect(closed.state).toBe("received");
    expect(closed.amount).toBe(5_292_000);
  });

  it("cancels a fresh order and zeroes the money in the view", async () => {
    const order = await orderPurchase();
    expect(order.amount).toBeGreaterThan(0);
    const cancelled = po(
      await answered(
        await cancelPurchaseOrder(
          env,
          req({ reason: "supplier stopped" }),
          order.id,
        ),
      ),
    );
    expect(cancelled.state).toBe("cancel");
    expect(cancelled.subtotal).toBe(0);
    expect(cancelled.vat).toBe(0);
    expect(cancelled.amount).toBe(0);
    expect(cancelled.payable).toBe(0);
  });

  it("cancels draft receipts and refuses a PO cancel after payment", async () => {
    const order = await orderPurchase();
    const drafted = await receive(order, 10, true);
    const draftId = drafted.receipts[0]?.id ?? "";
    const cancelled = po(
      await answered(await cancelReceipt(env, req(), draftId)),
    );
    expect(cancelled.receipts[0]?.state).toBe("cancel");

    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values ('pc-1', 'PC-2611-001', 'pay', 'supplier_payment', '${SUPPLIER}', 'cash', 'van_phat', 1000000, 'posted', 'director', 'director', 1, 1, 1);` +
        `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ('cvl-1', 'pc-1', 'purchase_order', '${order.id}', 1000000, 1, 1)`,
    );
    const paid = po(
      await answered(await getPurchaseOrder(env, req(), order.id)),
    );
    expect(paid.paid).toBe(1_000_000);
    expect(paid.payable).toBe(4_400_000);
    expect(
      (
        await answered(
          await cancelPurchaseOrder(env, req({ reason: "x" }), order.id),
        )
      ).error,
    ).toBe("po_has_payments");
  });
});

describe("tui_ngcs never becomes an order need", () => {
  it("stays out of Mua theo don even when stock plus incoming is below the order", async () => {
    const ORDERED = 1000;
    const STOCK = 600;
    const INCOMING = 250;
    expect(STOCK + INCOMING).toBeLessThan(ORDERED);
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ('order-guard', 'DH-2611-009', '${CUSTOMER}', 'postpaid', 8, 'sale', 9, 9)`,
    );
    db.exec(
      `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ('sol-guard', 'order-guard', '${NGCS}', 'Tui NGCS lon', 'tui_ngcs', 'silk_screen', ${ORDERED}000000, 9400, '{}', 9, 9)`,
    );
    db.exec(
      `insert into stock_ledger_entry (id, move, product_id, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ('seed-guard', 'adjustment', '${NGCS}', 'piece', ${STOCK}000000, 'receipt', 'seed', 'x', 1)`,
    );
    expect(needOf({ productGroup: "tui_ngcs", route: null })).toEqual({
      kind: "none",
    });
    expect(
      suggestLines(
        [
          {
            id: "sol-guard",
            productId: NGCS,
            productName: "Tui NGCS lon",
            productGroup: "tui_ngcs",
            route: null,
            quantityMicros: ORDERED * 1_000_000,
          } as never,
        ],
        new Map(),
        new Map(),
      ).lines,
    ).toEqual([]);
    signIn("accountant");
    const suggestion = await answered(
      await suggestForSalesOrder(env, req(), "order-guard"),
    );
    expect(suggestion.lines).toEqual([]);
    const board = await answered(await purchaseBoard(env, req()));
    const needs = (
      board.orderQueue as { kind: string; salesOrder?: { id: string } }[]
    ).filter((row) => row.kind === "need");
    expect(needs.map((row) => row.salesOrder?.id)).not.toContain("order-guard");
  });
});

describe("stock purchase unit", () => {
  it("derives the warehouse from the lines and refuses a mixed document", async () => {
    // @P2 https://github.com/HoangHuy-cgv/baobivanphat-v3/pull/117
    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, kind, status, created_at, updated_at) values ` +
        `('resin-1', 'NVL-00009', 'Hat nhua', 'hat nhua', 'chemical', 'kg', 'resin', 'active', 1, 1)`,
    );
    signIn("accountant");
    const resin = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "stock",
          supplierId: MATERIAL,
          lines: [
            {
              kind: "accessory",
              materialId: "resin-1",
              quantity: 10,
              unit: "kg",
              unitPrice: 1000,
            },
          ],
        }),
      ),
    );
    expect(po(resin).state).toBe("ordered");
    const stored = db
      .prepare("select unit from purchase_order where id = ?")
      .get((resin.order as { id: string }).id);
    expect(stored).toEqual({ unit: "blowing_machine" });

    db.exec(
      `insert into material (id, code, name, name_key, material_group, material_unit, kind, status, created_at, updated_at) values ` +
        `('additive-1', 'NVL-00010', 'Phu gia chong dinh', 'phu gia chong dinh', 'chemical', 'kg', 'additive', 'active', 1, 1)`,
    );
    const additive = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "stock",
          supplierId: MATERIAL,
          lines: [
            {
              kind: "accessory",
              materialId: "additive-1",
              quantity: 5,
              unit: "kg",
              unitPrice: 2000,
            },
          ],
        }),
      ),
    );
    const additiveStored = db
      .prepare("select unit from purchase_order where id = ?")
      .get((additive.order as { id: string }).id);
    expect(additiveStored).toEqual({ unit: "blowing_machine" });

    const declared = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "stock",
          supplierId: MATERIAL,
          unit: "van_phat",
          lines: [
            {
              kind: "accessory",
              materialId: "resin-1",
              quantity: 10,
              unit: "kg",
              unitPrice: 1000,
            },
          ],
        }),
      ),
    );
    expect(declared.error).toBe("invalid_unit");

    const mixed = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "stock",
          supplierId: MATERIAL,
          lines: [
            {
              kind: "accessory",
              materialId: "resin-1",
              quantity: 10,
              unit: "kg",
              unitPrice: 1000,
            },
            {
              kind: "plain_film",
              materialId: FILM,
              quantity: 10,
              unit: "meter",
              unitPrice: 1000,
            },
          ],
        }),
      ),
    );
    expect(mixed.error).toBe("invalid_unit");

    const film = await answered(
      await createPurchaseOrder(
        env,
        req({
          origin: "stock",
          supplierId: MATERIAL,
          lines: [
            {
              kind: "plain_film",
              materialId: FILM,
              quantity: 10,
              unit: "meter",
              unitPrice: 1000,
            },
          ],
        }),
      ),
    );
    expect(film.status).toBe(201);
    const filmStored = db
      .prepare("select unit from purchase_order where id = ?")
      .get((film.order as { id: string }).id);
    expect(filmStored).toEqual({ unit: "van_phat" });
  });
});

describe("silk print jobs", () => {
  it("dispatches only to Thanh Tung and refuses every other counterparty without writing a job", async () => {
    db.exec(
      `insert into stock_ledger_entry (id, move, product_id, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ('seed-shop', 'adjustment', '${NGCS}', 'piece', 500000000, 'receipt', 'seed', 'x', 1)`,
    );
    signIn("accountant");
    const jobs = () =>
      (db.prepare("select count(*) as n from print_job").get() as { n: number })
        .n;
    const send = (supplierId?: string) =>
      createPrintJob(
        env,
        req({
          ...(supplierId === undefined ? {} : { supplierId }),
          lines: [{ salesOrderLineId: NGCS_LINE, quantity: 10 }],
        }),
      );

    const refusedCounterparties = [
      ["another active silk supplier", SILK_OTHER],
      ["an inactive Thanh Tung shop", SILK_RETIRED],
      ["a material supplier", SUPPLIER],
      ["free text", "in thanh tung"],
      ["an unknown id", "supplier-ghost"],
    ] as const;
    for (const [label, supplierId] of refusedCounterparties) {
      const before = jobs();
      const refused = await answered(await send(supplierId));
      expect(refused.status, label).toBe(400);
      expect(refused.error, label).toBe("silk_supplier_missing");
      expect(jobs(), label).toBe(before);
    }

    const defaulted = await answered(await send());
    expect(defaulted.status).toBe(201);
    expect(
      (defaulted.printJob as { supplier: { id: string; name: string } })
        .supplier,
    ).toMatchObject({
      id: SILK,
      name: "In Thanh Tung",
    });

    const named = await answered(await send(SILK));
    expect(named.status).toBe(201);
    expect((named.printJob as { supplier: { id: string } }).supplier.id).toBe(
      SILK,
    );
    expect(jobs()).toBe(2);
  });

  it("refuses a dispatch when no active Thanh Tung shop exists", async () => {
    db.exec(
      `insert into stock_ledger_entry (id, move, product_id, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ('seed-shop', 'adjustment', '${NGCS}', 'piece', 500000000, 'receipt', 'seed', 'x', 1)`,
    );
    db.exec(`update partner set status = 'inactive' where id = '${SILK}'`);
    signIn("accountant");
    const before = (
      db.prepare("select count(*) as n from print_job").get() as { n: number }
    ).n;
    const refused = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: NGCS_LINE, quantity: 10 }] }),
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("silk_supplier_missing");
    expect(
      (db.prepare("select count(*) as n from print_job").get() as { n: number })
        .n,
    ).toBe(before);
  });

  it("sends, returns, writes off damage, and refuses over-sending", async () => {
    signIn("accountant");
    const over = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: NGCS_LINE, quantity: 501 }] }),
      ),
    );
    expect(over.error).toBe("print_qty_exceeds_order");
    const notSilk = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: ROLL_LINE, quantity: 1 }] }),
      ),
    );
    expect(notSilk.error).toBe("invalid_purchase_line");

    const empty = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: NGCS_LINE, quantity: 10 }] }),
      ),
    );
    expect(empty.error).toBe("negative_stock");
    db.exec(
      `insert into stock_ledger_entry (id, move, product_id, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ('seed', 'adjustment', '${NGCS}', 'piece', 500000000, 'receipt', 'seed', 'x', 1)`,
    );
    const created = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: NGCS_LINE, quantity: 500 }] }),
      ),
    );
    expect(created.status).toBe(201);
    const job = created.printJob as {
      id: string;
      code: string;
      state: string;
      lines: { id: string; unitPrice: number }[];
    };
    expect(job.code).toMatch(/^IN-\d{4}-\d{3}$/);
    expect(job.state).toBe("sent");
    expect(job.lines[0]?.unitPrice).toBe(1000);

    const again = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: NGCS_LINE, quantity: 1 }] }),
      ),
    );
    expect(again.error).toBe("print_qty_exceeds_order");

    const partial = await answered(
      await returnPrintJob(
        env,
        req({
          lines: [{ lineId: job.lines[0]?.id, returned: 300, damaged: 10 }],
        }),
        job.id,
      ),
    );
    const partialJob = partial.printJob as { state: string; amount: number };
    expect(partialJob.state).toBe("partial");
    expect(partialJob.amount).toBe(300_000);
    const rest = await answered(
      await returnPrintJob(
        env,
        req({ lines: [{ lineId: job.lines[0]?.id, returned: 191 }] }),
        job.id,
      ),
    );
    expect(rest.error).toBe("invalid_return_qty");
    const done = await answered(
      await returnPrintJob(
        env,
        req({ lines: [{ lineId: job.lines[0]?.id, returned: 190 }] }),
        job.id,
      ),
    );
    expect((done.printJob as { state: string }).state).toBe("closed");
    expect(
      ledger().find((row) => row.move === "print_writeoff")?.quantity_micros,
    ).toBe(-10_000_000);
  });

  it("refuses a return line whose unit price is still missing", async () => {
    db.exec(
      `insert into product (id, code, name, name_key, product_group, print_type, features, handle_type, status, created_at, updated_at) values ` +
        `('product-film-silk', 'SP-00019', 'Tui mang don in lua', 'tui mang don in lua', 'single_film_pouch', 'silk_screen', '[]', 'none', 'active', 9, 9)`,
    );
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        `('order-silk', 'DH-2611-019', '${CUSTOMER}', 'postpaid', 8, 'sale', 9, 9)`,
    );
    db.exec(
      `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
        `('sol-silk', 'order-silk', 'product-film-silk', 'Tui mang don in lua', 'single_film_pouch', 'silk_screen', 100000000, 55000, '{}', 9, 9)`,
    );
    signIn("accountant");
    const created = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: "sol-silk", quantity: 10 }] }),
      ),
    );
    expect(created.status).toBe(201);
    const job = created.printJob as { id: string; lines: { id: string }[] };
    const lineId = job.lines[0]?.id ?? "";

    const refused = await answered(
      await returnPrintJob(
        env,
        req({ lines: [{ lineId, returned: 5 }] }),
        job.id,
      ),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "missing_print_price",
    });
    expect(
      db
        .prepare("select returned_micros from print_job_line where id = ?")
        .get(lineId),
    ).toEqual({
      returned_micros: 0,
    });
  });

  it("returns one line of a two-line job and leaves the other line untouched", async () => {
    const SECOND = "order-ngcs-2";
    const SECOND_LINE = "sol-ngcs-2";
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ('${SECOND}', 'DH-2611-003', '${CUSTOMER}', 'postpaid', 8, 'sale', 3, 3)`,
    );
    db.exec(
      `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ('${SECOND_LINE}', '${SECOND}', '${NGCS}', 'Tui NGCS lon', 'tui_ngcs', 'silk_screen', 200000000, 9400, '{}', 3, 3)`,
    );
    db.exec(
      `insert into stock_ledger_entry (id, move, product_id, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ('seed-silk', 'adjustment', '${NGCS}', 'piece', 500000000, 'receipt', 'seed', 'x', 1)`,
    );
    signIn("accountant");
    const created = await answered(
      await createPrintJob(
        env,
        req({
          lines: [
            { salesOrderLineId: NGCS_LINE, quantity: 100 },
            { salesOrderLineId: SECOND_LINE, quantity: 50 },
          ],
        }),
      ),
    );
    expect(created.status).toBe(201);
    const job = created.printJob as {
      id: string;
      lines: { id: string; returned: number; damaged: number }[];
    };
    expect(job.lines).toHaveLength(2);
    const first = job.lines[0]?.id ?? "";
    const second = job.lines[1]?.id ?? "";

    const nothing = await answered(
      await returnPrintJob(
        env,
        req({ lines: [{ lineId: first, returned: 0, damaged: 0 }] }),
        job.id,
      ),
    );
    expect(nothing.error).toBe("invalid_return_qty");

    const only = await answered(
      await returnPrintJob(
        env,
        req({
          lines: [
            { lineId: first, returned: 100, damaged: 0 },
            { lineId: second, returned: 0, damaged: 0 },
          ],
        }),
        job.id,
      ),
    );
    expect(only.error).toBeUndefined();
    const stored = only.printJob as {
      state: string;
      lines: { returned: number; damaged: number }[];
    };
    expect(stored.state).toBe("partial");
    expect(stored.lines.map((line) => [line.returned, line.damaged])).toEqual([
      [100, 0],
      [0, 0],
    ]);
  });

  it("refuses PO cancel when a draft receipt crosses into a closed month", async () => {
    const order = await blowingPurchase();
    const drafted = await receive(order, 5, true);
    const receiptId = drafted.receipts[0]?.id ?? "";
    const now = new Date();
    const older = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 15, 3),
    );
    const olderAt = Math.floor(older.getTime() / 1000);
    db.exec(
      `update purchase_order set created_at = ${olderAt}, updated_at = ${olderAt} where id = '${order.id}'`,
    );
    closeCurrentMonth();

    const refused = await answered(
      await cancelPurchaseOrder(env, req({ reason: "huy" }), order.id),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      db
        .prepare("select cancelled_at from purchase_order where id = ?")
        .get(order.id),
    ).toEqual({ cancelled_at: null });
    expect(
      db.prepare("select state from receipt where id = ?").get(receiptId),
    ).toEqual({ state: "receipt_draft" });
  });

  it("preflights the PO month before a short-close receipt writes", async () => {
    const order = await blowingPurchase();
    closeCurrentMonth();
    const refused = await answered(
      await createReceipt(
        env,
        req({
          lines: [{ lineId: order.lines[0]?.id, quantity: 5 }],
          closeShort: true,
        }),
        order.id,
      ),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(db.prepare("select count(*) as total from receipt").get()).toEqual({
      total: 0,
    });
    expect(
      db.prepare("select count(*) as total from stock_ledger_entry").get(),
    ).toEqual({ total: 0 });
    expect(
      db
        .prepare("select closed_at from purchase_order where id = ?")
        .get(order.id),
    ).toEqual({ closed_at: null });
  });

  it("refuses receipt and supplier-return creates in a settled blowing month", async () => {
    const order = await blowingPurchase();
    const received = await receive(order, 5);
    const source = received.receipts[0]?.id ?? "";
    signIn("accountant");
    const photo = await answered(
      await uploadReturnPhoto(
        env,
        req(undefined, { type: "image/png", raw: PNG }),
      ),
    );
    expect(photo.status).toBe(201);
    closeCurrentMonth();

    const receipt = await answered(
      await createReceipt(
        env,
        req({
          draft: true,
          lines: [{ lineId: order.lines[0]?.id, quantity: 1 }],
        }),
        order.id,
      ),
    );
    expect(receipt).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const returned = await answered(
      await createSupplierReturn(
        env,
        req({
          reason: "damaged",
          proofPhotoKey: photo.key,
          lines: [{ lineId: order.lines[0]?.id, quantity: 1 }],
        }),
        source,
      ),
    );
    expect(returned).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(db.prepare("select count(*) as total from receipt").get()).toEqual({
      total: 1,
    });
    expect(
      db
        .prepare("select count(*) as total from receipt where is_return = 1")
        .get(),
    ).toEqual({ total: 0 });
    expect(ledger()).toHaveLength(1);
  });

  it("refuses settled_month_locked across blowing purchase and receipt mutations", async () => {
    const created = await blowingPurchase();
    const lineId = created.lines[0]?.id ?? "";
    const receipt = po(
      await answered(
        await createReceipt(
          env,
          req({ draft: true, lines: [{ lineId, quantity: 5 }] }),
          created.id,
        ),
      ),
    );
    const receiptId = receipt.receipts[0]?.id ?? "";

    closeCurrentMonth();
    const attempts = [
      await answered(
        await createPurchaseOrder(
          env,
          req({
            origin: "stock",
            supplierId: MATERIAL,
            lines: [
              {
                kind: "accessory",
                materialId: "material-resin",
                quantity: 10,
                unitPrice: 1_000,
              },
            ],
          }),
        ),
      ),
      await answered(
        await editPurchaseOrder(
          env,
          req({
            reason: "sua",
            lines: [
              {
                id: lineId,
                kind: "accessory",
                materialId: "material-resin",
                quantity: 11,
                unitPrice: 1_000,
              },
            ],
          }),
          created.id,
        ),
      ),
      await answered(
        await cancelPurchaseOrder(env, req({ reason: "huy" }), created.id),
      ),
      await answered(
        await togglePurchaseOrderInvoiced(
          env,
          req({ invoiced: true }),
          created.id,
        ),
      ),
      await answered(await postReceipt(env, req(), receiptId)),
      await answered(await cancelReceipt(env, req(), receiptId)),
    ];
    for (const attempt of attempts)
      expect(attempt).toMatchObject({
        status: 400,
        error: "settled_month_locked",
      });
    expect(
      db.prepare("select state from receipt where id = ?").get(receiptId),
    ).toEqual({ state: "receipt_draft" });
    expect(
      db
        .prepare("select cancelled_at from purchase_order where id = ?")
        .get(created.id),
    ).toEqual({ cancelled_at: null });
    expect(
      db
        .prepare("select invoiced from purchase_order where id = ?")
        .get(created.id),
    ).toEqual({ invoiced: 0 });
  });

  async function sentJob(): Promise<{ id: string; lines: { id: string }[] }> {
    db.exec(
      `insert into stock_ledger_entry (id, move, product_id, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ('seed-refusal', 'adjustment', '${NGCS}', 'piece', 500000000, 'receipt', 'seed', 'x', 1)`,
    );
    signIn("accountant");
    const created = await answered(
      await createPrintJob(
        env,
        req({ lines: [{ salesOrderLineId: NGCS_LINE, quantity: 100 }] }),
      ),
    );
    expect(created.status).toBe(201);
    return created.printJob as { id: string; lines: { id: string }[] };
  }

  it("refuses an id that names no print job", async () => {
    signIn("accountant");
    const read = await answered(
      await getPrintJob(env, req(), "print-job-missing"),
    );
    expect(read).toMatchObject({ status: 404, error: "print_job_not_found" });
    const cancelled = await answered(
      await cancelPrintJob(env, req({ reason: "huy" }), "print-job-missing"),
    );
    expect(cancelled).toMatchObject({
      status: 404,
      error: "print_job_not_found",
    });
  });

  it("refuses a non-boolean invoiced flag and every action on a cancelled job", async () => {
    const job = await sentJob();
    const notBoolean = await answered(
      await togglePrintJobInvoiced(env, req({ invoiced: "yes" }), job.id),
    );
    expect(notBoolean).toMatchObject({
      status: 400,
      error: "invalid_print_job_state",
    });

    const cancelled = await answered(
      await cancelPrintJob(env, req({ reason: "huy" }), job.id),
    );
    expect(cancelled.status).toBe(200);
    const again = await answered(
      await cancelPrintJob(env, req({ reason: "huy" }), job.id),
    );
    expect(again).toMatchObject({
      status: 400,
      error: "invalid_print_job_state",
    });
    const invoiced = await answered(
      await togglePrintJobInvoiced(env, req({ invoiced: true }), job.id),
    );
    expect(invoiced).toMatchObject({
      status: 400,
      error: "invalid_print_job_state",
    });
    expect(
      db
        .prepare("select state, invoiced from print_job where id = ?")
        .get(job.id),
    ).toEqual({ state: "cancel", invoiced: 0 });
  });

  it("persists, trims, and clears the invoice number note on a print job", async () => {
    const job = await sentJob();
    const badType = await answered(
      await togglePrintJobInvoiced(
        env,
        req({ invoiced: true, invoiceNumber: 123 }),
        job.id,
      ),
    );
    expect(badType).toMatchObject({
      status: 400,
      error: "invalid_print_job_state",
    });

    const marked = await answered(
      await togglePrintJobInvoiced(
        env,
        req({ invoiced: true, invoiceNumber: "  0009999  " }),
        job.id,
      ),
    );
    expect(marked.status).toBe(200);
    expect(
      db
        .prepare("select invoiced, invoice_number from print_job where id = ?")
        .get(job.id),
    ).toEqual({
      invoiced: 1,
      invoice_number: "0009999",
    });
    const read = await answered(await getPrintJob(env, req(), job.id));
    expect(
      (read.printJob as unknown as { invoiceNumber: string | null })
        .invoiceNumber,
    ).toBe("0009999");

    const cleared = await answered(
      await togglePrintJobInvoiced(env, req({ invoiced: false }), job.id),
    );
    expect(cleared.status).toBe(200);
    expect(
      db
        .prepare("select invoiced, invoice_number from print_job where id = ?")
        .get(job.id),
    ).toEqual({
      invoiced: 0,
      invoice_number: null,
    });
  });

  it("rejects invoiced=true without a non-empty invoice number on a print job", async () => {
    const job = await sentJob();
    for (const body of [
      { invoiced: true },
      { invoiced: true, invoiceNumber: null },
      { invoiced: true, invoiceNumber: "" },
      { invoiced: true, invoiceNumber: "   " },
    ]) {
      const refused = await answered(
        await togglePrintJobInvoiced(env, req(body), job.id),
      );
      expect(refused).toMatchObject({
        status: 400,
        error: "invalid_print_job_state",
      });
    }
    expect(
      db
        .prepare("select invoiced, invoice_number from print_job where id = ?")
        .get(job.id),
    ).toEqual({ invoiced: 0, invoice_number: null });

    const marked = await answered(
      await togglePrintJobInvoiced(
        env,
        req({ invoiced: true, invoiceNumber: "  HD-00789  " }),
        job.id,
      ),
    );
    expect(marked.status).toBe(200);
    expect(
      db
        .prepare("select invoiced, invoice_number from print_job where id = ?")
        .get(job.id),
    ).toEqual({ invoiced: 1, invoice_number: "HD-00789" });
  });

  it("refuses to cancel a print job that already recorded returns", async () => {
    const job = await sentJob();
    const returned = await answered(
      await returnPrintJob(
        env,
        req({ lines: [{ lineId: job.lines[0]?.id, returned: 50 }] }),
        job.id,
      ),
    );
    expect(returned.status).toBe(200);

    const refused = await answered(
      await cancelPrintJob(env, req({ reason: "huy" }), job.id),
    );
    expect(refused).toMatchObject({
      status: 400,
      error: "print_job_has_returns",
    });
    expect(
      db.prepare("select state from print_job where id = ?").get(job.id),
    ).toEqual({ state: "partial" });
  });
});

describe("receipt double-post guard", () => {
  function keyedRequest(key: string): Request {
    return new Request("http://local/api/purchase", {
      method: "POST",
      headers: { "idempotency-key": key },
    });
  }

  async function draftReceipt(): Promise<string> {
    const order = await orderPurchase();
    signIn("accountant");
    const draft = await answered(
      await createReceipt(
        env,
        req({
          lines: [{ lineId: order.lines[0]?.id, quantity: 400 }],
          draft: true,
        }),
        order.id,
      ),
    );
    expect(draft.status).toBe(201);
    const receiptId =
      ((draft.order as Po).receipts[0] as { id?: string } | undefined)?.id ??
      "";
    expect(receiptId).not.toBe("");
    return receiptId;
  }

  it("writes a single ledger entry when two posts race", async () => {
    const receiptId = await draftReceipt();
    signIn("accountant");
    const [first, second] = await Promise.all([
      answered(await postReceipt(env, req(), receiptId)),
      answered(await postReceipt(env, req(), receiptId)),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    const refused = first.status === 200 ? second : first;
    expect(refused.error).toBe("invalid_receipt_state");
    expect(ledger()).toEqual([
      { move: "receipt", quantity_micros: 400_000_000 },
    ]);
  });

  it("replays the same idempotency key without a second ledger entry", async () => {
    const receiptId = await draftReceipt();
    signIn("accountant");
    const first = await answered(
      await postReceipt(env, keyedRequest("receipt-once"), receiptId),
    );
    expect(first.status).toBe(200);
    const second = await answered(
      await postReceipt(env, keyedRequest("receipt-once"), receiptId),
    );
    expect(second.status).toBe(200);
    expect(ledger()).toEqual([
      { move: "receipt", quantity_micros: 400_000_000 },
    ]);
  });
});

describe("optimistic locking on purchase order edits", () => {
  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    const order = await orderPurchase();
    const lineId = order.lines[0]?.id ?? "";
    const payload = (updatedAt?: string): unknown => ({
      reason: "doi so luong",
      ...(updatedAt === undefined ? {} : { updatedAt }),
      lines: [
        {
          id: lineId,
          kind: "printed_film",
          salesOrderLineId: ROLL_LINE,
          materialId: FILM,
          quantity: 1100,
          unitPrice: 5500,
        },
      ],
    });
    const row = db
      .prepare(
        "select updated_at as updatedAt from purchase_order where id = ?",
      )
      .get(order.id) as {
      updatedAt: number;
    };
    const fresh = new Date(row.updatedAt * 1000).toISOString();

    signIn("accountant");
    const saved = await answered(
      await editPurchaseOrder(env, req(payload(fresh)), order.id),
    );
    expect(saved.status).toBe(200);

    db.prepare("update purchase_order set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      order.id,
    );
    const stale = await answered(
      await editPurchaseOrder(env, req(payload(fresh)), order.id),
    );
    expect(stale).toMatchObject({ status: 409, error: "concurrent_edit" });

    const legacy = await answered(
      await editPurchaseOrder(env, req(payload(undefined)), order.id),
    );
    expect(legacy.status).toBe(200);
  });
});

describe("purchase screen action gate parity", () => {
  const get = (path: string): Request => new Request(`http://local${path}`);

  it("matches the legacy board's see_supplier_prices_and_payables gate for every role", async () => {
    for (const role of [
      "director",
      "accountant",
      "workshop_manager",
      "sales",
    ] as const) {
      signIn(role);
      const board = await answered(
        await purchaseBoard(env, get("/api/purchase/board")),
      );
      const screen = await answered(
        await purchaseScreen(env, get("/api/purchase/screen")),
      );
      expect(screen.status).toBe(board.status);
    }

    signIn("director");
    expect(
      (await answered(await purchaseBoard(env, get("/api/purchase/board"))))
        .status,
    ).toBe(200);
    expect(
      (await answered(await purchaseScreen(env, get("/api/purchase/screen"))))
        .status,
    ).toBe(200);

    signIn("sales");
    expect(
      (await answered(await purchaseBoard(env, get("/api/purchase/board"))))
        .status,
    ).toBe(403);
    expect(
      (await answered(await purchaseScreen(env, get("/api/purchase/screen"))))
        .status,
    ).toBe(403);
  });
});
