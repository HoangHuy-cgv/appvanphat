import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Env } from "../../platform/public.ts";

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
  cancelDeliveryDraft,
  loadOrderView,
  readDeliveryBoard,
  replaceDeliveryPhoto as replaceDeliveryPhotoRecord,
} from "../../sales/public.ts";
import {
  cancelDelivery,
  confirmDelivery,
  createDelivery,
  replaceDeliveryPhoto,
} from "./deliveries.ts";
import { readDeliveryPhoto, uploadDeliveryPhoto } from "./uploads.ts";

const CUSTOMER = "customer-1";
const STOCK_PRODUCT = "product-film";
const PRODUCTION_PRODUCT = "product-roll";
const SILK_PRODUCT = "product-silk";
const STOCK_ORDER = "order-stock";
const STOCK_LINE = "sol-stock";
const PRODUCTION_ORDER = "order-production";
const PRODUCTION_LINE = "sol-production";
const SILK_ORDER = "order-silk";
const SILK_LINE = "sol-silk";
const PHOTO_A = "delivery-photo-00000000-0000-0000-0000-00000000000a.png";
const PHOTO_B = "delivery-photo-00000000-0000-0000-0000-00000000000b.png";
const PIECE = 1_000_000;

type Answer = { status: number; error?: string; [key: string]: unknown };
type Delivery = {
  id: string;
  code: string;
  state: string;
  photoKey: string | null;
  postedBy: string | null;
  postedAt: unknown;
  createdBy: string;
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

function req(body?: unknown): Request {
  return new Request("http://local/api/inventory", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
}

function rawReq(
  bytes: Uint8Array,
  type: string,
  contentLength?: number,
): Request {
  const headers: Record<string, string> = { "content-type": type };
  if (contentLength !== undefined)
    headers["content-length"] = String(contentLength);
  return new Request("http://local/api/inventory", {
    method: "POST",
    headers,
    body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
  });
}

async function answered(response: Response): Promise<Answer> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

function deliveryOf(answer: Answer): Delivery {
  expect(answer.error).toBeUndefined();
  return answer.delivery as Delivery;
}

function seedPhoto(key: string): void {
  media.set(key, {
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    type: "image/png",
    uploadedBy: null,
  });
}

function seedProduct(
  id: string,
  code: string,
  productGroup: string,
  printType: string,
  options: { closure?: string } = {},
): void {
  const closure =
    options.closure === undefined ? "null" : `'${options.closure}'`;
  db.exec(
    "insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values " +
      `('${id}', '${code}', '${code}', '${code}', '${productGroup}', '${printType}', null, null, ${closure}, '[]', 'none', null, null, null, null, null, 60, null, null, null, null, 10000, null, null, 0, 'active', 1, 1)`,
  );
}

function seedOrder(input: {
  id: string;
  code: string;
  lineId: string;
  productId: string;
  productGroup: string;
  printType: string;
  quantityMicros: number;
  unitPrice: number;
  paymentMode: "prepaid" | "postpaid" | "credit";
  route?: string | null;
}): void {
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ('${input.id}', '${input.code}', '${CUSTOMER}', '${input.paymentMode}', 8, 'sale', 1, 1)`,
  );
  const route =
    input.route === null || input.route === undefined
      ? "null"
      : `'${input.route}'`;
  db.exec(
    "insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values " +
      `('${input.lineId}', '${input.id}', '${input.productId}', '${input.productId}', '${input.productGroup}', '${input.printType}', ${route}, ${input.quantityMicros}, ${input.unitPrice}, '{}', 1, 1)`,
  );
}

function seedStock(
  productId: string,
  unit: string,
  quantityMicros: number,
): void {
  db.exec(
    "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values " +
      `('stock-${productId}', 'adjustment', null, '${productId}', 'van_phat', '${unit}', ${quantityMicros}, 'adjustment', 'seed', 'director', 1)`,
  );
}

function seedProduction(lineId: string, producedMicros: number): void {
  db.exec(
    `insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('${lineId}', ${producedMicros}, 0, 1)`,
  );
}

function seedPayment(orderId: string, amount: number): void {
  db.exec(
    "insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values " +
      `('cv-1', 'PT-2611-001', 'receive', 'customer_receipt', '${CUSTOMER}', 'cash', 'van_phat', ${amount}, 'posted', 'accountant', 'accountant', 1, 1, 1)`,
  );
  db.exec(
    "insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values " +
      `('cvl-1', 'cv-1', 'sales_order', '${orderId}', ${amount}, 1, 1)`,
  );
}

function seedAccessoryStage(
  orderId: string,
  lineId: string,
  productId: string,
): void {
  db.exec(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, created_by, created_at, updated_at) values " +
      `('wo-1', 'SX-2611-001', 'sales', '${orderId}', '${lineId}', '${productId}', 'Pouch', 'laminated_pouch', 'rotogravure', 'in_house', ${600 * PIECE}, 'in_progress', 'workshop_manager', 1, 1)`,
  );
  db.exec(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, scrap_micros, reported_by, created_at, updated_at) values " +
      `('wos-1', 'wo-1', 'accessories', 1, ${600 * PIECE}, null, null, null, null, 1, 1)`,
  );
}

function seedSilkJobs(): void {
  db.exec(
    "insert into print_job (id, code, supplier_id, state, invoiced, created_by, created_at, updated_at) values ('job-1', 'IN-2611-001', 'silk-shop', 'partial', 0, 'accountant', 1, 1)",
  );
  db.exec(
    "insert into print_job_line (id, print_job_id, position, sales_order_id, sales_order_line_id, product_id, name, unit, sent_micros, returned_micros, damaged_micros, unit_price, created_at, updated_at) values " +
      `('pjl-1', 'job-1', 1, '${SILK_ORDER}', '${SILK_LINE}', '${SILK_PRODUCT}', 'Silk', 'kg', ${500 * PIECE}, ${500 * PIECE}, 0, 1000, 1, 1), ` +
      `('pjl-2', 'job-1', 2, '${SILK_ORDER}', '${SILK_LINE}', '${SILK_PRODUCT}', 'Silk', 'kg', ${500 * PIECE}, 0, 0, 1000, 1, 1)`,
  );
}

function seedStockOrder(
  paymentMode: "prepaid" | "postpaid" | "credit",
  quantityMicros = 600 * PIECE,
): void {
  seedProduct(STOCK_PRODUCT, "SP-00001", "single_film_pouch", "no_print");
  seedOrder({
    id: STOCK_ORDER,
    code: "DH-2611-001",
    lineId: STOCK_LINE,
    productId: STOCK_PRODUCT,
    productGroup: "single_film_pouch",
    printType: "no_print",
    quantityMicros,
    unitPrice: 10000,
    paymentMode,
  });
}

async function draft(
  orderId: string,
  lineId: string,
  quantity: number,
  photoKey: string | null,
): Promise<Answer> {
  return answered(
    await createDelivery(
      env,
      req({ salesOrderId: orderId, lines: [{ lineId, quantity }], photoKey }),
    ),
  );
}

function ledgerRows(): {
  move: string;
  quantity_micros: number;
  reference_type: string;
}[] {
  return db
    .prepare(
      "select move, quantity_micros, reference_type from stock_ledger_entry order by rowid",
    )
    .all() as never;
}

function deliveryRows(): {
  move: string;
  quantity_micros: number;
  reference_type: string;
}[] {
  return db
    .prepare(
      "select move, quantity_micros, reference_type from stock_ledger_entry where move = 'delivery' order by rowid",
    )
    .all() as never;
}

function balance(productId: string): number {
  const row = db
    .prepare(
      "select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where product_id = ?",
    )
    .get(productId) as { total: number };
  return Number(row.total);
}

beforeEach(() => {
  const opened = freshDatabase("v3-inventory-delivery-");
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
});

describe("delivery drafts", () => {
  it("lets the accountant and the director draft without deducting stock", async () => {
    seedStockOrder("credit");
    seedPhoto(PHOTO_A);
    for (const role of ["accountant", "director"] as const) {
      signIn(role);
      const answer = await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A);
      expect(answer.status).toBe(201);
      const created = deliveryOf(answer);
      expect(created).toMatchObject({
        state: "delivery_draft",
        createdBy: `employee-${role}`,
      });
      expect(created.code).toMatch(/^PX-\d{4}-\d{3}$/);
    }
    expect(ledgerRows()).toEqual([]);
  });
});

describe("delivery confirmation", () => {
  it("confirms as the accountant and deducts the delivered quantity", async () => {
    seedStockOrder("credit");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );

    signIn("accountant");
    const answer = await answered(
      await confirmDelivery(env, req(), created.id),
    );
    expect(answer.status).toBe(200);
    const confirmed = deliveryOf(answer);
    expect(confirmed.state).toBe("delivery_done");
    expect(confirmed.postedBy).toBe("employee-accountant");
    expect(confirmed.postedAt).not.toBeNull();
    expect(deliveryRows()).toEqual([
      {
        move: "delivery",
        quantity_micros: -600 * PIECE,
        reference_type: "delivery",
      },
    ]);
    expect(balance(STOCK_PRODUCT)).toBe(400 * PIECE);

    signIn("accountant");
    expect(await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A)).toEqual({
      status: 400,
      error: "invalid_quantity",
    });
  });

  it("confirms as the director on its own credit order", async () => {
    seedStockOrder("credit");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );

    signIn("director");
    const answer = await answered(
      await confirmDelivery(env, req(), created.id),
    );
    expect(answer.status).toBe(200);
    const confirmed = deliveryOf(answer);
    expect(confirmed.state).toBe("delivery_done");
    expect(confirmed.postedBy).toBe("employee-director");
    expect(confirmed.postedAt).not.toBeNull();
    expect(deliveryRows()).toEqual([
      {
        move: "delivery",
        quantity_micros: -600 * PIECE,
        reference_type: "delivery",
      },
    ]);
  });

  it("refuses confirm from sales with no_permission and a photo-less draft with photo_required", async () => {
    seedStockOrder("credit");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );
    signIn("sales");
    expect(
      await answered(await confirmDelivery(env, req(), created.id)),
    ).toEqual({
      status: 403,
      error: "no_permission",
    });

    signIn("accountant");
    const noPhoto = deliveryOf(await draft(STOCK_ORDER, STOCK_LINE, 600, null));
    expect(
      await answered(await confirmDelivery(env, req(), noPhoto.id)),
    ).toEqual({
      status: 400,
      error: "photo_required",
    });
  });

  it("blocks a postpaid delivery until the order is paid", async () => {
    seedStockOrder("postpaid");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );

    signIn("accountant");
    expect(
      await answered(await confirmDelivery(env, req(), created.id)),
    ).toEqual({
      status: 400,
      error: "delivery_unpaid",
    });
  });

  it("blocks a silk line while a print job line is unreturned", async () => {
    seedProduct(SILK_PRODUCT, "SP-00003", "single_film_pouch", "silk_screen");
    seedOrder({
      id: SILK_ORDER,
      code: "DH-2611-003",
      lineId: SILK_LINE,
      productId: SILK_PRODUCT,
      productGroup: "single_film_pouch",
      printType: "silk_screen",
      quantityMicros: 500 * PIECE,
      unitPrice: 10000,
      paymentMode: "credit",
    });
    seedSilkJobs();
    seedPhoto(PHOTO_A);
    signIn("accountant");
    const created = deliveryOf(
      await draft(SILK_ORDER, SILK_LINE, 500, PHOTO_A),
    );

    signIn("accountant");
    expect(
      await answered(await confirmDelivery(env, req(), created.id)),
    ).toEqual({
      status: 400,
      error: "silk_job_pending",
    });
  });

  it("waits for a required accessory step on a paid order", async () => {
    const product = "product-accessory";
    const order = "order-accessory";
    const line = "sol-accessory";
    seedProduct(product, "SP-00004", "laminated_pouch", "rotogravure", {
      closure: "spout",
    });
    seedOrder({
      id: order,
      code: "DH-2611-004",
      lineId: line,
      productId: product,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      quantityMicros: 600 * PIECE,
      unitPrice: 10000,
      paymentMode: "postpaid",
      route: "in_house",
    });
    seedProduction(line, 600 * PIECE);
    seedStock(product, "piece", 1000 * PIECE);
    seedPayment(order, 6_480_000);
    seedAccessoryStage(order, line, product);
    seedPhoto(PHOTO_A);
    signIn("accountant");
    expect(await draft(order, line, 600, PHOTO_A)).toMatchObject({
      status: 400,
      error: "invalid_voucher_state",
    });

    db.exec(
      "update work_order_stage set done_at = 2, scrap_micros = 0 where id = 'wos-1'",
    );
    const created = deliveryOf(await draft(order, line, 600, PHOTO_A));
    signIn("accountant");
    const answer = await answered(
      await confirmDelivery(env, req(), created.id),
    );
    expect(answer.status).toBe(200);
    expect(deliveryOf(answer).state).toBe("delivery_done");
    expect(balance(product)).toBe(400 * PIECE);
  });
});

describe("delivery cancellation", () => {
  it("cancels only a draft, and only for the accountant or the director", async () => {
    seedStockOrder("credit");
    seedPhoto(PHOTO_A);
    seedPhoto(PHOTO_B);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );

    signIn("sales");
    expect(
      await answered(await cancelDelivery(env, req(), created.id)),
    ).toEqual({
      status: 403,
      error: "no_permission",
    });

    signIn("accountant");
    const cancelled = await answered(
      await cancelDelivery(env, req(), created.id),
    );
    expect(cancelled.status).toBe(200);
    expect(deliveryOf(cancelled).state).toBe("cancel");
    expect(
      await answered(await cancelDelivery(env, req(), created.id)),
    ).toEqual({
      status: 400,
      error: "invalid_voucher_state",
    });
    expect(
      await answered(
        await replaceDeliveryPhoto(env, req({ photoKey: PHOTO_B }), created.id),
      ),
    ).toEqual({
      status: 400,
      error: "invalid_voucher_state",
    });
  });
});

describe("delivery photo upload", () => {
  it("stores a signed slip for the draft role and binds its key to a draft", async () => {
    seedStockOrder("credit");
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    signIn("accountant");
    const uploaded = await answered(
      await uploadDeliveryPhoto(env, rawReq(png, "image/png")),
    );
    expect(uploaded.status).toBe(201);
    const key = String(uploaded.key);
    expect(key).toMatch(/^delivery-photo-[0-9a-f-]{36}\.png$/);
    const photo = await readDeliveryPhoto(env, req(), key);
    expect(photo.status).toBe(200);
    expect(photo.headers.get("content-type")).toBe("image/png");

    signIn("sales");
    expect(
      await answered(await uploadDeliveryPhoto(env, rawReq(png, "image/png"))),
    ).toEqual({
      status: 403,
      error: "no_permission",
    });

    signIn("accountant");
    expect(
      await answered(
        await uploadDeliveryPhoto(
          env,
          rawReq(new Uint8Array([1, 2, 3]), "image/png"),
        ),
      ),
    ).toEqual({ status: 400, error: "invalid_photo" });

    const created = deliveryOf(await draft(STOCK_ORDER, STOCK_LINE, 600, key));
    expect(created.photoKey).toBe(key);
  });

  it("serves hardening headers and restricts orphan delivery photos to the uploader", async () => {
    seedStockOrder("credit");
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    signIn("accountant");
    const uploaded = await answered(
      await uploadDeliveryPhoto(env, rawReq(png, "image/png")),
    );
    const key = String(uploaded.key);
    const own = await readDeliveryPhoto(env, req(), key);
    expect(own.status).toBe(200);
    expect(own.headers.get("x-content-type-options")).toBe("nosniff");
    expect(own.headers.get("content-disposition")).toBe(
      `inline; filename="${key}"`,
    );
    expect(own.headers.get("cache-control")).toBe(
      "private, max-age=31536000, immutable",
    );
    signIn("director");
    expect((await readDeliveryPhoto(env, req(), key)).status).toBe(404);
    signIn("sales");
    expect((await readDeliveryPhoto(env, req(), key)).status).toBe(403);
  });

  it("lets a permitted non-uploader read a delivery photo linked to a draft", async () => {
    seedStockOrder("credit");
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    signIn("accountant");
    const uploaded = await answered(
      await uploadDeliveryPhoto(env, rawReq(png, "image/png")),
    );
    const key = String(uploaded.key);
    const created = deliveryOf(await draft(STOCK_ORDER, STOCK_LINE, 600, key));
    expect(created.photoKey).toBe(key);
    signIn("director");
    expect((await readDeliveryPhoto(env, req(), key)).status).toBe(200);
  });

  it("rejects oversize delivery photos when content-length is spoofed or missing", async () => {
    signIn("accountant");
    const big = new Uint8Array(6 * 1024 * 1024).fill(3);
    expect(
      await answered(
        await uploadDeliveryPhoto(env, rawReq(big, "image/png", 12)),
      ),
    ).toMatchObject({ status: 413, error: "photo_too_large" });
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
    const streamed = new Request("http://local/api/inventory", init);
    expect(
      await answered(await uploadDeliveryPhoto(env, streamed)),
    ).toMatchObject({
      status: 413,
      error: "photo_too_large",
    });
  });

  it("rejects truncated delivery photo bytes without indexing out of bounds", async () => {
    signIn("accountant");
    expect(
      await answered(
        await uploadDeliveryPhoto(
          env,
          rawReq(new Uint8Array([0xff, 0xd8]), "image/jpeg"),
        ),
      ),
    ).toMatchObject({ status: 400, error: "invalid_photo" });
  });
});

describe("delivery photo ownership", () => {
  it("lets only the uploader replace a draft photo", async () => {
    seedStockOrder("credit");
    seedPhoto(PHOTO_A);
    seedPhoto(PHOTO_B);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );

    signIn("director");
    expect(
      await answered(
        await replaceDeliveryPhoto(env, req({ photoKey: PHOTO_B }), created.id),
      ),
    ).toEqual({
      status: 403,
      error: "no_permission",
    });

    signIn("accountant");
    const replaced = await answered(
      await replaceDeliveryPhoto(env, req({ photoKey: PHOTO_B }), created.id),
    );
    expect(replaced.status).toBe(200);
    expect(deliveryOf(replaced).photoKey).toBe(PHOTO_B);
  });
});

describe("posted delivery immutability", () => {
  it("refuses service edits and direct writes once the note is done", async () => {
    seedStockOrder("credit");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    seedPhoto(PHOTO_B);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );
    signIn("accountant");
    deliveryOf(await answered(await confirmDelivery(env, req(), created.id)));

    await expect(
      replaceDeliveryPhotoRecord(
        env,
        "employee-accountant",
        created.id,
        PHOTO_B,
      ),
    ).rejects.toMatchObject({ code: "invalid_voucher_state" });
    await expect(cancelDeliveryDraft(env, created.id)).rejects.toMatchObject({
      code: "invalid_voucher_state",
    });

    expect(() =>
      db
        .prepare("update delivery set photo_key = ? where id = ?")
        .run(PHOTO_B, created.id),
    ).toThrow(/a posted delivery is immutable/);
    expect(() =>
      db
        .prepare(
          "update delivery_line set quantity_micros = ? where delivery_id = ?",
        )
        .run(500 * PIECE, created.id),
    ).toThrow(/a posted delivery line is immutable/);
    expect(() =>
      db
        .prepare("delete from delivery_line where delivery_id = ?")
        .run(created.id),
    ).toThrow(/a posted delivery line is immutable/);
    expect(() =>
      db.prepare("delete from delivery where id = ?").run(created.id),
    ).toThrow(/a posted delivery is immutable/);
  });
});

describe("delivery stock guard", () => {
  it("deducts the first note and refuses a second that would drive stock below zero", async () => {
    seedProduct(
      PRODUCTION_PRODUCT,
      "SP-00002",
      "laminated_roll",
      "rotogravure",
    );
    seedOrder({
      id: PRODUCTION_ORDER,
      code: "DH-2611-002",
      lineId: PRODUCTION_LINE,
      productId: PRODUCTION_PRODUCT,
      productGroup: "laminated_roll",
      printType: "rotogravure",
      quantityMicros: 600 * PIECE,
      unitPrice: 40000,
      paymentMode: "credit",
    });
    seedProduction(PRODUCTION_LINE, 1100 * PIECE);
    seedStock(PRODUCTION_PRODUCT, "meter", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");

    const first = deliveryOf(
      await draft(PRODUCTION_ORDER, PRODUCTION_LINE, 600, PHOTO_A),
    );
    const firstConfirm = await answered(
      await confirmDelivery(env, req(), first.id),
    );
    expect(firstConfirm.status).toBe(200);
    expect(deliveryRows()).toEqual([
      {
        move: "delivery",
        quantity_micros: -600 * PIECE,
        reference_type: "delivery",
      },
    ]);
    expect(balance(PRODUCTION_PRODUCT)).toBe(400 * PIECE);

    const second = deliveryOf(
      await draft(PRODUCTION_ORDER, PRODUCTION_LINE, 500, PHOTO_A),
    );
    expect(
      await answered(await confirmDelivery(env, req(), second.id)),
    ).toEqual({
      status: 400,
      error: "negative_stock",
    });
    expect(deliveryRows()).toHaveLength(1);
    expect(balance(PRODUCTION_PRODUCT)).toBe(400 * PIECE);
    const states = db.prepare("select state from delivery").all() as {
      state: string;
    }[];
    expect(states.map((row) => row.state).sort()).toEqual([
      "delivery_done",
      "delivery_draft",
    ]);
  });
});

describe("delivery board", () => {
  it("lists a stock credit order once with its deliverable quantity and no blocker", async () => {
    seedStockOrder("credit");
    const board = await readDeliveryBoard(env);
    const candidate = board.candidates.find(
      (entry) => entry.orderId === STOCK_ORDER,
    );
    expect(candidate).toBeDefined();
    expect(candidate?.paymentMode).toBe("credit");
    expect(candidate?.blocked).toBeNull();
    expect(candidate?.lines).toHaveLength(1);
    expect(candidate?.lines[0]).toMatchObject({
      lineId: STOCK_LINE,
      source: "stock",
      unit: "kg",
      ordered: "600",
      produced: "0",
      delivered: "0",
      deliverable: "600",
    });
  });

  it("blocks an unpaid postpaid order with delivery_unpaid", async () => {
    seedStockOrder("postpaid");
    const board = await readDeliveryBoard(env);
    const candidate = board.candidates.find(
      (entry) => entry.orderId === STOCK_ORDER,
    );
    expect(candidate?.paymentMode).toBe("postpaid");
    expect(candidate?.blocked).toBe("delivery_unpaid");
  });

  it("blocks a silk order whose print job line is still open", async () => {
    seedProduct(SILK_PRODUCT, "SP-00003", "single_film_pouch", "silk_screen");
    seedOrder({
      id: SILK_ORDER,
      code: "DH-2611-003",
      lineId: SILK_LINE,
      productId: SILK_PRODUCT,
      productGroup: "single_film_pouch",
      printType: "silk_screen",
      quantityMicros: 500 * PIECE,
      unitPrice: 10000,
      paymentMode: "credit",
    });
    seedSilkJobs();
    const board = await readDeliveryBoard(env);
    const candidate = board.candidates.find(
      (entry) => entry.orderId === SILK_ORDER,
    );
    expect(candidate?.blocked).toBe("silk_job_pending");
    expect(candidate?.lines[0]).toMatchObject({
      source: "production",
      ordered: "500",
      produced: "500",
      delivered: "0",
      deliverable: "500",
    });
  });

  it("blocks a paid order whose accessory step is not done", async () => {
    const product = "product-accessory";
    const order = "order-accessory";
    const line = "sol-accessory";
    seedProduct(product, "SP-00004", "laminated_pouch", "rotogravure", {
      closure: "spout",
    });
    seedOrder({
      id: order,
      code: "DH-2611-004",
      lineId: line,
      productId: product,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      quantityMicros: 600 * PIECE,
      unitPrice: 10000,
      paymentMode: "postpaid",
      route: "in_house",
    });
    seedProduction(line, 600 * PIECE);
    seedStock(product, "piece", 1000 * PIECE);
    seedPayment(order, 6_480_000);
    seedAccessoryStage(order, line, product);
    const board = await readDeliveryBoard(env);
    const candidate = board.candidates.find((entry) => entry.orderId === order);
    expect(candidate?.blocked).toBe("accessories_pending");
    expect(candidate?.lines[0]?.deliverable).toBe("600");
  });

  it("keeps a production order on the board until its notes sum to produced output", async () => {
    seedProduct(
      PRODUCTION_PRODUCT,
      "SP-00002",
      "laminated_roll",
      "rotogravure",
    );
    seedOrder({
      id: PRODUCTION_ORDER,
      code: "DH-2611-002",
      lineId: PRODUCTION_LINE,
      productId: PRODUCTION_PRODUCT,
      productGroup: "laminated_roll",
      printType: "rotogravure",
      quantityMicros: 600 * PIECE,
      unitPrice: 40000,
      paymentMode: "credit",
    });
    seedProduction(PRODUCTION_LINE, 1100 * PIECE);
    seedStock(PRODUCTION_PRODUCT, "meter", 1200 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");

    const initial = await readDeliveryBoard(env);
    const candidate = initial.candidates.find(
      (entry) => entry.orderId === PRODUCTION_ORDER,
    );
    expect(candidate?.lines[0]).toMatchObject({
      source: "production",
      unit: "meter",
      ordered: "600",
      produced: "1100",
      delivered: "0",
      deliverable: "1100",
    });

    const first = deliveryOf(
      await draft(PRODUCTION_ORDER, PRODUCTION_LINE, 600, PHOTO_A),
    );
    expect(
      (await answered(await confirmDelivery(env, req(), first.id))).status,
    ).toBe(200);
    const second = deliveryOf(
      await draft(PRODUCTION_ORDER, PRODUCTION_LINE, 500, PHOTO_A),
    );
    expect(
      (await answered(await confirmDelivery(env, req(), second.id))).status,
    ).toBe(200);

    const order = await loadOrderView(env, PRODUCTION_ORDER);
    expect(order?.full).toBe(true);
    expect(order?.lines[0]?.ledger.delivered).toBe(1100);
    expect(balance(PRODUCTION_PRODUCT)).toBe(100 * PIECE);

    const after = await readDeliveryBoard(env);
    expect(
      after.candidates.find((entry) => entry.orderId === PRODUCTION_ORDER),
    ).toBeUndefined();
    const notes = after.notes.filter(
      (note) => note.orderCode === "DH-2611-002",
    );
    expect(notes).toHaveLength(2);
    expect(notes.every((note) => note.state === "delivery_done")).toBe(true);
    expect(
      notes.flatMap((note) => note.lines.map((line) => line.quantity)).sort(),
    ).toEqual(["500", "600"]);
  });
});

describe("delivery double-confirm guard", () => {
  function keyedRequest(key: string): Request {
    return new Request("http://local/api/inventory", {
      method: "POST",
      headers: { "idempotency-key": key },
    });
  }

  it("writes a single ledger entry when two confirms race", async () => {
    seedStockOrder("credit");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );

    signIn("accountant");
    const [first, second] = await Promise.all([
      answered(await confirmDelivery(env, req(), created.id)),
      answered(await confirmDelivery(env, req(), created.id)),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    const refused = first.status === 200 ? second : first;
    expect(refused.error).toBe("invalid_voucher_state");
    expect(deliveryRows()).toEqual([
      {
        move: "delivery",
        quantity_micros: -600 * PIECE,
        reference_type: "delivery",
      },
    ]);
    expect(balance(STOCK_PRODUCT)).toBe(400 * PIECE);
  });

  it("replays the same idempotency key without a second ledger entry", async () => {
    seedStockOrder("credit");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");
    const created = deliveryOf(
      await draft(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A),
    );

    signIn("accountant");
    const first = await answered(
      await confirmDelivery(env, keyedRequest("delivery-once"), created.id),
    );
    expect(first.status).toBe(200);
    const second = await answered(
      await confirmDelivery(env, keyedRequest("delivery-once"), created.id),
    );
    expect(second.status).toBe(200);
    expect(deliveryOf(second).id).toBe(created.id);
    expect(deliveryRows()).toHaveLength(1);
    expect(balance(STOCK_PRODUCT)).toBe(400 * PIECE);
  });
});

describe("atomic create-and-confirm delivery", () => {
  async function dispatch(
    salesOrderId: string,
    lineId: string,
    quantity: number,
    photoKey: string | null,
  ) {
    return answered(
      await createDelivery(
        env,
        req({
          salesOrderId,
          lines: [{ lineId, quantity }],
          photoKey,
          confirm: true,
        }),
      ),
    );
  }

  it("dispatches a retry key only once while produced quantity and stock still cover a retry", async () => {
    seedProduct(
      PRODUCTION_PRODUCT,
      "SP-00002",
      "laminated_roll",
      "rotogravure",
    );
    seedOrder({
      id: PRODUCTION_ORDER,
      code: "DH-2611-002",
      lineId: PRODUCTION_LINE,
      productId: PRODUCTION_PRODUCT,
      productGroup: "laminated_roll",
      printType: "rotogravure",
      quantityMicros: 600 * PIECE,
      unitPrice: 40000,
      paymentMode: "credit",
    });
    seedProduction(PRODUCTION_LINE, 600 * PIECE);
    seedStock(PRODUCTION_PRODUCT, "meter", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");

    const request = () => {
      const input = req({
        salesOrderId: PRODUCTION_ORDER,
        lines: [{ lineId: PRODUCTION_LINE, quantity: 200 }],
        photoKey: PHOTO_A,
        confirm: true,
      });
      input.headers.set("idempotency-key", "dispatch-once");
      return input;
    };
    const first = await answered(await createDelivery(env, request()));
    expect(first).toMatchObject({ status: 201 });
    const retry = await answered(await createDelivery(env, request()));
    expect(retry).toEqual({ status: 400, error: "invalid_voucher_state" });
    expect((await readDeliveryBoard(env)).notes.map((note) => note.id)).toEqual(
      [deliveryOf(first).id],
    );
    expect(deliveryRows()).toEqual([
      {
        move: "delivery",
        quantity_micros: -200 * PIECE,
        reference_type: "delivery",
      },
    ]);
    expect(balance(PRODUCTION_PRODUCT)).toBe(800 * PIECE);
  });

  it("posts delivery_done and exposes salesOrderId on the board without leaving a draft", async () => {
    seedStockOrder("credit");
    seedStock(STOCK_PRODUCT, "kg", 1000 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("accountant");

    const res = await dispatch(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A);
    expect(res.status).toBe(201);
    const created = deliveryOf(res);
    expect(created.state).toBe("delivery_done");
    expect(created.photoKey).toBe(PHOTO_A);
    expect(balance(STOCK_PRODUCT)).toBe(400 * PIECE);
    expect(deliveryRows()).toHaveLength(1);

    const board = await readDeliveryBoard(env);
    expect(
      board.candidates.find((entry) => entry.orderId === STOCK_ORDER),
    ).toBeUndefined();
    const note = board.notes.find((entry) => entry.id === created.id);
    expect(note).toMatchObject({
      id: created.id,
      salesOrderId: STOCK_ORDER,
      state: "delivery_done",
      photoKey: PHOTO_A,
    });
  });

  it("refuses missing photo, unpaid order, low stock, or sales role without creating any draft row", async () => {
    seedStockOrder("postpaid");
    seedStock(STOCK_PRODUCT, "kg", 100 * PIECE);
    seedPhoto(PHOTO_A);
    signIn("sales");

    expect(await dispatch(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A)).toEqual({
      status: 403,
      error: "no_permission",
    });

    signIn("accountant");
    expect(await dispatch(STOCK_ORDER, STOCK_LINE, 600, null)).toEqual({
      status: 400,
      error: "photo_required",
    });
    expect(await dispatch(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A)).toEqual({
      status: 400,
      error: "delivery_unpaid",
    });

    seedPayment(STOCK_ORDER, 6_480_000);
    expect(await dispatch(STOCK_ORDER, STOCK_LINE, 600, PHOTO_A)).toEqual({
      status: 400,
      error: "negative_stock",
    });

    const rows = db.prepare("select id from delivery").all();
    expect(rows).toHaveLength(0);
    expect(balance(STOCK_PRODUCT)).toBe(100 * PIECE);
  });
});
