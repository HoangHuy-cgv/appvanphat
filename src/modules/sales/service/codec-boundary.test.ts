import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DatabaseSync } from "node:sqlite";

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

import { createOrder } from "./orders.ts";
import {
  createQuotation,
  priceQuotation,
  updateQuotation,
} from "./quotations.ts";
import { createToolCharge, updateToolCharge } from "./tool-charges.ts";

const CUSTOMER = "customer-1";
const PRODUCT = "product-priced";
const QUOTATION = "quotation-1";
const ORDER = "order-1";
const LINE = "line-1";
const TOOL = "tool-1";
const CHARGE = "charge-1";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function rawRequest(path: string, body: string | null): Request {
  return new Request(`http://local${path}`, {
    method: "POST",
    headers: body === null ? {} : { "content-type": "application/json" },
    body,
  });
}

function jsonRequest(path: string, body: unknown): Request {
  return rawRequest(path, JSON.stringify(body));
}

type Answer = { status: number; error?: string; [key: string]: unknown };

async function answered(response: Response): Promise<Answer> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

let env: Env;
let db: DatabaseSync;

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-sales-codec-"));
  signIn("director");
});

function seedCustomerAndProduct(): void {
  db.exec(
    `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
      `('${CUSTOMER}', 'DT-00001', 'An Nhien Foods', 'an nhien foods', 1, 'postpaid', 'employee-other', 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('${PRODUCT}', 'SP-00001', 'Tui NGCS do lon', 'tui ngcs do lon', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'red', 9400, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ` +
      `('bom-1', '${PRODUCT}', 'material-1', 1000000, 1)`,
  );
}

function seedQuotation(): void {
  db.exec(
    `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
      `('${CUSTOMER}', 'DT-00001', 'An Nhien Foods', 'an nhien foods', 1, 'postpaid', 'employee-other', 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into quotation (id, code, customer_id, product_group, print_type, state, converted_order_id, created_by, created_at, updated_at) values ` +
      `('${QUOTATION}', 'BG-2611-001', '${CUSTOMER}', 'tui_ngcs', 'silk_screen', 'pending_price', null, 'employee-accountant', 1, 1)`,
  );
}

function seedOrder(): void {
  seedCustomerAndProduct();
  db.exec(
    `insert into print_tool (id, code, partner_id, product, location, created_at, updated_at) values ` +
      `('${TOOL}', 'TR-0001', '${CUSTOMER}', 'Tui An Nhien', 'vanphat', 1, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, invoiced, cylinder_quantity, cylinder_unit_price, plate_fee, created_at, updated_at) values ` +
      `('${ORDER}', 'DH-2611-001', '${CUSTOMER}', 'postpaid', 8, 'sale', 0, 0, 0, 0, 1, 1)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
      `('${LINE}', '${ORDER}', '${PRODUCT}', 'Tui NGCS do lon', 'tui_ngcs', 'silk_screen', 1000000000, 9400, '{}', 1, 1)`,
  );
}

function seedDraftCharge(): void {
  seedOrder();
  db.exec(
    `insert into sales_tool_charge (id, code, sales_order_id, print_tool_id, amount, vat_rate, vat_amount, total, state, charge_month, note, created_by, created_at, updated_at) values ` +
      `('${CHARGE}', 'TC-2611-001', '${ORDER}', '${TOOL}', 100000, 8, 8000, 108000, 'draft', '2026-11', null, 'employee-accountant', 1, 1)`,
  );
}

describe("order creation rejects malformed shapes uniformly", () => {
  it("refuses malformed JSON with invalid_body", async () => {
    const response = await answered(
      await createOrder(env, rawRequest("/api/sales/orders", "{oops")),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it("refuses an array body with invalid_body", async () => {
    const response = await answered(
      await createOrder(env, rawRequest("/api/sales/orders", "[]")),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it("keeps an empty object on the missing-customer refusal", async () => {
    const response = await answered(
      await createOrder(env, jsonRequest("/api/sales/orders", {})),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_customer" });
  });

  it("refuses a mistyped lines list with empty_order", async () => {
    seedCustomerAndProduct();
    const response = await answered(
      await createOrder(
        env,
        jsonRequest("/api/sales/orders", {
          customerId: CUSTOMER,
          lines: "x",
        }),
      ),
    );
    expect(response).toMatchObject({ status: 400, error: "empty_order" });
  });

  it.each([
    ["Infinity string", "Infinity"],
    ["overflow literal", 1e400],
    ["negative", -5],
    ["zero", 0],
  ])(
    "refuses %s quantities with invalid_quantity",
    async (_label, quantity) => {
      seedCustomerAndProduct();
      const response = await answered(
        await createOrder(
          env,
          jsonRequest("/api/sales/orders", {
            customerId: CUSTOMER,
            brand: "An Nhien",
            lines: [{ productId: PRODUCT, quantity }],
          }),
        ),
      );
      expect(response).toMatchObject({
        status: 400,
        error: "invalid_quantity",
      });
    },
  );

  it("refuses a mistyped unit price with invalid_unit_price", async () => {
    seedCustomerAndProduct();
    const response = await answered(
      await createOrder(
        env,
        jsonRequest("/api/sales/orders", {
          customerId: CUSTOMER,
          brand: "An Nhien",
          lines: [{ productId: PRODUCT, quantity: 1000, unitPrice: "abc" }],
        }),
      ),
    );
    expect(response).toMatchObject({
      status: 400,
      error: "invalid_unit_price",
    });
  });

  it("refuses a blank tool amount with invalid_tool_charge", async () => {
    seedCustomerAndProduct();
    const response = await answered(
      await createOrder(
        env,
        jsonRequest("/api/sales/orders", {
          customerId: CUSTOMER,
          brand: "An Nhien",
          lines: [{ productId: PRODUCT, quantity: 1000 }],
          cylinderQuantity: "   ",
        }),
      ),
    );
    expect(response).toMatchObject({
      status: 400,
      error: "invalid_tool_charge",
    });
  });
});

describe("quotation writes reject malformed shapes uniformly", () => {
  it("creation refuses malformed JSON with invalid_body", async () => {
    const response = await answered(
      await createQuotation(env, rawRequest("/api/sales/quotations", "{oops")),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it("update refuses malformed JSON with invalid_body", async () => {
    seedQuotation();
    const response = await answered(
      await updateQuotation(
        env,
        rawRequest(`/api/sales/quotations/${QUOTATION}`, "{oops"),
        QUOTATION,
      ),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it("pricing refuses an array body with invalid_body", async () => {
    seedQuotation();
    const response = await answered(
      await priceQuotation(
        env,
        rawRequest(`/api/sales/quotations/${QUOTATION}/price`, "[]"),
        QUOTATION,
      ),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });
});

describe("tool charge writes reject malformed shapes uniformly", () => {
  it("creation refuses malformed JSON with invalid_body", async () => {
    seedOrder();
    const response = await answered(
      await createToolCharge(
        env,
        rawRequest(`/api/sales/orders/${ORDER}/tool-charges`, "{oops"),
        ORDER,
      ),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it("update refuses an array body with invalid_body", async () => {
    seedDraftCharge();
    const response = await answered(
      await updateToolCharge(
        env,
        rawRequest(`/api/sales/orders/${ORDER}/tool-charges/${CHARGE}`, "[]"),
        ORDER,
        CHARGE,
      ),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });
});
