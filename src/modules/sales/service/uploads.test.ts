import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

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

import { createQuotation } from "./quotations.ts";
import { attachDesignFile } from "./extras.ts";
import { createOrder } from "./orders.ts";
import {
  designFileKeyPattern,
  readDesignFile,
  resolveDesignFileKey,
  uploadDesignFile,
} from "./uploads.ts";

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 9,
]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 1]);
const FOGED_PNG = new TextEncoder().encode("hello not a png");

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

function signOut(): void {
  holders.session = null;
}

function uploadRequest(
  bytes: Uint8Array,
  type: string,
  contentLength?: number,
): Request {
  return new Request("http://local/api/sales/uploads/design-file", {
    method: "POST",
    headers: {
      "content-type": type,
      ...(contentLength === undefined
        ? {}
        : { "content-length": String(contentLength) }),
    },
    body: new Blob([bytes as unknown as ArrayBuffer]),
  });
}

function jsonRequest(body: unknown): Request {
  return new Request("http://local/api/sales", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function answered(
  response: Response,
): Promise<Record<string, unknown> & { status: number; error?: string }> {
  return {
    status: response.status,
    ...((await response.json().catch(() => ({}))) as Record<string, unknown>),
  };
}

describe("design file R2 upload and read", () => {
  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-design-file-"));
    db.exec("pragma foreign_keys = on");
    media.clear();
    env = {
      ...env,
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
              stored.uploadedBy === null
                ? {}
                : { uploadedBy: stored.uploadedBy },
          };
        },
      },
    } as unknown as Env;
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
        `('customer-1', 'DT-00001', 'Khach A', 'khach a', 1, 'postpaid', 'employee-sales', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, status, created_at, updated_at) values ` +
        `('product-1', 'SP-00001', 'Tui NGCS do', 'tui ngcs do', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, 'large', 'red', 9400, 'active', 1, 1)`,
    );
    db.exec(
      `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ('bom-1', 'product-1', 'material-1', 1000000, 1)`,
    );
    db.exec(
      "update partner set full_name = name where full_name is null or trim(full_name) = ''; " +
        "update product set full_name = name where full_name is null or trim(full_name) = ''; " +
        "update material set full_name = name where full_name is null or trim(full_name) = '';",
    );
    signIn("accountant");
  });

  it("stores PNG/JPG/WebP/PDF by magic bytes and reads them back with headers", async () => {
    const cases = [
      { bytes: PNG, type: "image/png", ext: "png" },
      { bytes: JPG, type: "image/jpeg", ext: "jpg" },
      { bytes: WEBP, type: "image/webp", ext: "webp" },
      { bytes: PDF, type: "application/pdf", ext: "pdf" },
    ] as const;
    for (const file of cases) {
      const uploaded = await answered(
        await uploadDesignFile(env, uploadRequest(file.bytes, file.type)),
      );
      expect(uploaded.status).toBe(201);
      const key = uploaded.key as string;
      expect(key).toMatch(designFileKeyPattern());
      expect(key.endsWith(`.${file.ext}`)).toBe(true);
      expect(uploaded.url).toBe(`/api/sales/designs/${key}`);
      const read = await readDesignFile(
        env,
        new Request(`http://local/api/sales/designs/${key}`),
        key,
      );
      expect(read.status).toBe(200);
      expect(read.headers.get("content-type")).toBe(file.type);
      expect(read.headers.get("cache-control")).toBe(
        "private, max-age=31536000, immutable",
      );
      expect(read.headers.get("cache-control")).not.toContain("public");
      expect(read.headers.get("content-disposition")).toBe(
        `inline; filename="${key}"`,
      );
      expect(read.headers.get("x-content-type-options")).toBe("nosniff");
      expect(new Uint8Array(await read.arrayBuffer())).toEqual(file.bytes);
    }
  });

  it("refuses forged, empty, and oversize uploads", async () => {
    const forged = await answered(
      await uploadDesignFile(env, uploadRequest(FOGED_PNG, "image/png")),
    );
    expect(forged).toMatchObject({ status: 400, error: "invalid_design_file" });
    const mismatch = await answered(
      await uploadDesignFile(env, uploadRequest(PNG, "image/jpeg")),
    );
    expect(mismatch).toMatchObject({
      status: 400,
      error: "invalid_design_file",
    });
    const empty = await answered(
      await uploadDesignFile(
        env,
        uploadRequest(new Uint8Array([]), "image/png"),
      ),
    );
    expect(empty).toMatchObject({ status: 400, error: "invalid_design_file" });
    const tooBig = await answered(
      await uploadDesignFile(
        env,
        uploadRequest(PNG, "image/png", 10 * 1024 * 1024 + 1),
      ),
    );
    expect(tooBig).toMatchObject({
      status: 413,
      error: "design_file_too_large",
    });
  });

  it("refuses upload for the workshop manager and anonymous callers", async () => {
    signIn("workshop_manager");
    expect(
      (
        await answered(
          await uploadDesignFile(env, uploadRequest(PNG, "image/png")),
        )
      ).status,
    ).toBe(403);
    signOut();
    expect(
      (
        await answered(
          await uploadDesignFile(env, uploadRequest(PNG, "image/png")),
        )
      ).status,
    ).toBe(401);
    signIn("accountant");
  });

  it("lets the uploader read an unlinked draft but refuses strangers", async () => {
    signIn("sales");
    const uploaded = await answered(
      await uploadDesignFile(env, uploadRequest(PNG, "image/png")),
    );
    expect(uploaded.status).toBe(201);
    const key = uploaded.key as string;
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(200);
    signIn("workshop_manager");
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(404);
    signIn("accountant");
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(404);
    signOut();
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(401);
    signIn("accountant");
    expect(
      (await readDesignFile(env, new Request("http://local/x"), "nope.png"))
        .status,
    ).toBe(404);
    expect(
      (
        await readDesignFile(
          env,
          new Request("http://local/x"),
          "design-file-nope.png",
        )
      ).status,
    ).toBe(404);
  });

  it("rejects oversize streams when content-length is spoofed low or missing", async () => {
    const big = new Uint8Array(11 * 1024 * 1024).fill(3);
    const spoofed = await answered(
      await uploadDesignFile(env, uploadRequest(big, "image/png", 12)),
    );
    expect(spoofed).toMatchObject({
      status: 413,
      error: "design_file_too_large",
    });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < 22; at += 1)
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
    const streamed = new Request(
      "http://local/api/sales/uploads/design-file",
      init,
    );
    const missing = await answered(await uploadDesignFile(env, streamed));
    expect(missing).toMatchObject({
      status: 413,
      error: "design_file_too_large",
    });
  });

  it("rejects truncated magic bytes without indexing out of bounds", async () => {
    const short = await answered(
      await uploadDesignFile(
        env,
        uploadRequest(new Uint8Array([0xff, 0xd8]), "image/jpeg"),
      ),
    );
    expect(short).toMatchObject({ status: 400, error: "invalid_design_file" });
    const empty = await answered(
      await uploadDesignFile(
        env,
        uploadRequest(new Uint8Array([]), "image/png"),
      ),
    );
    expect(empty).toMatchObject({ status: 400, error: "invalid_design_file" });
  });

  it("binds linked design reads to the owning order", async () => {
    signIn("sales");
    const uploaded = await answered(
      await uploadDesignFile(env, uploadRequest(PNG, "image/png")),
    );
    const key = uploaded.key as string;
    const order = await answered(
      await createOrder(
        env,
        jsonRequest({
          customerId: "customer-1",
          brand: "Acme",
          orderType: "new_print",
          designFileKey: key,
          lines: [
            {
              productId: "product-1",
              productName: "Túi NGCS đỏ",
              quantity: 100,
              unitPrice: 9400,
            },
          ],
        }),
      ),
    );
    expect(order.status).toBe(201);
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(200);
    holders.session = {
      actor: { userId: "user-other", phone: null, name: "other" },
      role: "sales",
      employeeId: "employee-other",
    };
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(403);
    signIn("accountant");
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(200);
  });

  it("binds line-level design reads to the parent order", async () => {
    signIn("sales");
    const uploaded = await answered(
      await uploadDesignFile(env, uploadRequest(PNG, "image/png")),
    );
    const key = uploaded.key as string;
    const order = await answered(
      await createOrder(
        env,
        jsonRequest({
          customerId: "customer-1",
          brand: "Acme",
          orderType: "new_print",
          lines: [
            {
              productId: "product-1",
              productName: "Túi NGCS đỏ",
              quantity: 100,
              unitPrice: 9400,
            },
          ],
        }),
      ),
    );
    const orderId = (order.order as { id: string }).id;
    db.exec(
      `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, design_file_key, spec_json, created_at, updated_at) values ` +
        `('line-seeded', '${orderId}', 'product-1', 'Túi NGCS đỏ', 'tui_ngcs', 'rotogravure', 100000000, '${key}', '{}', 1, 1)`,
    );
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(200);
    holders.session = {
      actor: { userId: "user-other", phone: null, name: "other" },
      role: "sales",
      employeeId: "employee-other",
    };
    expect(
      (await readDesignFile(env, new Request("http://local/x"), key)).status,
    ).toBe(403);
  });

  it("keeps legacy text keys and refuses forged design-file keys on quotation create", async () => {
    const base = {
      customerId: "customer-1",
      brand: "Acme",
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      hasCylinder: false,
      colorCount: 5,
      lines: [
        {
          productName: "Tui quote Acme",
          quantity: 5000,
          materialSpec: "PET / MPET / PE Sữa",
          pouchStyle: "three_side_seal",
          sealType: "none",
          closure: "zipper",
          features: ["tear_notch"],
          handleType: "none",
          lengthMm: 240,
          widthMm: 160,
          thicknessMic: 80,
        },
      ],
    };
    const legacy = await answered(
      await createQuotation(
        env,
        jsonRequest({ ...base, designFileKey: "design/tui-ngcs-a.png" }),
      ),
    );
    expect(legacy.status).toBe(201);

    const forged = await answered(
      await createQuotation(
        env,
        jsonRequest({
          ...base,
          designFileKey: "design-file-00000000-0000-0000-0000-000000000000.png",
        }),
      ),
    );
    expect(forged).toMatchObject({ status: 400, error: "invalid_design_file" });

    const uploaded = await answered(
      await uploadDesignFile(env, uploadRequest(PDF, "application/pdf")),
    );
    const stored = await answered(
      await createQuotation(
        env,
        jsonRequest({ ...base, designFileKey: uploaded.key }),
      ),
    );
    expect(stored.status).toBe(201);
  });

  it("validates forged design-file keys on order create and attach", async () => {
    const forged = await answered(
      await createOrder(
        env,
        jsonRequest({
          customerId: "customer-1",
          brand: "Acme",
          orderType: "new_print",
          designFileKey: "design-file-00000000-0000-0000-0000-000000000000.png",
          lines: [
            {
              productId: "product-1",
              productName: "Tui NGCS do",
              quantity: 100,
              unitPrice: 9400,
            },
          ],
        }),
      ),
    );
    expect(forged).toMatchObject({ status: 400, error: "invalid_design_file" });

    const legacy = await answered(
      await createOrder(
        env,
        jsonRequest({
          customerId: "customer-1",
          brand: "Acme",
          orderType: "new_print",
          designFileKey: "design/tui-ngcs-a.png",
          lines: [
            {
              productId: "product-1",
              productName: "Tui NGCS do",
              quantity: 100,
              unitPrice: 9400,
            },
          ],
        }),
      ),
    );
    expect(legacy.status).toBe(201);
    const orderId = (legacy.order as { id: string }).id;

    const forgedAttach = await answered(
      await attachDesignFile(
        env,
        jsonRequest({
          key: "design-file-ffffffff-ffff-ffff-ffff-ffffffffffff.webp",
        }),
        orderId,
      ),
    );
    expect(forgedAttach).toMatchObject({
      status: 400,
      error: "invalid_design_file",
    });

    const uploaded = await answered(
      await uploadDesignFile(env, uploadRequest(PNG, "image/png")),
    );
    const attached = await answered(
      await attachDesignFile(env, jsonRequest({ key: uploaded.key }), orderId),
    );
    expect(attached.status).toBe(200);
  });

  it("resolves stored keys back and passes legacy text through", async () => {
    expect(await resolveDesignFileKey(env, "design/tui-ngcs-a.png")).toBe(
      "design/tui-ngcs-a.png",
    );
    expect(await resolveDesignFileKey(env, "")).toBe(null);
    await expect(
      resolveDesignFileKey(env, "design-file-nope.png"),
    ).rejects.toMatchObject({ code: "invalid_design_file" });
  });
});
