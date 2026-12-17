import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";
import type { QuotationView } from "../model/quotation.ts";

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

import { cancelConfirmed } from "./cancel.ts";
import { confirmOrder } from "./confirm.ts";
import { createOrder, getOrder } from "./orders.ts";
import {
  cancelQuotation,
  convertQuotation,
  createQuotation,
  getQuotation,
  listQuotations,
  priceQuotation,
  quotationsScreen,
  rejectQuotation,
  updateQuotation,
} from "./quotations.ts";

const SELLER = "employee-sales";
const OTHER_SELLER = "employee-sales-2";
const CUSTOMER_POSTPAID = "customer-post";
const UNPRICED_NGCS = "product-ngcs-unpriced";
const PRICED_NGCS = "product-ngcs-priced";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function req(body?: unknown, method = "POST"): Request {
  return new Request("http://local/api/sales/quotations", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

type TestQuotationReply = {
  status: number;
  error?: string;
  quotation?: QuotationView;
  quotations?: QuotationView[];
  order?: OrderView;
  orderId?: string;
  orderCode?: string;
  productCreated?: boolean;
  [key: string]: unknown;
};

function must<T>(value: T | undefined, label = "value"): T {
  if (value === undefined) throw new Error(`missing ${label}`);
  return value;
}

async function read(response: Response): Promise<TestQuotationReply> {
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...data };
}

function backfillNames(db: DatabaseSync): void {
  db.exec(
    "update partner set full_name = name where full_name is null or trim(full_name) = ''; " +
      "update product set full_name = name where full_name is null or trim(full_name) = ''; " +
      "update material set full_name = name where full_name is null or trim(full_name) = '';",
  );
}

describe("Xin giá (quotation) service & make_sales_order conversion", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-quote-"));
    db.exec("pragma foreign_keys = on");

    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER_POSTPAID}', 'DT-00001', 'Khach Bao Bi A', 'khach bao bi a', 1, 'postpaid', '${SELLER}', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, status, created_at, updated_at) values ` +
        `('${UNPRICED_NGCS}', 'SP-00001', 'Tui NGCS tim Nho', 'tui ngcs tim nho', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 200, 140, 60, 40, 'small', 'purple', null, 'active', 1, 1), ` +
        `('${PRICED_NGCS}', 'SP-00002', 'Tui NGCS do Lon', 'tui ngcs do lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'red', 9400, 'active', 1, 1);` +
        `insert into code_allocation (series, request_id, value, allocated_at) values ('SP', 'seed:1', 1, 1), ('SP', 'seed:2', 2, 1);`,
    );
    backfillNames(db);
  });

  const pouchSpec = (
    name: string,
    lengthMm = 240,
    materialSpec = "PET / MPET / PE Sữa",
  ) => ({
    productName: name,
    quantity: 5000,
    materialSpec,
    pouchStyle: "three_side_seal",
    sealType: "none",
    closure: "zipper",
    features: ["tear_notch"],
    handleType: "none",
    lengthMm,
    widthMm: 160,
    thicknessMic: 80,
  });

  it("holds free material at confirmation and releases it on demand edit or cancellation", async () => {
    db.exec(`
      insert into material (id, code, name, material_group, width_mm, created_at, updated_at)
        values ('reserved-film', 'NVL-R', 'PET 620', 'film', 620, 1, 1);
      insert into stock_ledger_entry (id, move, material_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at)
        values ('stock-r', 'adjustment', 'reserved-film', 'van_phat', 'kg', 5000000, 'adjustment', 'receipt-r', 'director', 1);
      insert into product (id, code, name, full_name, product_group, print_type, pouch_style, seal_type, closure, features, selling_price, created_at, updated_at)
        values ('offset-pouch', 'SP-R', 'Túi offset', 'Túi offset', 'laminated_pouch', 'offset', 'three_side_seal', 'none', 'open', '[]', 5000, 1, 1);
      insert into product_component (id, product_id, material_id, quantity_micros, created_at)
        values ('bom-r', 'offset-pouch', 'reserved-film', 10000, 1);
      insert into sales_order (id, code, customer_id, order_type, design_file_key, payment_mode, state, created_at, updated_at) values
        ('hold-1', 'DH-R1', '${CUSTOMER_POSTPAID}', 'new_print', 'design.png', 'postpaid', 'draft', 1, 1),
        ('hold-2', 'DH-R2', '${CUSTOMER_POSTPAID}', 'new_print', 'design.png', 'postpaid', 'draft', 1, 1);
      insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values
        ('line-r1', 'hold-1', 'offset-pouch', 'Túi offset', 'laminated_pouch', 'offset', 'in_house', 300000000, 5000, '{}', 1, 1),
        ('line-r2', 'hold-2', 'offset-pouch', 'Túi offset', 'laminated_pouch', 'offset', 'in_house', 300000000, 5000, '{}', 1, 1);
    `);
    signIn("director");
    expect((await confirmOrder(env, req(), "hold-1")).status).toBe(200);

    signIn("sales", SELLER);
    expect(
      (
        await createQuotation(
          env,
          req({
            customerId: CUSTOMER_POSTPAID,
            brand: "Bao Bi Xanh",
            productGroup: "laminated_pouch",
            printType: "rotogravure",
            hasCylinder: true,
            lines: [{ ...pouchSpec("Bao Bi Xanh PET"), strictSize: false }],
          }),
        )
      ).status,
    ).toBe(201);
    signIn("director");
    const freeFilm = async () =>
      (
        await read(
          await quotationsScreen(
            env,
            new Request("http://local/api/sales/quotations/screen?period=all"),
          ),
        )
      ).filmStock;
    expect(await freeFilm()).toMatchObject([
      { id: "reserved-film", quantityMicros: 2_000_000 },
    ]);

    expect((await confirmOrder(env, req(), "hold-2")).status).toBe(200);
    expect(await freeFilm()).toEqual([]);
    const held = db.prepare(
      "select quantity_micros from material_reservation order by sales_order_line_id",
    );
    expect(held.all()).toEqual([
      { quantity_micros: 3_000_000 },
      { quantity_micros: 2_000_000 },
    ]);
    db.exec(
      "update sales_order_line set quantity_micros = 100000000 where id = 'line-r2'",
    );
    expect(await freeFilm()).toMatchObject([
      { id: "reserved-film", quantityMicros: 2_000_000 },
    ]);
    expect(
      (await cancelConfirmed(env, req({ reason: "Khách hủy" }), "hold-1"))
        .status,
    ).toBe(200);
    expect(await freeFilm()).toMatchObject([
      { id: "reserved-film", quantityMicros: 5_000_000 },
    ]);
    expect(held.all()).toEqual([]);
  });

  it("returns positive, shared film stock only for flexible gravure pricing", async () => {
    db.exec(`
      insert into material (id, code, name, material_group, width_mm, created_at, updated_at) values
        ('film', 'NVL-1', 'PET', 'film', 620, 1, 1),
        ('empty', 'NVL-2', 'PE', 'film', null, 1, 1),
        ('other', 'NVL-3', 'Other warehouse', 'film', 600, 1, 1);
      insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values
        ('a', 'adjustment', 'film', null, 'van_phat', 'kg', 5000000, 'adjustment', 'first', 'director', 1),
        ('b', 'adjustment', 'film', null, 'van_phat', 'kg', -2000000, 'adjustment', 'second', 'director', 1),
        ('c', 'adjustment', 'other', null, 'blowing_machine', 'kg', 8000000, 'adjustment', 'third', 'director', 1),
        ('d', 'adjustment', 'film', 'product-ngcs-priced', 'van_phat', 'kg', 1000000, 'adjustment', 'fourth', 'director', 1);
    `);
    for (const [printType, strictSize] of [
      ["offset", false],
      ["rotogravure", true],
      ["rotogravure", false],
    ] as const) {
      signIn("sales", SELLER);
      const created = await read(
        await createQuotation(
          env,
          req({
            customerId: CUSTOMER_POSTPAID,
            brand: "Bao Bi Xanh",
            productGroup: "laminated_pouch",
            printType,
            hasCylinder: true,
            lines: [
              {
                ...pouchSpec(`Bao Bi Xanh ${printType} ${strictSize}`),
                strictSize,
              },
            ],
          }),
        ),
      );
      expect(created.status).toBe(201);
      const request = new Request(
        "http://local/api/sales/quotations/screen?period=all",
      );
      expect(
        (await read(await quotationsScreen(env, request))).filmStock,
      ).toEqual([]);
      signIn("director");
      expect(
        (await read(await quotationsScreen(env, request))).filmStock,
      ).toEqual(
        printType === "rotogravure" && !strictSize
          ? [
              {
                id: "film",
                name: "PET",
                widthMm: 620,
                thicknessMic: null,
                isOffcut: false,
                unit: "kg",
                quantityMicros: 3_000_000,
              },
            ]
          : [],
      );
    }
  });

  it("runs multi-variant rotogravure Xin giá -> uniform QLSX pricing -> MOQ guard -> SP-NNNNN + draft DH conversion", async () => {
    signIn("sales", SELLER);
    const created = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          brand: "Bao Bi Xanh",
          productGroup: "laminated_pouch",
          printType: "rotogravure",
          hasCylinder: false,
          colorCount: 5,
          designFileKey: "design/ca-phe.png",
          lines: [
            { ...pouchSpec("Tui bun bo - Bao Bi Xanh", 240), strictSize: true },
            pouchSpec("Tui hu tieu - Bao Bi Xanh", 240),
          ],
        }),
      ),
    );
    expect(created.status).toBe(201);
    const createdQuote = must(created.quotation, "quotation");
    const line0 = must(createdQuote.lines[0], "line0");
    const line1 = must(createdQuote.lines[1], "line1");
    expect(line0.spec.strictSize).toBe(true);
    expect(line1.spec.strictSize).toBe(false);
    expect(createdQuote.code).toMatch(/^BG-\d{4}-\d{3}$/);
    expect(createdQuote.state).toBe("pending_price");
    expect(createdQuote.lines.length).toBe(2);

    expect(
      (
        await read(
          await priceQuotation(
            env,
            req({
              cylinderUnitPrice: 2_500_000,
              unitPrice: 4000,
              moq: 3000,
            }),
            createdQuote.id,
          ),
        )
      ).status,
    ).toBe(403);

    signIn("accountant");
    expect(
      (
        await read(
          await priceQuotation(
            env,
            req({
              cylinderUnitPrice: 2_500_000,
              unitPrice: 4000,
              moq: 3000,
            }),
            createdQuote.id,
          ),
        )
      ).status,
    ).toBe(403);

    signIn("workshop_manager");
    const mismatched = await read(
      await priceQuotation(
        env,
        req({
          cylinderUnitPrice: 2_500_000,
          lines: [
            { lineId: line0.id, unitPrice: 4200, moq: 4000 },
            { lineId: line1.id, unitPrice: 5100, moq: 4000 },
          ],
        }),
        createdQuote.id,
      ),
    );
    expect(mismatched.status).toBe(400);
    expect(mismatched.error).toBe("invalid_spec");

    const priced = await read(
      await priceQuotation(
        env,
        req({
          cylinderUnitPrice: 2_500_000,
          unitPrice: 4500,
          moq: 4000,
        }),
        createdQuote.id,
      ),
    );
    expect(priced.status).toBe(200);
    const pricedQuote = must(priced.quotation, "quotation");
    expect(pricedQuote.state).toBe("priced");
    expect(pricedQuote.cylinderQuantity).toBe(5);
    expect(pricedQuote.toolAmount).toBe(12_500_000);

    signIn("sales", SELLER);
    const belowMoq = await read(
      await convertQuotation(
        env,
        req({
          quantities: {
            [line0.id]: 4000,
            [line1.id]: 3999,
          },
        }),
        createdQuote.id,
      ),
    );
    expect(belowMoq.status).toBe(400);
    expect(belowMoq.error).toBe("below_moq");

    const converted = await read(
      await convertQuotation(
        env,
        req({
          designFileKeys: {
            [line0.id]: "design/bun-bo.png",
            [line1.id]: "design/hu-tieu.png",
          },
        }),
        createdQuote.id,
      ),
    );
    expect(converted.status).toBe(201);
    expect(converted.quotation?.state).toBe("converted");
    expect(converted.orderCode).toMatch(/^DH-\d{4}-\d{3}$/);

    const orderRes = await read(
      await getOrder(
        env,
        req(undefined, "GET"),
        must(converted.orderId, "orderId"),
      ),
    );
    const order = must(orderRes.order, "order");
    expect(order.state).toBe("draft");
    expect(order.quotationId).toBe(createdQuote.id);
    expect(order.quotationCode).toBe(createdQuote.code);
    expect(order.orderType).toBe("new_print");
    expect(order.tool).toEqual({
      cylinderQuantity: 5,
      cylinderUnitPrice: 2_500_000,
      plateFee: 0,
    });
    expect(order.lines.length).toBe(2);
    expect(order.lines[0]?.designFileKey).toBe("design/bun-bo.png");
    expect(order.lines[1]?.designFileKey).toBe("design/hu-tieu.png");

    const readStrictSize = (lineId: string) =>
      db
        .prepare(
          "select json_extract(spec_json, '$.strictSize') as strictSize from sales_order_line where id = ?",
        )
        .get(lineId);
    expect(readStrictSize(order.lines[0]!.id)).toEqual({ strictSize: 1 });
    expect(readStrictSize(order.lines[1]!.id)).toEqual({ strictSize: 0 });

    const secondConvert = await read(
      await convertQuotation(env, req({}), createdQuote.id),
    );
    expect(secondConvert.status).toBe(400);
    expect(secondConvert.error).toBe("quotation_not_convertible");

    const mintedRows = db
      .prepare(
        "select customer_id, material_spec from product where customer_id = ?",
      )
      .all(CUSTOMER_POSTPAID) as {
      customer_id: string;
      material_spec: string | null;
    }[];
    expect(mintedRows.length).toBe(2);
    expect(
      mintedRows.every((row) => row.material_spec === "PET / MPET / PE Sữa"),
    ).toBe(true);
  });

  it("carries offset plate_fee once onto first converted order, preserves across draft cancel, and clears at Confirm", async () => {
    signIn("sales", SELLER);
    const q = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          brand: "Khach Offset",
          productGroup: "laminated_pouch",
          printType: "offset",
          designFileKey: "design/offset.png",
          lines: [pouchSpec("Tui offset ban dau - Khach Offset", 220)],
        }),
      ),
    );
    expect(q.status).toBe(201);
    const quote = must(q.quotation, "quotation");
    signIn("workshop_manager");
    await priceQuotation(
      env,
      req({
        plateFee: 1_800_000,
        unitPrice: 3500,
        moq: 2000,
      }),
      quote.id,
    );

    signIn("sales", SELLER);
    const conv = await read(await convertQuotation(env, req({}), quote.id));
    expect(conv.status).toBe(201);
    const productId = must(
      conv.quotation?.lines[0]?.convertedProductId,
      "convertedProductId",
    );
    const convOrderId = must(conv.orderId, "orderId");

    const firstOrder = await read(
      await getOrder(env, req(undefined, "GET"), convOrderId),
    );
    expect(firstOrder.order?.tool.plateFee).toBe(1_800_000);
    expect(firstOrder.order?.hasPendingPlateFee).toBe(true);

    const directSecond = await read(
      await createOrder(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          orderType: "reprint",
          designFileKey: "design/offset.png",
          lines: [{ productId, quantity: 3000 }],
        }),
      ),
    );
    expect(directSecond.status).toBe(201);
    expect(directSecond.order?.tool.plateFee).toBe(0);

    const confirmed = await read(
      await confirmOrder(env, req(undefined), convOrderId),
    );
    expect(confirmed.status).toBe(200);
    const remainingPending = (
      db
        .prepare("select pending_plate_fee as p from product where id = ?")
        .get(productId) as { p: number }
    ).p;
    expect(remainingPending).toBe(0);

    signIn("director");
    const cancelled = await read(
      await cancelConfirmed(
        env,
        req({ reason: "huy don offset" }),
        convOrderId,
      ),
    );
    expect(cancelled.status).toBe(200);
    const afterSaleCancel = (
      db
        .prepare("select pending_plate_fee as p from product where id = ?")
        .get(productId) as { p: number }
    ).p;
    expect(afterSaleCancel).toBe(0);
  });

  it("blocks tui_ngcs completely, enforces custom brand-in-name + spec cohesion, and supports multi-size bulk single_film_pouch", async () => {
    signIn("sales", SELLER);
    const dup = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          brand: "do lon",
          productGroup: "laminated_pouch",
          printType: "no_print",
          lines: [pouchSpec("  tui ngcs do lon  ", 220)],
        }),
      ),
    );
    expect(dup.status).toBe(409);
    expect(dup.error).toBe("duplicate_name");

    const newStock = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          productGroup: "tui_ngcs",
          printType: "silk_screen",
          lines: [{ productName: "NGCS moi", quantity: 1000 }],
        }),
      ),
    );
    expect(newStock.status).toBe(400);
    expect(newStock.error).toBe("mixed_product_group");

    const existingStock = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          productGroup: "tui_ngcs",
          printType: "silk_screen",
          lines: [{ productId: UNPRICED_NGCS, quantity: 500 }],
        }),
      ),
    );
    expect(existingStock.status).toBe(400);
    expect(existingStock.error).toBe("mixed_product_group");

    const missingBrandName = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          brand: "Sen Vang",
          productGroup: "laminated_pouch",
          printType: "no_print",
          lines: [pouchSpec("Tui khong co thuong hieu", 220)],
        }),
      ),
    );
    expect(missingBrandName.status).toBe(400);
    expect(missingBrandName.error).toBe("invalid_spec");

    const mixedCustomSpecs = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          brand: "Sen Vang",
          productGroup: "laminated_pouch",
          printType: "no_print",
          lines: [
            pouchSpec("Tui Nho - Sen Vang", 220),
            pouchSpec("Tui Lon - Sen Vang", 300),
          ],
        }),
      ),
    );
    expect(mixedCustomSpecs.status).toBe(400);
    expect(mixedCustomSpecs.error).toBe("mixed_spec");

    const multiSizeBulk = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          productGroup: "single_film_pouch",
          printType: "silk_screen",
          designFileKey: "design/film.png",
          lines: [
            {
              productName: "Tui mang don 20x30",
              quantity: 50,
              materialSpec: "PE Trong",
              pouchStyle: "flat_open_bag",
              sealType: "none",
              closure: "open",
              features: [],
              lengthMm: 300,
              widthMm: 200,
              thicknessMic: 50,
            },
            {
              productName: "Tui mang don 25x35",
              quantity: 80,
              materialSpec: "PE Trong",
              pouchStyle: "flat_open_bag",
              sealType: "none",
              closure: "open",
              features: [],
              lengthMm: 350,
              widthMm: 250,
              thicknessMic: 50,
            },
          ],
        }),
      ),
    );
    expect(multiSizeBulk.status).toBe(201);

    signIn("workshop_manager");
    const bulkQuote = must(multiSizeBulk.quotation, "quotation");
    const pricedBulk = await read(
      await priceQuotation(
        env,
        req({
          lines: [
            {
              lineId: must(bulkQuote.lines[0], "line0").id,
              unitPrice: 52000,
              moq: 30,
            },
            {
              lineId: must(bulkQuote.lines[1], "line1").id,
              unitPrice: 54000,
              moq: 40,
            },
          ],
        }),
        bulkQuote.id,
      ),
    );
    expect(pricedBulk.status).toBe(200);

    signIn("sales", SELLER);
    const missingBrand = await read(
      await convertQuotation(env, req({}), bulkQuote.id),
    );
    expect(missingBrand.status).toBe(400);
    expect(missingBrand.error).toBe("missing_brand");

    const okConvert = await read(
      await convertQuotation(env, req({ brand: "Tim Xanh" }), bulkQuote.id),
    );
    expect(okConvert.status).toBe(201);
  });

  it("handles expiry (15 days), edit while pending_price, reject, cancel, and sales isolation", async () => {
    signIn("sales", SELLER);
    const q = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          productGroup: "single_film_pouch",
          printType: "no_print",
          lines: [
            {
              productName: "Tui mang don 25kg",
              quantity: 25.5,
              pouchStyle: "flat_open_bag",
              sealType: "none",
              closure: "open",
              features: [],
              lengthMm: 400,
              widthMm: 250,
              thicknessMic: 70,
            },
          ],
        }),
      ),
    );
    expect(q.status).toBe(201);
    const qQuote = must(q.quotation, "quotation");
    expect(qQuote.lines[0]?.quantity).toBe(25.5);

    const edited = await read(
      await updateQuotation(
        env,
        req(
          {
            customerId: CUSTOMER_POSTPAID,
            productGroup: "single_film_pouch",
            printType: "no_print",
            note: "doi so luong",
            lines: [
              {
                productName: "Tui mang don 30kg",
                quantity: 30.25,
                pouchStyle: "flat_open_bag",
                sealType: "none",
                closure: "open",
                features: [],
                lengthMm: 400,
                widthMm: 250,
                thicknessMic: 70,
              },
            ],
          },
          "PATCH",
        ),
        qQuote.id,
      ),
    );
    expect(edited.status).toBe(200);
    expect(edited.quotation?.lines[0]?.quantity).toBe(30.25);

    signIn("workshop_manager");
    expect(
      (await read(await rejectQuotation(env, req({}), qQuote.id))).error,
    ).toBe("missing_reason");
    const rejected = await read(
      await rejectQuotation(
        env,
        req({ reason: "khong du kho mang" }),
        qQuote.id,
      ),
    );
    expect(rejected.status).toBe(200);
    expect(rejected.quotation?.state).toBe("rejected");

    signIn("sales", SELLER);
    const q2 = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          brand: "An Phat",
          productGroup: "laminated_roll",
          printType: "no_print",
          lines: [
            {
              productName: "Cuon ghep 350mm - An Phat",
              quantity: 100.5,
              materialSpec: "PET / PE Sữa",
              webWidthMm: 700,
              finishedWidthMm: 350,
            },
          ],
        }),
      ),
    );
    expect(q2.status).toBe(201);
    const q2Quote = must(q2.quotation, "quotation");
    signIn("workshop_manager");
    await priceQuotation(env, req({ unitPrice: 45000, moq: 50 }), q2Quote.id);
    db.exec(`update quotation set expires_at = 1 where id = '${q2Quote.id}'`);
    signIn("sales", SELLER);
    const expConvert = await read(
      await convertQuotation(env, req({}), q2Quote.id),
    );
    expect(expConvert.status).toBe(400);
    expect(expConvert.error).toBe("quotation_not_convertible");
    const fetched = await read(
      await getQuotation(env, req(undefined, "GET"), q2Quote.id),
    );
    expect(fetched.quotation?.state).toBe("expired");

    signIn("sales", OTHER_SELLER);
    expect(
      (await read(await listQuotations(env, req(undefined, "GET")))).quotations,
    ).toEqual([]);

    signIn("sales", SELLER);
    const q3 = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          brand: "An Phat",
          productGroup: "laminated_pouch",
          printType: "no_print",
          lines: [pouchSpec("Tui huy - An Phat", 180)],
        }),
      ),
    );
    expect(q3.status).toBe(201);
    const cancelled = await read(
      await cancelQuotation(
        env,
        req({ reason: "khach ngung" }),
        must(q3.quotation, "quotation").id,
      ),
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.quotation?.state).toBe("cancel");
  });

  it("refuses an empty quotation and an id that names no quotation", async () => {
    signIn("sales", SELLER);
    const empty = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          productGroup: "laminated_pouch",
          printType: "no_print",
          lines: [],
        }),
      ),
    );
    expect(empty).toMatchObject({ status: 400, error: "empty_order" });

    const missing = await read(await getQuotation(env, req(), "quote-missing"));
    expect(missing).toMatchObject({
      status: 404,
      error: "quotation_not_found",
    });
    const patched = await read(
      await updateQuotation(
        env,
        req(
          {
            customerId: CUSTOMER_POSTPAID,
            productGroup: "laminated_pouch",
            printType: "no_print",
            lines: [],
          },
          "PATCH",
        ),
        "quote-missing",
      ),
    );
    expect(patched).toMatchObject({
      status: 404,
      error: "quotation_not_found",
    });
  });

  it("refuses to edit or price a cancelled quotation", async () => {
    signIn("sales", SELLER);
    const created = await read(
      await createQuotation(
        env,
        req({
          customerId: CUSTOMER_POSTPAID,
          productGroup: "single_film_pouch",
          printType: "no_print",
          lines: [
            {
              productName: "Tui mang don 30kg",
              quantity: 30,
              pouchStyle: "flat_open_bag",
              sealType: "none",
              closure: "open",
              features: [],
              lengthMm: 400,
              widthMm: 250,
              thicknessMic: 70,
            },
          ],
        }),
      ),
    );
    expect(created.status).toBe(201);
    const quote = must(created.quotation, "quotation");
    const cancelled = await read(
      await cancelQuotation(env, req({ reason: "khach ngung" }), quote.id),
    );
    expect(cancelled.quotation?.state).toBe("cancel");

    const edited = await read(
      await updateQuotation(
        env,
        req(
          {
            customerId: CUSTOMER_POSTPAID,
            productGroup: "single_film_pouch",
            printType: "no_print",
            lines: [
              {
                productName: "Tui mang don 35kg",
                quantity: 35,
                pouchStyle: "flat_open_bag",
                sealType: "none",
                closure: "open",
                features: [],
                lengthMm: 400,
                widthMm: 250,
                thicknessMic: 70,
              },
            ],
          },
          "PATCH",
        ),
        quote.id,
      ),
    );
    expect(edited).toMatchObject({
      status: 400,
      error: "invalid_quotation_state",
    });

    signIn("workshop_manager");
    const priced = await read(
      await priceQuotation(
        env,
        req({
          lines: [{ lineId: quote.lines[0]?.id, unitPrice: 5000, moq: 1000 }],
        }),
        quote.id,
      ),
    );
    expect(priced).toMatchObject({
      status: 400,
      error: "invalid_quotation_state",
    });
    expect(
      db.prepare("select state from quotation where id = ?").get(quote.id),
    ).toEqual({ state: "cancel" });
  });
});

describe("optimistic locking on quotation edits", () => {
  let db: DatabaseSync;
  let env: Env;

  const linePayload = {
    productName: "Tui mang don 25kg",
    quantity: 25.5,
    pouchStyle: "flat_open_bag",
    sealType: "none",
    closure: "open",
    features: [],
    lengthMm: 400,
    widthMm: 250,
    thicknessMic: 70,
  };

  const quotationPayload = {
    customerId: CUSTOMER_POSTPAID,
    productGroup: "single_film_pouch",
    printType: "no_print",
    lines: [linePayload],
  };

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-quote-lock-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER_POSTPAID}', 'DT-00001', 'Khach Bao Bi A', 'khach bao bi a', 1, 'postpaid', '${SELLER}', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, status, created_at, updated_at) values ` +
        `('${UNPRICED_NGCS}', 'SP-00001', 'Tui NGCS tim Nho', 'tui ngcs tim nho', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 200, 140, 60, 40, 'small', 'purple', null, 'active', 1, 1), ` +
        `('${PRICED_NGCS}', 'SP-00002', 'Tui NGCS do Lon', 'tui ngcs do lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'red', 9400, 'active', 1, 1)`,
    );
    backfillNames(db);
  });

  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    signIn("sales", SELLER);
    const created = await read(
      await createQuotation(env, req(quotationPayload)),
    );
    expect(created.status).toBe(201);
    const quoteId = must(created.quotation, "quotation").id;
    const row = db
      .prepare("select updated_at as updatedAt from quotation where id = ?")
      .get(quoteId) as {
      updatedAt: number;
    };
    const fresh = new Date(row.updatedAt * 1000).toISOString();

    const saved = await read(
      await updateQuotation(
        env,
        req(
          { ...quotationPayload, note: "ghi chu moi", updatedAt: fresh },
          "PATCH",
        ),
        quoteId,
      ),
    );
    expect(saved.status).toBe(200);

    db.prepare("update quotation set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      quoteId,
    );
    const stale = await read(
      await updateQuotation(
        env,
        req(
          { ...quotationPayload, note: "ghi chu cu", updatedAt: fresh },
          "PATCH",
        ),
        quoteId,
      ),
    );
    expect(stale).toMatchObject({ status: 409, error: "concurrent_edit" });

    const legacy = await read(
      await updateQuotation(
        env,
        req({ ...quotationPayload, note: "khong token" }, "PATCH"),
        quoteId,
      ),
    );
    expect(legacy.status).toBe(200);
  });
});

describe("quotation list D1 bound-parameter cap", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-quote-cap-"));
    db.exec("pragma foreign_keys = on");
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('${CUSTOMER_POSTPAID}', 'DT-00001', 'Khach Bao Bi A', 'khach bao bi a', 1, 'postpaid', '${SELLER}', 0, 'active', 1, 1)`,
    );
  });

  function trackBinds(source: Env): { tracked: Env; counts: number[] } {
    const counts: number[] = [];
    const rawPrepare = source.DB.prepare.bind(source.DB);
    const trackedDb = {
      ...source.DB,
      prepare: (sql: string) => {
        const statement = rawPrepare(sql) as unknown as {
          bind: (...args: unknown[]) => unknown;
          [key: string]: unknown;
        };
        const rawBind = statement.bind.bind(statement) as (
          ...args: unknown[]
        ) => unknown;
        return {
          ...statement,
          bind: (...args: unknown[]) => {
            counts.push(args.length);
            return rawBind(...args);
          },
        };
      },
    };
    return { tracked: { ...source, DB: trackedDb } as unknown as Env, counts };
  }

  it("lists 120 quotations with converted orders while every statement binds at most 100 parameters", async () => {
    signIn("sales", SELLER);
    const COUNT = 120;
    const orderValues: string[] = [];
    const quoteValues: string[] = [];
    const lineValues: string[] = [];
    const expectedCodes = new Map<string, string>();
    for (let index = 0; index < COUNT; index += 1) {
      const orderId = `o-cap-${index}`;
      const code = `DH-CAP-${String(index).padStart(4, "0")}`;
      expectedCodes.set(orderId, code);
      orderValues.push(
        `('${orderId}', '${code}', '${CUSTOMER_POSTPAID}', 'postpaid', 8, 'sale', ${index + 1}, ${index + 1})`,
      );
      quoteValues.push(
        `('q-cap-${index}', 'BG-CAP-${index}', '${CUSTOMER_POSTPAID}', 'laminated_pouch', 'silk_screen', 'converted', '${orderId}', 'employee-director', ${index + 1}, ${index + 1})`,
      );
      lineValues.push(
        `('ql-cap-${index}', 'q-cap-${index}', 'Tui cap ${index}', 5000000, '{}', ${index + 1}, ${index + 1})`,
      );
    }
    db.exec(
      `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ` +
        orderValues.join(","),
    );
    db.exec(
      `insert into quotation (id, code, customer_id, product_group, print_type, state, converted_order_id, created_by, created_at, updated_at) values ` +
        quoteValues.join(","),
    );
    db.exec(
      `insert into quotation_line (id, quotation_id, product_name, quantity_micros, spec_json, created_at, updated_at) values ` +
        lineValues.join(","),
    );

    const { tracked, counts } = trackBinds(env);
    const listed = await read(
      await listQuotations(tracked, req(undefined, "GET")),
    );
    expect(listed.status).toBe(200);
    const quotations = must(listed.quotations, "quotations");
    expect(quotations).toHaveLength(COUNT);
    for (const view of quotations) {
      expect(view.lines).toHaveLength(1);
      expect(view.convertedOrderCode).toBe(
        expectedCodes.get(view.convertedOrderId ?? "") ?? null,
      );
    }
    expect(counts.length).toBeGreaterThan(0);
    expect(Math.max(...counts)).toBeLessThanOrEqual(100);
  });
});
