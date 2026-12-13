import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshRacePair } from "../../../testing/race.ts";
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

import { cancelConfirmed } from "./cancel.ts";
import { createAndConfirmDelivery } from "./deliveries.ts";

const CUSTOMER = "customer-1";
const PRODUCT = "product-film";
const ORDER = "order-stock";
const LINE = "sol-stock";
const PHOTO = "delivery-photo-00000000-0000-0000-0000-00000000000a.png";
const PIECE = 1_000_000;

let db: DatabaseSync;
let env: Env;
let envB: Env;
const media = new Set<string>();

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function request(): Request {
  return new Request("http://local/api/sales/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: null,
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

function seedStockOrder(): void {
  db.exec(
    "insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values " +
      `('${PRODUCT}', 'SP-00001', 'SP-00001', 'sp-00001', 'single_film_pouch', 'no_print', null, null, null, '[]', 'none', null, null, null, null, null, 60, null, null, null, null, 10000, null, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at) values ('${ORDER}', 'DH-2611-001', '${CUSTOMER}', 'credit', 8, 'sale', 1, 1)`,
  );
  db.exec(
    "insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values " +
      `('${LINE}', '${ORDER}', '${PRODUCT}', '${PRODUCT}', 'single_film_pouch', 'no_print', null, ${600 * PIECE}, 10000, '{}', 1, 1)`,
  );
  db.exec(
    "insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values " +
      `('stock-1', 'adjustment', null, '${PRODUCT}', 'van_phat', 'kg', ${1000 * PIECE}, 'adjustment', 'seed', 'director', 1)`,
  );
  media.add(PHOTO);
}

function orderState(): string {
  return (
    db
      .prepare("select state from sales_order where id = 'order-stock'")
      .get() as { state: string }
  ).state;
}

function postedDeliveryQty(): number {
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

beforeEach(() => {
  ({ db, envA: env, envB } = freshRacePair("v3-cancel-race-"));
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
  signIn("director");
});

describe("order cancel versus delivery dispatch", () => {
  it("never leaves a posted delivery on a cancelled order", async () => {
    seedStockOrder();
    const cancel = cancelConfirmed(env, request(), ORDER).then(answered);
    const dispatch = createAndConfirmDelivery(
      envB,
      "employee-director",
      {
        salesOrderId: ORDER,
        lines: [{ lineId: LINE, quantity: 600 }],
        photoKey: PHOTO,
      },
      new Date(),
    ).then(
      () => ({ status: 201, error: undefined as string | undefined }),
      (error: { code?: string }) => ({
        status: 400,
        error: error?.code,
      }),
    );
    const [cancelled, dispatched] = await Promise.all([cancel, dispatch]);
    expect([cancelled.status, dispatched.status].sort()).toEqual([200, 400]);
    expect(orderState() === "cancel" && postedDeliveryQty() > 0).toBe(false);
    if (cancelled.status === 200) {
      expect(orderState()).toBe("cancel");
      expect(postedDeliveryQty()).toBe(0);
    } else {
      expect(orderState()).toBe("sale");
      expect(postedDeliveryQty()).toBe(600 * PIECE);
    }
  });
});
