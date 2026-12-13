import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return {
    ...actual,
    sessionFor: async () => holders.session,
  };
});

import { cancelConfirmed, cancelDraft } from "./cancel.ts";
import { confirmOrder } from "./confirm.ts";
import {
  attachDesignFile,
  getOrderWorkspace,
  orderHistory,
  selectOrderRoute,
  toggleOrderInvoiced,
} from "./extras.ts";
import { createOrder, getOrder, listOrders } from "./orders.ts";
import { updateOrder } from "./update.ts";

const SELLER = "employee-sales";
const OTHER_SELLER = "employee-sales-2";
const CUSTOMER_PREPAID = "customer-1";
const CUSTOMER_POSTPAID = "customer-post";
const CUSTOMER_OTHER = "customer-2";
const PRICED_NGCS = "product-priced";
const UNPRICED_NGCS = "product-unpriced";
const NOBOM_NGCS = "product-nobom";
const POUCH_ROTO = "product-pouch-roto";
const POUCH_OFFSET_OTHER = "product-pouch-offset-other";
const ROLL_NO_PRINT = "product-roll-noprint";
const FILM_SILK = "product-film-silk";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

let env: Env;
let db: DatabaseSync;

function request(body: unknown): Request {
  return new Request("http://local/api/sales/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

type TestAnswer = {
  status: number;
  error?: string;
  order?: OrderView;
  orders?: OrderView[];
  changed?: number;
  children?: { kind: string; id: string | null; code: string | null }[];
  history?: { field: string; before: unknown; after: unknown }[];
  lines?: { lineId: string; history: unknown[] }[];
  nextStep?: string;
  vouchers?: unknown[];
  permissions?: Record<string, unknown>;
  [key: string]: unknown;
};

function must<T>(value: T | undefined, label = "value"): T {
  if (value === undefined) throw new Error(`missing ${label}`);
  return value;
}

async function answered(response: Response): Promise<TestAnswer> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

function seedPostedReceipt(
  orderId: string,
  customerId: string,
  amount: number,
  seq = 1,
): void {
  const ptId = `pt-${orderId}-${seq}`;
  db.exec(
    `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values ` +
      `('${ptId}', 'PT-2611-${String(seq).padStart(3, "0")}', 'receive', 'customer_receipt', '${customerId}', 'cash', 'van_phat', ${amount}, 'posted', 'director', 'director', 1, 1, 1);` +
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
      `('cvl-${orderId}-${seq}', '${ptId}', 'sales_order', '${orderId}', ${amount}, 1, 1);`,
  );
}

function seedPurchaseOrder(orderId: string, seq = 1): void {
  db.exec(
    `insert into purchase_order (id, code, origin, sales_order_id, supplier_id, unit, vat_rate, invoiced, created_by, created_at, updated_at) values ` +
      `('po-${orderId}-${seq}', 'PO-2611-${String(seq).padStart(3, "0")}', 'order', '${orderId}', 'supplier', 'van_phat', 8, 0, 'accountant', 1, 1)`,
  );
}

function seedWorkOrder(
  orderId: string,
  lineId: string,
  state: string,
  seq: number,
): string {
  const id = `wo-${orderId}-${seq}`;
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, " +
      "product_id, product_name, product_group, print_type, route, quantity_micros, state, " +
      "created_by, created_at, approved_at, done_at, updated_at) values " +
      "(?, ?, 'sales', ?, ?, ?, 'Tui NGCS do lon', 'tui_ngcs', 'silk_screen', null, " +
      "1000000000, ?, 'workshop_manager', 10, null, ?, 10)",
  ).run(
    id,
    `SX-2611-${String(seq).padStart(3, "0")}`,
    orderId,
    lineId,
    PRICED_NGCS,
    state,
    state === "done" ? 20 : null,
  );
  return id;
}

function seedStockWorkOrder(): void {
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, " +
      "product_id, product_name, product_group, print_type, route, quantity_micros, state, " +
      "created_by, created_at, approved_at, done_at, updated_at) values " +
      "('wo-stock-1', 'SX-2611-900', 'stock', null, null, ?, 'Tui NGCS ton', 'tui_ngcs', " +
      "'silk_screen', null, 1000000000, 'ready', 'workshop_manager', 10, null, null, 10)",
  ).run(PRICED_NGCS);
}

function seed(): void {
  db.exec(
    `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
      `('${CUSTOMER_PREPAID}', 'DT-00001', 'An Nhien Foods', 'an nhien foods', 1, 'prepaid', '${SELLER}', 0, 'active', 1, 1), ` +
      `('${CUSTOMER_POSTPAID}', 'DT-00002', 'Cong ty Tra Sau', 'cong ty tra sau', 1, 'postpaid', '${SELLER}', 0, 'active', 1, 1), ` +
      `('${CUSTOMER_OTHER}', 'DT-00003', 'Binh Minh', 'binh minh', 1, 'prepaid', '${OTHER_SELLER}', 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('${PRICED_NGCS}', 'SP-00001', 'Tui NGCS do lon', 'tui ngcs do lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'red', 9400, null, 0, 'active', 1, 1), ` +
      `('${UNPRICED_NGCS}', 'SP-00002', 'Tui NGCS den lon', 'tui ngcs den lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'black', null, null, 0, 'active', 1, 1), ` +
      `('${NOBOM_NGCS}', 'SP-00003', 'Tui NGCS vang lon', 'tui ngcs vang lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'yellow', 9400, null, 0, 'active', 1, 1), ` +
      `('${POUCH_ROTO}', 'SP-00004', 'Tui ghep An Nhien', 'tui ghep an nhien', 'laminated_pouch', 'rotogravure', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, null, 5000, '${CUSTOMER_PREPAID}', 0, 'active', 1, 1), ` +
      `('${POUCH_OFFSET_OTHER}', 'SP-00005', 'Tui ghep offset Khac', 'tui ghep offset khac', 'laminated_pouch', 'offset', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, null, 6000, '${CUSTOMER_OTHER}', 1500000, 'active', 1, 1), ` +
      `('${ROLL_NO_PRINT}', 'SP-00006', 'Cuon ghep khong in', 'cuon ghep khong in', 'laminated_roll', 'no_print', null, null, null, '[]', 'none', null, 700, 350, null, null, 60, null, null, null, null, 40000, '${CUSTOMER_POSTPAID}', 0, 'active', 1, 1), ` +
      `('${FILM_SILK}', 'SP-00007', 'Tui mang don in lua', 'tui mang don in lua', 'single_film_pouch', 'silk_screen', 'pillow_bag', 'back_center', 'open', '[]', 'none', 200, null, null, 200, 100, 40, null, null, null, null, 55000, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ` +
      `('bom-1', '${PRICED_NGCS}', 'material-1', 1000000, 1), ` +
      `('bom-2', '${UNPRICED_NGCS}', 'material-1', 1000000, 1), ` +
      `('bom-3', '${POUCH_ROTO}', 'material-1', 1000000, 1)`,
  );
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-sales-"));
  db.exec("pragma foreign_keys = on");
  seed();
});

async function draftOf(
  lines: unknown[],
  extra: Record<string, unknown> = {},
): Promise<OrderView> {
  signIn("sales", SELLER);
  const response = await answered(
    await createOrder(
      env,
      request({
        customerId: CUSTOMER_PREPAID,
        brand: "An Nhien",
        orderType: "new_print",
        designFileKey: "design/a.png",
        lines,
        ...extra,
      }),
    ),
  );
  expect(response.status).toBe(201);
  return must(response.order, "order");
}

async function confirmedSale(
  customerId: string,
  lines: unknown[],
  paid: number,
  options: {
    role?: Role;
    employeeId?: string;
    receiptSeq?: number;
    extra?: Record<string, unknown>;
  } = {},
): Promise<OrderView> {
  signIn(options.role ?? "sales", options.employeeId ?? SELLER);
  const created = await answered(
    await createOrder(
      env,
      request({
        customerId,
        brand: "An Nhien",
        orderType: "new_print",
        designFileKey: "design/sale.png",
        lines,
        ...(options.extra ?? {}),
      }),
    ),
  );
  expect(created.status).toBe(201);
  const order = must(created.order, "order");
  seedPostedReceipt(order.id, customerId, paid, options.receiptSeq ?? 1);
  const confirmed = await answered(
    await confirmOrder(env, request(undefined), order.id),
  );
  expect(confirmed.status).toBe(200);
  return must(confirmed.order, "sale");
}

describe("Đơn hàng create, Gate 1 & postpaid receivables", () => {
  it("always lands new orders in draft (never auto-confirms) and refuses unpriced SKUs", async () => {
    signIn("sales", SELLER);
    const unpriced = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          brand: "An Nhien",
          orderType: "new_print",
          lines: [{ productId: UNPRICED_NGCS, quantity: 1000 }],
        }),
      ),
    );
    expect(unpriced.status).toBe(400);
    expect(unpriced.error).toBe("line_missing_price");

    const created = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    expect(created.code).toMatch(/^DH-\d{4}-\d{3}$/);
    expect(created.state).toBe("draft");
    expect(created.orderTotal).toBe(10_152_000);
    expect(created.requiredDeposit).toBe(5_076_000);
    expect(created.orderReceivable).toBe(0);
  });

  it("blocks prepaid Confirm until Gate 1 PT clears, while opening postpaid receivable on Confirm", async () => {
    const prepaid = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    signIn("sales", SELLER);
    const blocked = await answered(
      await confirmOrder(env, request(undefined), prepaid.id),
    );
    expect(blocked.status).toBe(400);
    expect(blocked.error).toBe("gate1_prepaid_unpaid");

    seedPostedReceipt(prepaid.id, CUSTOMER_PREPAID, 5_076_000, 1);
    const confirmedPre = await answered(
      await confirmOrder(env, request(undefined), prepaid.id),
    );
    expect(confirmedPre.status).toBe(200);
    const confirmedPreOrder = must(confirmedPre.order, "order");
    expect(confirmedPreOrder.state).toBe("sale");
    expect(confirmedPreOrder.orderPaid).toBe(5_076_000);
    expect(confirmedPreOrder.orderReceivable).toBe(5_076_000);

    signIn("sales", SELLER);
    const postpaidRes = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_POSTPAID,
          lines: [{ productId: ROLL_NO_PRINT, quantity: 12.5 }],
        }),
      ),
    );
    expect(postpaidRes.status).toBe(201);
    const postpaidOrder = must(postpaidRes.order, "order");
    expect(postpaidOrder.lines[0]?.quantity).toBe(12.5);
    expect(postpaidOrder.lines[0]?.quantityMicros).toBe(12_500_000);
    const confirmedPost = await answered(
      await confirmOrder(env, request(undefined), postpaidOrder.id),
    );
    expect(confirmedPost.status).toBe(200);
    const confirmedPostOrder = must(confirmedPost.order, "order");
    expect(confirmedPostOrder.state).toBe("sale");
    expect(confirmedPostOrder.orderReceivable).toBe(
      confirmedPostOrder.amountToCollect,
    );
    expect(confirmedPostOrder.completed).toBe(false);
  });

  it("enforces print_tool_unpaid before gate1_prepaid_unpaid when rotogravure cylinders unpaid", async () => {
    signIn("director");
    const created = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          orderType: "new_print",
          designFileKey: "design/roto.png",
          cylinderQuantity: 4,
          cylinderUnitPrice: 2_500_000,
          lines: [{ productId: POUCH_ROTO, quantity: 1000 }],
        }),
      ),
    );
    expect(created.status).toBe(201);
    const order = must(created.order, "order");
    seedPostedReceipt(order.id, CUSTOMER_PREPAID, 5_000_000, 2);
    const missingTool = await answered(
      await confirmOrder(env, request(undefined), order.id),
    );
    expect(missingTool.status).toBe(400);
    expect(missingTool.error).toBe("print_tool_unpaid");

    seedPostedReceipt(order.id, CUSTOMER_PREPAID, 6_000_000, 3);
    const missingDeposit = await answered(
      await confirmOrder(env, request(undefined), order.id),
    );
    expect(missingDeposit.status).toBe(400);
    expect(missingDeposit.error).toBe("gate1_prepaid_unpaid");

    seedPostedReceipt(order.id, CUSTOMER_PREPAID, 3_000_000, 4);
    const ok = await answered(
      await confirmOrder(env, request(undefined), order.id),
    );
    expect(ok.status).toBe(200);
    expect(must(ok.order, "order").state).toBe("sale");
  });

  it("gates an offset order on its plate-inclusive half deposit across two receipts", async () => {
    signIn("director");
    const created = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_OTHER,
          brand: "An Nhien",
          orderType: "new_print",
          designFileKey: "design/offset.png",
          plateFee: 1_500_000,
          lines: [{ productId: POUCH_OFFSET_OTHER, quantity: 1000 }],
        }),
      ),
    );
    expect(created.status).toBe(201);
    const order = must(created.order, "order");
    expect(order.orderTotal).toBe(8_100_000);
    expect(order.requiredDeposit).toBe(4_050_000);

    seedPostedReceipt(order.id, CUSTOMER_OTHER, 4_049_999, 1);
    const short = await answered(
      await confirmOrder(env, request(undefined), order.id),
    );
    expect(short.status).toBe(400);
    expect(short.error).toBe("gate1_prepaid_unpaid");

    seedPostedReceipt(order.id, CUSTOMER_OTHER, 1, 2);
    const confirmed = await answered(
      await confirmOrder(env, request(undefined), order.id),
    );
    expect(confirmed.status).toBe(200);
    const sale = must(confirmed.order, "sale");
    expect(sale.state).toBe("sale");
    expect(sale.orderPaid).toBe(4_050_000);
  });

  it("enforces cohesion (group, printType), customer product ownership, and decimals on kg/m", async () => {
    signIn("sales", SELLER);
    const mixedGroup = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          brand: "Brand A",
          orderType: "new_print",
          lines: [
            { productId: PRICED_NGCS, quantity: 100 },
            { productId: FILM_SILK, quantity: 2.5 },
          ],
        }),
      ),
    );
    expect(mixedGroup.status).toBe(400);
    expect(mixedGroup.error).toBe("mixed_product_group");

    const wrongCustProduct = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          orderType: "new_print",
          lines: [{ productId: POUCH_OFFSET_OTHER, quantity: 100 }],
        }),
      ),
    );
    expect(wrongCustProduct.status).toBe(400);
    expect(wrongCustProduct.error).toBe("invalid_customer_product");

    const decimalPouch = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          orderType: "new_print",
          lines: [{ productId: POUCH_ROTO, quantity: 10.5 }],
        }),
      ),
    );
    expect(decimalPouch.status).toBe(400);
    expect(decimalPouch.error).toBe("invalid_quantity");

    const decimalKg = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          brand: "An Nhien",
          orderType: "new_print",
          designFileKey: "design/film.png",
          lines: [{ productId: FILM_SILK, quantity: 12.25 }],
        }),
      ),
    );
    expect(decimalKg.status).toBe(201);
    expect(decimalKg.order?.lines[0]?.quantity).toBe(12.25);
    expect(decimalKg.order?.lines[0]?.lineAmount).toBe(673_750);
  });

  it("re-validates group cohesion when a confirmed sale order is edited", async () => {
    const draft = await draftOf([{ productId: POUCH_ROTO, quantity: 1000 }], {
      brand: null,
      designFileKey: "design/p.png",
    });
    seedPostedReceipt(draft.id, CUSTOMER_PREPAID, 2_700_000, 1);
    expect(
      (await answered(await confirmOrder(env, request(undefined), draft.id)))
        .status,
    ).toBe(200);

    signIn("director");
    const mixed = await answered(
      await updateOrder(
        env,
        request({
          reason: "them dong khac nhom",
          lines: [
            {
              id: must(draft.lines[0], "line0").id,
              productId: POUCH_ROTO,
              quantity: 1000,
            },
            { productId: PRICED_NGCS, quantity: 100 },
          ],
        }),
        draft.id,
      ),
    );
    expect(mixed.status).toBe(400);
    expect(mixed.error).toBe("mixed_product_group");
  });

  it("refuses a unit price edit on a confirmed sale and keeps the stored price", async () => {
    const sale = await confirmedSale(
      CUSTOMER_PREPAID,
      [{ productId: PRICED_NGCS, quantity: 1000 }],
      5_076_000,
    );
    const line = must(sale.lines[0], "line0");
    expect(line.unitPrice).toBe(9400);

    signIn("director");
    const refused = await answered(
      await updateOrder(
        env,
        request({
          reason: "khach xin gia moi",
          lines: [
            {
              id: line.id,
              productId: PRICED_NGCS,
              quantity: 1000,
              unitPrice: 9500,
            },
          ],
        }),
        sale.id,
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("price_locked_after_sale");

    const read = await answered(
      await getOrder(env, request(undefined), sale.id),
    );
    expect(read.order?.lines[0]?.unitPrice).toBe(9400);
  });

  it("refuses a confirmed sale re-add at a new price when the line id is omitted", async () => {
    const sale = await confirmedSale(
      CUSTOMER_PREPAID,
      [{ productId: PRICED_NGCS, quantity: 1000 }],
      5_076_000,
    );
    expect(must(sale.lines[0], "line0").unitPrice).toBe(9400);

    signIn("director");
    const refused = await answered(
      await updateOrder(
        env,
        request({
          reason: "khach xin gia moi",
          lines: [{ productId: PRICED_NGCS, quantity: 1000, unitPrice: 9500 }],
        }),
        sale.id,
      ),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("price_locked_after_sale");

    const read = await answered(
      await getOrder(env, request(undefined), sale.id),
    );
    expect(read.order?.lines[0]?.unitPrice).toBe(9400);
  });

  it("accepts a unit price edit on a draft", async () => {
    const draft = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    const line = must(draft.lines[0], "line0");
    expect(line.unitPrice).toBe(9400);

    signIn("sales", SELLER);
    const edited = await answered(
      await updateOrder(
        env,
        request({
          lines: [
            {
              id: line.id,
              productId: PRICED_NGCS,
              quantity: 1000,
              unitPrice: 9500,
            },
          ],
        }),
        draft.id,
      ),
    );
    expect(edited.status).toBe(200);
    expect(edited.changed).toBe(1);
    expect(edited.order?.lines[0]?.unitPrice).toBe(9500);
  });

  it("accepts a quantity edit on a confirmed sale while its unit price stays", async () => {
    const sale = await confirmedSale(
      CUSTOMER_PREPAID,
      [{ productId: PRICED_NGCS, quantity: 1000 }],
      5_076_000,
    );
    const line = must(sale.lines[0], "line0");

    signIn("director");
    const edited = await answered(
      await updateOrder(
        env,
        request({
          reason: "khach them 200 tui",
          lines: [
            {
              id: line.id,
              productId: PRICED_NGCS,
              quantity: 1200,
              unitPrice: 9400,
            },
          ],
        }),
        sale.id,
      ),
    );
    expect(edited.status).toBe(200);
    expect(edited.order?.lines[0]?.quantity).toBe(1200);
    expect(edited.order?.lines[0]?.unitPrice).toBe(9400);
  });

  it("refuses a tool charge edit on a confirmed sale", async () => {
    const roto = await confirmedSale(
      CUSTOMER_PREPAID,
      [{ productId: POUCH_ROTO, quantity: 1000 }],
      7_020_000,
      {
        role: "director",
        extra: { cylinderQuantity: 2, cylinderUnitPrice: 2_000_000 },
      },
    );

    signIn("director");
    const cylinderChange = await answered(
      await updateOrder(
        env,
        request({ reason: "doi gia truc", cylinderUnitPrice: 2_500_000 }),
        roto.id,
      ),
    );
    expect(cylinderChange.status).toBe(400);
    expect(cylinderChange.error).toBe("price_locked_after_sale");

    const offset = await confirmedSale(
      CUSTOMER_OTHER,
      [{ productId: POUCH_OFFSET_OTHER, quantity: 1000 }],
      4_050_000,
      { role: "director", receiptSeq: 2, extra: { plateFee: 1_500_000 } },
    );

    const plateChange = await answered(
      await updateOrder(
        env,
        request({ reason: "doi phi khuon", plateFee: 1_600_000 }),
        offset.id,
      ),
    );
    expect(plateChange.status).toBe(400);
    expect(plateChange.error).toBe("price_locked_after_sale");
  });

  it("blocks workshop_manager from creating/editing/cancelling Đơn hàng, while letting them set Tuyến", async () => {
    signIn("workshop_manager");
    const created = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          orderType: "new_print",
          designFileKey: "design/p.png",
          lines: [{ productId: POUCH_ROTO, quantity: 1000 }],
        }),
      ),
    );
    expect(created.status).toBe(403);

    signIn("sales", SELLER);
    const pouchDraft = await draftOf(
      [{ productId: POUCH_ROTO, quantity: 1000 }],
      { brand: null },
    );
    seedPostedReceipt(pouchDraft.id, CUSTOMER_PREPAID, 2_700_000, 1);

    signIn("workshop_manager");
    expect(
      (
        await answered(
          await updateOrder(
            env,
            request({
              lines: [
                {
                  id: must(pouchDraft.lines[0], "line0").id,
                  productId: POUCH_ROTO,
                  quantity: 1100,
                },
              ],
            }),
            pouchDraft.id,
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await answered(
          await cancelDraft(env, request(undefined), pouchDraft.id),
        )
      ).status,
    ).toBe(403);

    signIn("sales", SELLER);
    expect(
      (
        await answered(
          await confirmOrder(env, request(undefined), pouchDraft.id),
        )
      ).status,
    ).toBe(200);

    signIn("workshop_manager");
    const ws = await answered(
      await getOrderWorkspace(env, request(undefined), pouchDraft.id),
    );
    expect(ws.nextStep).toBe("select_route");
    const routed = await answered(
      await selectOrderRoute(
        env,
        request({ route: "in_house" }),
        pouchDraft.id,
      ),
    );
    expect(routed.status).toBe(200);
    expect(routed.order?.route).toBe("in_house");
  });

  it("locks customerId on paid draft and sale, enforces amount_below_paid, and logs confirmed edits", async () => {
    const draft = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    seedPostedReceipt(draft.id, CUSTOMER_PREPAID, 5_076_000, 1);

    signIn("sales", SELLER);
    const custLock = await answered(
      await updateOrder(
        env,
        request({ customerId: CUSTOMER_POSTPAID }),
        draft.id,
      ),
    );
    expect(custLock.status).toBe(400);
    expect(custLock.error).toBe("invalid_customer");

    const dropBelowPaid = await answered(
      await updateOrder(
        env,
        request({
          lines: [
            {
              id: must(draft.lines[0], "line0").id,
              productId: PRICED_NGCS,
              quantity: 100,
            },
          ],
        }),
        draft.id,
      ),
    );
    expect(dropBelowPaid.status).toBe(400);
    expect(dropBelowPaid.error).toBe("amount_below_paid");

    const cancelBlocked = await answered(
      await cancelDraft(env, request(undefined), draft.id),
    );
    expect(cancelBlocked.status).toBe(400);
    expect(cancelBlocked.error).toBe("amount_below_paid");

    expect(
      (await answered(await confirmOrder(env, request(undefined), draft.id)))
        .status,
    ).toBe(200);

    expect(
      (
        await answered(
          await updateOrder(
            env,
            request({ reason: "x", brand: "Y" }),
            draft.id,
          ),
        )
      ).status,
    ).toBe(403);

    signIn("director");
    expect(
      (
        await answered(
          await updateOrder(
            env,
            request({ reason: "chuyen khach", customerId: CUSTOMER_POSTPAID }),
            draft.id,
          ),
        )
      ).error,
    ).toBe("invalid_customer");

    const editOk = await answered(
      await updateOrder(
        env,
        request({
          reason: "khach them 200 tui",
          lines: [
            {
              id: must(draft.lines[0], "line0").id,
              productId: PRICED_NGCS,
              quantity: 1200,
            },
          ],
        }),
        draft.id,
      ),
    );
    expect(editOk.status).toBe(200);
    expect(editOk.changed).toBe(1);
    expect(editOk.order?.lines[0]?.unitPrice).toBe(9400);

    const editAgain = await answered(
      await updateOrder(
        env,
        request({
          reason: "khach them 50 tui",
          lines: [
            {
              id: must(draft.lines[0], "line0").id,
              productId: PRICED_NGCS,
              quantity: 1250,
            },
          ],
        }),
        draft.id,
      ),
    );
    expect(editAgain.status).toBe(200);

    const inv = await answered(
      await toggleOrderInvoiced(
        env,
        request({ invoiced: true, invoiceNumber: "0001234" }),
        draft.id,
      ),
    );
    expect(inv.status).toBe(200);
    expect(inv.order?.invoiced).toBe(true);

    seedPurchaseOrder(draft.id);
    const lockedAfterPo = await answered(
      await updateOrder(
        env,
        request({
          reason: "sau PO",
          lines: [
            {
              id: must(draft.lines[0], "line0").id,
              productId: PRICED_NGCS,
              quantity: 1300,
            },
          ],
        }),
        draft.id,
      ),
    );
    expect(lockedAfterPo.status).toBe(400);
    expect(lockedAfterPo.error).toBe("line_locked_by_child");

    const history = await answered(
      await orderHistory(env, request(undefined), draft.id),
    );
    expect(history.lines?.[0]?.history.length).toBeGreaterThanOrEqual(2);
  });

  it("persists, trims, and clears the invoice number note alongside the invoiced flag", async () => {
    const draft = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    seedPostedReceipt(draft.id, CUSTOMER_PREPAID, 5_076_000, 1);
    signIn("sales", SELLER);
    expect(
      (await answered(await confirmOrder(env, request(undefined), draft.id)))
        .status,
    ).toBe(200);

    signIn("director");
    const marked = await answered(
      await toggleOrderInvoiced(
        env,
        request({ invoiced: true, invoiceNumber: "  0001234  " }),
        draft.id,
      ),
    );
    expect(marked.status).toBe(200);
    expect(marked.order?.invoiced).toBe(true);
    expect(marked.order?.invoiceNumber).toBe("0001234");

    const kept = await answered(
      await toggleOrderInvoiced(env, request({ invoiced: true }), draft.id),
    );
    expect(kept.status).toBe(200);
    expect(kept.order?.invoiceNumber).toBe("0001234");

    const cleared = await answered(
      await toggleOrderInvoiced(env, request({ invoiced: false }), draft.id),
    );
    expect(cleared.status).toBe(200);
    expect(cleared.order?.invoiced).toBe(false);
    expect(cleared.order?.invoiceNumber).toBeNull();
    expect(
      db
        .prepare(
          "select invoiced, invoice_number from sales_order where id = ?",
        )
        .get(draft.id),
    ).toEqual({ invoiced: 0, invoice_number: null });

    const history = await answered(
      await orderHistory(env, request(undefined), draft.id),
    );
    const fields = ((history.history ?? []) as { field: string }[]).map(
      (entry) => entry.field,
    );
    expect(fields).toContain("invoice_number");
  });

  it("rejects invoiced=true without a non-empty invoice number, auto-marks on a number, and clears on empty", async () => {
    const draft = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    seedPostedReceipt(draft.id, CUSTOMER_PREPAID, 5_076_000, 1);
    signIn("sales", SELLER);
    expect(
      (await answered(await confirmOrder(env, request(undefined), draft.id)))
        .status,
    ).toBe(200);

    signIn("director");
    for (const body of [
      { invoiced: true },
      { invoiced: true, invoiceNumber: null },
      { invoiced: true, invoiceNumber: "" },
      { invoiced: true, invoiceNumber: "   " },
      {},
    ]) {
      const refused = await answered(
        await toggleOrderInvoiced(env, request(body), draft.id),
      );
      expect(refused.status).toBe(400);
      expect(refused.error).toBe("invalid_order_state");
    }
    expect(
      db
        .prepare(
          "select invoiced, invoice_number from sales_order where id = ?",
        )
        .get(draft.id),
    ).toEqual({ invoiced: 0, invoice_number: null });

    const autoMarked = await answered(
      await toggleOrderInvoiced(
        env,
        request({ invoiceNumber: "  HD-00123  " }),
        draft.id,
      ),
    );
    expect(autoMarked.status).toBe(200);
    expect(autoMarked.order?.invoiced).toBe(true);
    expect(autoMarked.order?.invoiceNumber).toBe("HD-00123");

    const clearedByEmpty = await answered(
      await toggleOrderInvoiced(env, request({ invoiceNumber: "" }), draft.id),
    );
    expect(clearedByEmpty.status).toBe(200);
    expect(clearedByEmpty.order?.invoiced).toBe(false);
    expect(clearedByEmpty.order?.invoiceNumber).toBeNull();
  });

  it("lets sales attach design on reprint when no v3 history exists, and resolves prior sale design automatically", async () => {
    const first = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }], {
      designFileKey: "design/old.png",
    });
    seedPostedReceipt(first.id, CUSTOMER_PREPAID, 5_076_000, 1);
    await confirmOrder(env, request(undefined), first.id);

    const reprintAuto = await draftOf(
      [{ productId: PRICED_NGCS, quantity: 500 }],
      {
        orderType: "reprint",
        designFileKey: null,
      },
    );
    seedPostedReceipt(reprintAuto.id, CUSTOMER_PREPAID, 2_538_000, 2);
    const confirmedAuto = await answered(
      await confirmOrder(env, request(undefined), reprintAuto.id),
    );
    expect(confirmedAuto.status).toBe(200);
    expect(confirmedAuto.order?.designFileKey).toBe("design/old.png");

    const directReprint = await draftOf(
      [{ productId: POUCH_ROTO, quantity: 1000 }],
      {
        brand: null,
        orderType: "reprint",
        designFileKey: null,
      },
    );
    seedPostedReceipt(directReprint.id, CUSTOMER_PREPAID, 2_700_000, 3);
    const blockedNoFile = await answered(
      await confirmOrder(env, request(undefined), directReprint.id),
    );
    expect(blockedNoFile.status).toBe(400);
    expect(blockedNoFile.error).toBe("missing_design_file");

    const attached = await answered(
      await attachDesignFile(
        env,
        request({ key: "design/v1-carried.png" }),
        directReprint.id,
      ),
    );
    expect(attached.status).toBe(200);
    const confirmedManual = await answered(
      await confirmOrder(env, request(undefined), directReprint.id),
    );
    expect(confirmedManual.status).toBe(200);
  });

  it("restricts visibility to own book for sales and keeps cancel working", async () => {
    const draft = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    signIn("sales", OTHER_SELLER);
    expect(
      (await answered(await listOrders(env, request(undefined)))).orders,
    ).toEqual([]);
    expect((await getOrder(env, request(undefined), draft.id)).status).toBe(
      403,
    );

    signIn("director");
    expect(
      (await answered(await listOrders(env, request(undefined)))).orders
        ?.length,
    ).toBe(1);
    expect(
      (await answered(await cancelDraft(env, request(undefined), draft.id)))
        .order?.state,
    ).toBe("cancel");
    expect(
      (await answered(await cancelConfirmed(env, request(undefined), draft.id)))
        .status,
    ).toBe(400);
  });

  it("enforces same physical spec across custom order lines while supporting per-line print designs", async () => {
    db.exec(
      `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, material_spec, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
        `('pouch-v2-same', 'SP-00008', 'Tui ghep An Nhien Mau 2', 'tui ghep an nhien mau 2', 'laminated_pouch', 'rotogravure', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, null, null, 5200, '${CUSTOMER_PREPAID}', 0, 'active', 1, 1), ` +
        `('pouch-v3-diff', 'SP-00009', 'Tui ghep An Nhien Co Khac', 'tui ghep an nhien co khac', 'laminated_pouch', 'rotogravure', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 300, 200, 60, null, null, null, null, null, 6000, '${CUSTOMER_PREPAID}', 0, 'active', 1, 1);`,
    );
    signIn("sales", SELLER);
    const mixedSpec = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          orderType: "new_print",
          designFileKey: "design/shared.png",
          lines: [
            { productId: POUCH_ROTO, quantity: 500 },
            { productId: "pouch-v3-diff", quantity: 500 },
          ],
        }),
      ),
    );
    expect(mixedSpec.status).toBe(400);
    expect(mixedSpec.error).toBe("mixed_spec");

    const variants = await draftOf(
      [
        {
          productId: POUCH_ROTO,
          quantity: 500,
          designFileKey: "design/mau-1.png",
        },
        {
          productId: "pouch-v2-same",
          quantity: 500,
          designFileKey: "design/mau-2.png",
        },
      ],
      { brand: null, designFileKey: null },
    );
    expect(variants.lines[0]?.designFileKey).toBe("design/mau-1.png");
    expect(variants.lines[1]?.designFileKey).toBe("design/mau-2.png");
    seedPostedReceipt(variants.id, CUSTOMER_PREPAID, 3_000_000, 1);
    const confirmed = await answered(
      await confirmOrder(env, request(undefined), variants.id),
    );
    expect(confirmed.status).toBe(200);
  });

  it("refuses to cancel a confirmed order while a live purchase order points at it", async () => {
    const noted = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    seedPostedReceipt(noted.id, CUSTOMER_PREPAID, 5_076_000, 1);
    signIn("sales", SELLER);
    expect(
      (await answered(await confirmOrder(env, request(undefined), noted.id)))
        .status,
    ).toBe(200);
    seedPurchaseOrder(noted.id);

    signIn("director");
    const blocked = await answered(
      await cancelConfirmed(env, request(undefined), noted.id),
    );
    expect(blocked.status).toBe(409);
    expect(blocked.error).toBe("live_children");
    expect(blocked.children?.[0]).toMatchObject({
      kind: "purchase_order",
      id: `po-${noted.id}-1`,
      code: "PO-2611-001",
    });

    const clean = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    seedPostedReceipt(clean.id, CUSTOMER_PREPAID, 5_076_000, 2);
    signIn("sales", SELLER);
    expect(
      (await answered(await confirmOrder(env, request(undefined), clean.id)))
        .status,
    ).toBe(200);
    signIn("director");
    const cancelled = await answered(
      await cancelConfirmed(env, request(undefined), clean.id),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.order?.state).toBe("cancel");
  });

  it("refuses to cancel a confirmed order while a live SX points at it", async () => {
    const states = ["draft", "ready", "in_progress"] as const;
    for (const [index, state] of states.entries()) {
      const sale = await confirmedSale(
        CUSTOMER_PREPAID,
        [{ productId: PRICED_NGCS, quantity: 1000 }],
        5_076_000,
        { receiptSeq: index + 1 },
      );
      const lineId = must(sale.lines[0], "line0").id;
      const workOrderId = seedWorkOrder(sale.id, lineId, state, index + 1);
      if (index === 0) seedPurchaseOrder(sale.id);

      signIn("director");
      const blocked = await answered(
        await cancelConfirmed(env, request(undefined), sale.id),
      );
      expect(blocked.status).toBe(409);
      expect(blocked.error).toBe("live_children");
      expect(blocked.children?.[0]).toMatchObject({
        kind: "work_order",
        id: workOrderId,
        code: `SX-2611-${String(index + 1).padStart(3, "0")}`,
      });
      if (index === 0) {
        expect(blocked.children?.map((child) => child.kind)).toEqual([
          "work_order",
          "purchase_order",
        ]);
      }

      const stillLive = db
        .prepare("select state from work_order where id = ?")
        .get(workOrderId) as { state: string };
      expect(stillLive.state).toBe(state);
      const stillSale = db
        .prepare("select state from sales_order where id = ?")
        .get(sale.id) as { state: string };
      expect(stillSale.state).toBe("sale");

      db.prepare(
        "update work_order set state = 'done', done_at = 20, updated_at = 20 where id = ?",
      ).run(workOrderId);
      if (index === 0) {
        db.prepare(
          "update purchase_order set cancelled_at = 20 where id = ?",
        ).run(`po-${sale.id}-1`);
      }
      const cancelled = await answered(
        await cancelConfirmed(env, request(undefined), sale.id),
      );
      expect(cancelled.status).toBe(200);
      expect(cancelled.order?.state).toBe("cancel");
    }
  });

  it("ignores a stock SX and a cancelled SX when cancelling a confirmed order", async () => {
    const sale = await confirmedSale(
      CUSTOMER_PREPAID,
      [{ productId: PRICED_NGCS, quantity: 1000 }],
      5_076_000,
    );
    const lineId = must(sale.lines[0], "line0").id;
    seedStockWorkOrder();
    seedWorkOrder(sale.id, lineId, "cancel", 1);

    signIn("director");
    const cancelled = await answered(
      await cancelConfirmed(env, request(undefined), sale.id),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.order?.state).toBe("cancel");
  });

  it("refuses saving an order edit while a stored line has no price", async () => {
    const draft = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    const lineId = must(draft.lines[0], "line0").id;
    db.exec(
      "update product set selling_price = null where id = 'product-priced'",
    );
    signIn("sales", SELLER);
    const lineKeepsPrice = await answered(
      await updateOrder(
        env,
        request({ note: "catalog price cleared" }),
        draft.id,
      ),
    );
    expect(lineKeepsPrice.status).toBe(200);

    db.exec(
      `update sales_order_line set unit_price = null where id = '${lineId}'`,
    );
    const refused = await answered(
      await updateOrder(env, request({ note: "recheck" }), draft.id),
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("line_missing_price");
  });

  it("refuses an order with no line and refuses to empty a draft", async () => {
    signIn("sales", SELLER);
    const empty = await answered(
      await createOrder(
        env,
        request({
          customerId: CUSTOMER_PREPAID,
          brand: "An Nhien",
          orderType: "new_print",
          designFileKey: "design/a.png",
          lines: [],
        }),
      ),
    );
    expect(empty).toMatchObject({ status: 400, error: "empty_order" });

    const draft = await draftOf([
      { productId: PRICED_NGCS, quantity: 10, unitPrice: 9400 },
    ]);
    const cleared = await answered(
      await updateOrder(env, request({ lines: [] }), draft.id),
    );
    expect(cleared).toMatchObject({ status: 400, error: "empty_order" });
    expect(
      db
        .prepare(
          "select count(*) as total from sales_order_line where order_id = ?",
        )
        .get(draft.id),
    ).toEqual({
      total: 1,
    });
  });

  it("refuses an order id that names no order", async () => {
    signIn("sales", SELLER);
    const read = await answered(
      await getOrder(env, request({}), "order-missing"),
    );
    expect(read).toMatchObject({ status: 404, error: "order_not_found" });
    signIn("director");
    const route = await answered(
      await selectOrderRoute(
        env,
        request({ route: "in_house" }),
        "order-missing",
      ),
    );
    expect(route).toMatchObject({ status: 404, error: "order_not_found" });
  });

  it("refuses to save a route when none is chosen", async () => {
    const draft = await draftOf([
      { productId: POUCH_ROTO, quantity: 100, unitPrice: 5000 },
    ]);
    seedPostedReceipt(draft.id, CUSTOMER_PREPAID, 2_700_000, 1);
    expect(
      (await answered(await confirmOrder(env, request(undefined), draft.id)))
        .status,
    ).toBe(200);
    signIn("director");
    const refused = await answered(
      await selectOrderRoute(env, request({ route: "" }), draft.id),
    );
    expect(refused).toMatchObject({ status: 400, error: "missing_route" });
  });

  it("refuses an unknown product and a product that left the active list", async () => {
    signIn("sales", SELLER);
    const orderBody = (productId: string) => ({
      customerId: CUSTOMER_PREPAID,
      brand: "An Nhien",
      orderType: "new_print",
      designFileKey: "design/a.png",
      lines: [{ productId, quantity: 10, unitPrice: 9400 }],
    });

    const ghost = await answered(
      await createOrder(env, request(orderBody("product-ghost"))),
    );
    expect(ghost).toMatchObject({ status: 404, error: "product_not_found" });

    db.prepare("update product set status = 'inactive' where id = ?").run(
      PRICED_NGCS,
    );
    const retired = await answered(
      await createOrder(env, request(orderBody(PRICED_NGCS))),
    );
    expect(retired).toMatchObject({
      status: 400,
      error: "product_not_saleable",
    });
    expect(
      db.prepare("select count(*) as total from sales_order").get(),
    ).toEqual({ total: 0 });
  });
});

describe("optimistic locking on sales order edits", () => {
  function storedUpdatedAt(orderId: string): string {
    const row = db
      .prepare("select updated_at as updatedAt from sales_order where id = ?")
      .get(orderId) as { updatedAt: number };
    return new Date(row.updatedAt * 1000).toISOString();
  }

  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    const draft = await draftOf([{ productId: PRICED_NGCS, quantity: 1000 }]);
    const fresh = storedUpdatedAt(draft.id);

    signIn("sales", SELLER);
    const saved = await answered(
      await updateOrder(
        env,
        request({ note: "ghi chu moi", updatedAt: fresh }),
        draft.id,
      ),
    );
    expect(saved).toMatchObject({ status: 200 });

    db.prepare("update sales_order set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      draft.id,
    );
    const stale = await answered(
      await updateOrder(
        env,
        request({ note: "ghi chu cu", updatedAt: fresh }),
        draft.id,
      ),
    );
    expect(stale).toMatchObject({ status: 409, error: "concurrent_edit" });

    const legacy = await answered(
      await updateOrder(
        env,
        request({ note: "ghi chu khong token" }),
        draft.id,
      ),
    );
    expect(legacy).toMatchObject({ status: 200 });
  });
});
