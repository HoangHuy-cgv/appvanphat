import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshRacePair } from "../../../testing/race.ts";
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

import { createDelivery } from "./deliveries.ts";

const CUSTOMER = "customer-1";
const PRODUCT = "product-roll";
const ORDER = "order-production";
const LINE = "sol-production";
const PHOTO = "delivery-photo-00000000-0000-0000-0000-00000000000a.png";
const PIECE = 1_000_000;

let db: DatabaseSync;
let env: Env;
let envB: Env;
const media = new Map<string, Uint8Array>();

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function req(body: unknown): Request {
  return new Request("http://local/api/inventory", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function answered(response: Response): Promise<{
  status: number;
  error?: string | undefined;
}> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, error: body.error as string | undefined };
}

function seedProductionOrder(): void {
  db.exec(
    "insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values " +
      `('${PRODUCT}', 'SP-00002', 'SP-00002', 'sp-00002', 'laminated_roll', 'rotogravure', null, null, null, '[]', 'none', null, null, null, null, null, 60, null, null, null, null, 40000, null, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ('${ORDER}', 'DH-2611-002', '${CUSTOMER}', 'credit', 8, 'sale', 1, 1)`,
  );
  db.exec(
    "insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values " +
      `('${LINE}', '${ORDER}', '${PRODUCT}', '${PRODUCT}', 'laminated_roll', 'rotogravure', null, ${1100 * PIECE}, 40000, '{}', 1, 1)`,
  );
  db.exec(
    `insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('${LINE}', ${1100 * PIECE}, 0, 1)`,
  );
  db.exec(
    "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values " +
      `('stock-1', 'adjustment', null, '${PRODUCT}', 'van_phat', 'meter', ${1000 * PIECE}, 'adjustment', 'seed', 'director', 1)`,
  );
  media.set(PHOTO, new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
}

function deliveredSum(): number {
  return (
    db
      .prepare(
        "select coalesce(sum(dl.quantity_micros), 0) as total from delivery_line dl " +
          "join delivery d on d.id = dl.delivery_id " +
          "where d.state = 'delivery_done' and d.is_return = 0",
      )
      .get() as { total: number }
  ).total;
}

function stockBalance(): number {
  return (
    db
      .prepare(
        `select coalesce(sum(quantity_micros), 0) as total from stock_ledger_entry where product_id = '${PRODUCT}'`,
      )
      .get() as { total: number }
  ).total;
}

function doneCount(): number {
  return (
    db
      .prepare(
        "select count(*) as total from delivery where state = 'delivery_done'",
      )
      .get() as { total: number }
  ).total;
}

beforeEach(() => {
  ({ db, envA: env, envB } = freshRacePair("v3-delivery-race-"));
  db.exec("pragma foreign_keys = on");
  media.clear();
  const withMedia = (base: Env): Env =>
    ({
      ...base,
      MEDIA: {
        async head(key: string) {
          return media.has(key) ? { key, customMetadata: {} } : null;
        },
      },
    }) as unknown as Env;
  env = withMedia(env);
  envB = withMedia(envB);
});

describe("concurrent delivery posts", () => {
  it("never delivers past produced output when two notes race", async () => {
    seedProductionOrder();
    signIn("accountant");
    const both = (each: Env) =>
      createDelivery(
        each,
        req({
          salesOrderId: ORDER,
          lines: [{ lineId: LINE, quantity: 600 }],
          photoKey: PHOTO,
          confirm: true,
        }),
      ).then(answered);
    const [first, second] = await Promise.all([both(env), both(envB)]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 400]);
    expect(doneCount()).toBe(1);
    expect(deliveredSum()).toBeLessThanOrEqual(1100 * PIECE);
    expect(stockBalance()).toBeGreaterThanOrEqual(0);
  });
});
