import type { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
  sales: null as unknown,
}));

vi.mock("../../access/public.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../access/public.ts")>();
  return { ...actual, resolveEmployeeSession: async () => holders.session };
});

vi.mock("./board.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./board.ts")>();
  return {
    ...actual,
    readSalesIndex: async () => holders.sales,
  };
});

import {
  approveWorkOrder,
  cancelWorkOrder,
  closeWorkOrder,
  createWorkOrder,
  editWorkOrder,
} from "./orders.ts";

let env: Env;
let db: DatabaseSync;

function request(body: unknown = {}): Request {
  return new Request("http://local/api/production/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function answered(response: Response): Promise<{
  status: number;
  error?: string;
}> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

function salesIndex(
  line: { productId: string; state?: string } | null,
): unknown {
  const view = {
    id: "sales-order-1",
    code: "DH-2611-001",
    paymentMode: "credit",
    orderReceivable: 0,
    state: line?.state ?? "sale",
    customer: { id: "customer-1", code: "DT-00001", name: "Khach mot" },
    lines: [],
  };
  const salesLine = {
    id: "line-1",
    productId: line?.productId ?? "product-1",
    productName: "Tui",
    productGroup: "tui_ngcs",
    quantityMicros: 5_000_000,
    route: null,
  };
  return {
    orders: [view],
    byOrderId: new Map([[view.id, view]]),
    byLineId:
      line === null
        ? new Map()
        : new Map([["line-1", { order: view, line: salesLine }]]),
  };
}

function seedCatalog(): void {
  db.exec(
    `insert into material (id, code, name, name_key, full_name, material_group, material_unit, kind, status, created_at, updated_at) values ` +
      `('material-film', 'NVL-00001', 'PET', 'pet', 'MÀNG PET', 'film', 'meter', null, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, silk_print_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('product-1', 'SP-00001', 'Túi', 'tui', 'TÚI FULL', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'red', 9400, 1000, null, 0, 'active', 1, 1), ` +
      `('product-2', 'SP-00002', 'Màng', 'mang', 'MÀNG FULL', 'laminated_pouch', 'no_print', 'three_side_seal', 'back_center', null, '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, null, 9400, null, null, 0, 'active', 1, 1), ` +
      `('product-3', 'SP-00003', 'Túi rỗng', 'tui rong', 'TÚI RỖNG', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'blue', 9400, 1000, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product_component (id, product_id, material_id, quantity_micros, created_at) values ` +
      `('bom-1', 'product-1', 'material-film', 1000000, 1), ` +
      `('bom-2', 'product-2', 'material-film', 1000000, 1)`,
  );
}

function seedOrder(
  id: string,
  input: {
    state?: string;
    code?: string;
    note?: string | null;
    salesLineId?: string | null;
  } = {},
): void {
  const salesLineId = input.salesLineId ?? null;
  const hasLine = salesLineId !== null;
  db.prepare(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, " +
      "product_group, print_type, route, quantity_micros, state, note, rework_of_id, created_by, created_at, " +
      "approved_at, done_at, updated_at) values (?, ?, ?, ?, ?, 'product-1', 'Tui', 'tui_ngcs', 'no_print', null, " +
      "10000000, ?, ?, null, 'employee-director', 10, 10, ?, 10)",
  ).run(
    id,
    input.code ?? `SX-${id}`,
    hasLine ? "sales" : "stock",
    hasLine ? "sales-order-1" : null,
    salesLineId,
    input.state ?? "ready",
    input.note ?? null,
    input.state === "done" ? 20 : null,
  );
  db.prepare(
    "insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values (?, 0, null, null, 10)",
  ).run(id);
}

function seedStage(
  orderId: string,
  stage: string,
  sequence: number,
  outputMicros = 0,
  done = false,
): void {
  db.prepare(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, " +
      "scrap_micros, reported_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, null, null, null, 10, 10)",
  ).run(
    `stage-${orderId}-${stage}`,
    orderId,
    stage,
    sequence,
    outputMicros,
    done ? 20 : null,
  );
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-orders-extra-"));
  db.exec("pragma foreign_keys = on");
  holders.session = {
    actor: { userId: "user-director", phone: null, name: "director" },
    role: "director",
    employeeId: "employee-director",
  };
  holders.sales = salesIndex(null);
  seedCatalog();
});

describe("work order creation refusals", () => {
  it("refuses an unknown origin", async () => {
    const result = await answered(
      await createWorkOrder(env, request({ origin: "bogus" })),
    );
    expect(result.error).toBe("invalid_origin");
  });

  it("refuses a sales work order without a named line", async () => {
    const result = await answered(
      await createWorkOrder(env, request({ origin: "sales" })),
    );
    expect(result.error).toBe("line_not_found");
  });

  it("refuses a sales work order whose line is missing or unconfirmed", async () => {
    const missing = await answered(
      await createWorkOrder(
        env,
        request({ origin: "sales", salesOrderLineId: "line-404" }),
      ),
    );
    expect(missing.error).toBe("line_not_found");
    holders.sales = salesIndex({ productId: "product-1", state: "draft" });
    const unconfirmed = await answered(
      await createWorkOrder(
        env,
        request({ origin: "sales", salesOrderLineId: "line-1" }),
      ),
    );
    expect(unconfirmed.error).toBe("order_not_found");
  });

  it("refuses a sales line whose product is missing", async () => {
    holders.sales = salesIndex({ productId: "product-404" });
    const result = await answered(
      await createWorkOrder(
        env,
        request({ origin: "sales", salesOrderLineId: "line-1" }),
      ),
    );
    expect(result.error).toBe("product_not_found");
  });

  it("refuses stock work orders with missing, unknown, or non-tui products", async () => {
    const missingId = await answered(
      await createWorkOrder(env, request({ origin: "stock", quantity: "1" })),
    );
    expect(missingId.error).toBe("product_not_found");
    const unknown = await answered(
      await createWorkOrder(
        env,
        request({ origin: "stock", productId: "product-404", quantity: "1" }),
      ),
    );
    expect(unknown.error).toBe("product_not_found");
    const wrongGroup = await answered(
      await createWorkOrder(
        env,
        request({ origin: "stock", productId: "product-2", quantity: "1" }),
      ),
    );
    expect(wrongGroup.error).toBe("product_not_saleable");
  });

  it("refuses a rework order without reason, prior order, done prior, or BOM", async () => {
    const noNote = await answered(
      await createWorkOrder(
        env,
        request({
          origin: "stock",
          productId: "product-1",
          quantity: "1",
          reworkOfId: "prior",
        }),
      ),
    );
    expect(noNote.error).toBe("missing_reason");

    const noPrior = await answered(
      await createWorkOrder(
        env,
        request({
          origin: "stock",
          productId: "product-1",
          quantity: "1",
          reworkOfId: "prior-404",
          note: "Lam lai",
        }),
      ),
    );
    expect(noPrior.error).toBe("work_order_not_found");

    seedOrder("prior-ready");
    const notDone = await answered(
      await createWorkOrder(
        env,
        request({
          origin: "stock",
          productId: "product-1",
          quantity: "1",
          reworkOfId: "prior-ready",
          note: "Lam lai",
        }),
      ),
    );
    expect(notDone.error).toBe("invalid_work_order_state");

    const noBom = await answered(
      await createWorkOrder(
        env,
        request({ origin: "stock", productId: "product-3", quantity: "1" }),
      ),
    );
    expect(noBom.error).toBe("product_not_saleable");
  });
});

describe("work order edit, approve, close, and cancel refusals", () => {
  it("refuses editing a work order that is not draft", async () => {
    seedOrder("wo-1");
    const result = await answered(
      await editWorkOrder(env, request({ note: "x" }), "wo-1"),
    );
    expect(result.error).toBe("invalid_work_order_state");
  });

  it("refuses approving a work order that is not draft", async () => {
    seedOrder("wo-1");
    const result = await answered(
      await approveWorkOrder(env, request(), "wo-1"),
    );
    expect(result.error).toBe("invalid_work_order_state");
  });

  it("refuses closing a draft or unfinished work order", async () => {
    seedOrder("wo-draft", { state: "draft" });
    const draft = await answered(
      await closeWorkOrder(env, request(), "wo-draft"),
    );
    expect(draft.error).toBe("invalid_work_order_state");
    seedOrder("wo-open");
    seedStage("wo-open", "cut", 2);
    const unfinished = await answered(
      await closeWorkOrder(env, request(), "wo-open"),
    );
    expect(unfinished.error).toBe("invalid_work_order_state");
  });

  it("refuses cancelling a ready order that already reported output", async () => {
    seedOrder("wo-1");
    seedStage("wo-1", "cut", 2, 2_000_000);
    const result = await answered(
      await cancelWorkOrder(env, request(), "wo-1"),
    );
    expect(result.error).toBe("work_order_has_output");
  });
});
