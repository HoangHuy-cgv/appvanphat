import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as {
    actor: { userId: string; phone: null; name: string };
    role: Role;
    employeeId: string;
  } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return { ...actual, sessionFor: async () => holders.session };
});

import { updateProductMaster } from "./products.ts";

const PRODUCT = "product-1";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function patch(body: unknown): Request {
  return new Request(`http://local/api/catalog/products/${PRODUCT}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

let db: DatabaseSync;
let env: Env;

function stored(): { name: string; selling_price: number | null } {
  return db
    .prepare("select name, selling_price from product where id = ?")
    .get(PRODUCT) as {
    name: string;
    selling_price: number | null;
  };
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-product-price-"));
  db.exec("pragma foreign_keys = on");
  db.prepare(
    "insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, " +
      "seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, " +
      "length_mm, width_mm, thickness_mic, bottom_gusset_mm, size_class, colour, selling_price, " +
      "pending_plate_fee, status, created_at, updated_at) values (?, 'SP-00001', 'Tui mot lop', " +
      "'tui mot lop', 'Tui mot lop', 'single_film_pouch', 'silk_screen', 'flat_open_bag', 'none', 'open', " +
      "'[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, null, 9500, 0, 'active', 1, 1)",
  ).run(PRODUCT);
});

describe("product price guard on save", () => {
  it("refuses the whole save when a role without price rights changes the price", async () => {
    signIn("workshop_manager");
    const response = await updateProductMaster(
      env,
      patch({ name: "Tên mới", sellingPrice: "12000" }),
      PRODUCT,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "price_refused" });
    expect(stored()).toEqual({ name: "Tui mot lop", selling_price: 9500 });
  });

  it("saves a price change for a role that holds the price action", async () => {
    signIn("director");
    const response = await updateProductMaster(
      env,
      patch({ sellingPrice: "12000" }),
      PRODUCT,
    );
    expect(response.status).toBe(200);
    expect(stored()).toEqual({ name: "Tui mot lop", selling_price: 12000 });
  });

  it("lets a role without price rights save other fields while the price is untouched", async () => {
    signIn("workshop_manager");
    const response = await updateProductMaster(
      env,
      patch({ name: "Tên mới" }),
      PRODUCT,
    );
    expect(response.status).toBe(200);
    expect(stored()).toEqual({ name: "Tên mới", selling_price: 9500 });
  });
});

describe("optimistic locking on product edits", () => {
  function storedUpdatedAt(): string {
    const row = db
      .prepare("select updated_at as updatedAt from product where id = ?")
      .get(PRODUCT) as {
      updatedAt: number;
    };
    return new Date(row.updatedAt * 1000).toISOString();
  }

  it("accepts a fresh token, rejects a stale token with 409, and lets an omitted token through", async () => {
    const fresh = storedUpdatedAt();

    signIn("workshop_manager");
    const saved = await updateProductMaster(
      env,
      patch({ name: "Tên mới", updatedAt: fresh }),
      PRODUCT,
    );
    expect(saved.status).toBe(200);

    db.prepare("update product set updated_at = ? where id = ?").run(
      Date.parse(fresh) / 1000 + 60,
      PRODUCT,
    );
    const stale = await updateProductMaster(
      env,
      patch({ name: "Tên cũ", updatedAt: fresh }),
      PRODUCT,
    );
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { error?: string }).error).toBe(
      "concurrent_edit",
    );

    const legacy = await updateProductMaster(
      env,
      patch({ name: "Tên không token" }),
      PRODUCT,
    );
    expect(legacy.status).toBe(200);
  });
});
