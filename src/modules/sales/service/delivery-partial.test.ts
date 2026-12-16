import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { freshRacePair } from "../../../testing/race.ts";
import type { Env } from "../../platform/public.ts";
import {
  createAndConfirmDelivery,
  createDeliveryDraft,
  cancelDeliveryDraft,
  confirmDelivery,
  readDeliveryBoard,
  replaceDeliveryPhoto,
} from "./deliveries.ts";

const PIECE = 1_000_000;
const CUSTOMER_CREDIT = "customer-credit";
const CUSTOMER_PREPAID = "customer-prepaid";
const PRODUCT = "product-pouch";
const CREDIT_ORDER = "order-credit";
const CREDIT_LINE_A = "line-credit-a";
const CREDIT_LINE_B = "line-credit-b";
const PREPAID_ORDER = "order-prepaid";
const PREPAID_LINE = "line-prepaid";
const PHOTO_A = "delivery-photo-00000000-0000-0000-0000-0000000000a1.png";
const PHOTO_B = "delivery-photo-00000000-0000-0000-0000-0000000000a2.png";

let db: DatabaseSync;
let env: Env;
let envB: Env;
const media = new Set<string>();

function seed(): void {
  db.exec(
    `insert into partner (id, code, name, name_key, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values ` +
      `('${CUSTOMER_CREDIT}', 'DT-00010', 'Cong ty Tra Cham', 'cong ty tra cham', 1, 'credit', null, 0, 'active', 1, 1), ` +
      `('${CUSTOMER_PREPAID}', 'DT-00011', 'Cong ty Tra Truoc', 'cong ty tra truoc', 1, 'prepaid', null, 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into product (id, code, name, name_key, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values ` +
      `('${PRODUCT}', 'SP-00010', 'Tui ghep A', 'tui ghep a', 'laminated_pouch', 'rotogravure', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, null, 5000, '${CUSTOMER_CREDIT}', 0, 'active', 1, 1)`,
  );
  db.exec(
    `insert into sales_order (id, code, customer_id, brand, payment_mode, vat_rate, state, created_at, updated_at) values ` +
      `('${CREDIT_ORDER}', 'DH-2611-101', '${CUSTOMER_CREDIT}', null, 'credit', 8, 'sale', 1, 1), ` +
      `('${PREPAID_ORDER}', 'DH-2611-102', '${CUSTOMER_PREPAID}', null, 'prepaid', 8, 'sale', 1, 1)`,
  );
  db.exec(
    `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
      `('${CREDIT_LINE_A}', '${CREDIT_ORDER}', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 5000, '{}', 1, 1), ` +
      `('${CREDIT_LINE_B}', '${CREDIT_ORDER}', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 5000, '{}', 1, 1), ` +
      `('${PREPAID_LINE}', '${PREPAID_ORDER}', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 5000, '{}', 1, 1)`,
  );
  db.exec(
    `insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ` +
      `('${CREDIT_LINE_A}', ${400 * PIECE}, 1, 1), ` +
      `('${CREDIT_LINE_B}', ${400 * PIECE}, 1, 1), ` +
      `('${PREPAID_LINE}', ${400 * PIECE}, 1, 1)`,
  );
  db.exec(
    `insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, created_by, created_at, approved_at, done_at, updated_at) values ` +
      `('wo-credit-a', 'SX-2611-101', 'sales', '${CREDIT_ORDER}', '${CREDIT_LINE_A}', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 'in_progress', 'director', 1, 2, null, 2), ` +
      `('wo-credit-b', 'SX-2611-102', 'sales', '${CREDIT_ORDER}', '${CREDIT_LINE_B}', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 'in_progress', 'director', 1, 2, null, 2), ` +
      `('wo-prepaid', 'SX-2611-103', 'sales', '${PREPAID_ORDER}', '${PREPAID_LINE}', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 'in_progress', 'director', 1, 2, null, 2)`,
  );
  db.exec(
    `insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ` +
      `('wo-credit-a', 0, null, null, 1), ('wo-credit-b', 0, null, null, 1), ('wo-prepaid', 0, null, null, 1)`,
  );
  db.exec(
    `insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, scrap_micros, reported_by, created_at, updated_at) values ` +
      `('stage-credit-a-cut', 'wo-credit-a', 'cut', 1, ${400 * PIECE}, null, null, null, null, 1, 1), ` +
      `('stage-credit-a-acc', 'wo-credit-a', 'accessories', 2, 0, 5, null, 0, null, 1, 1), ` +
      `('stage-credit-b-cut', 'wo-credit-b', 'cut', 1, ${400 * PIECE}, null, null, null, null, 1, 1), ` +
      `('stage-credit-b-acc', 'wo-credit-b', 'accessories', 2, 0, null, null, null, null, 1, 1), ` +
      `('stage-prepaid-cut', 'wo-prepaid', 'cut', 1, ${400 * PIECE}, null, null, null, null, 1, 1)`,
  );
  db.exec(
    `insert into stock_ledger_entry (id, move, material_id, product_id, warehouse, unit, quantity_micros, reference_type, reference_id, created_by, created_at) values ` +
      `('stock-1', 'adjustment', null, '${PRODUCT}', 'van_phat', 'piece', ${5000 * PIECE}, 'adjustment', 'seed', 'director', 1)`,
  );
  db.exec(
    `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values ` +
      `('pt-prepaid-1', 'PT-2611-101', 'receive', 'customer_receipt', '${CUSTOMER_PREPAID}', 'cash', 'van_phat', 5400000, 'posted', 'director', 'director', 1, 1, 1);` +
      `insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values ` +
      `('cvl-prepaid-1', 'pt-prepaid-1', 'sales_order', '${PREPAID_ORDER}', 5400000, 1, 1);`,
  );
  media.add(PHOTO_A);
  media.add(PHOTO_B);
}

beforeEach(() => {
  ({ db, envA: env, envB } = freshRacePair("v3-delivery-partial-"));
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
  seed();
});

describe("partial delivery while production runs", () => {
  it("lets a credit order deliver part of the produced quantity while work orders stay open", async () => {
    const record = await createAndConfirmDelivery(
      env,
      "employee-director",
      {
        salesOrderId: CREDIT_ORDER,
        lines: [{ lineId: CREDIT_LINE_A, quantity: 400 }],
        photoKey: PHOTO_A,
      },
      new Date(),
    );
    expect(record.state).toBe("delivery_done");
    expect(
      (
        db
          .prepare("select state from sales_order where id = ?")
          .get(CREDIT_ORDER) as { state: string }
      ).state,
    ).toBe("sale");
  });

  it("refuses a prepaid draft while any work order on the line is still open", async () => {
    await expect(
      createDeliveryDraft(env, "employee-director", {
        salesOrderId: PREPAID_ORDER,
        lines: [{ lineId: PREPAID_LINE, quantity: 400 }],
        photoKey: null,
      }),
    ).rejects.toMatchObject({ code: "invalid_voucher_state" });

    db.prepare(
      "update sales_line_ledger set open_work_orders = 0 where sales_order_line_id = ?",
    ).run(PREPAID_LINE);
    const draft = await createDeliveryDraft(env, "employee-director", {
      salesOrderId: PREPAID_ORDER,
      lines: [{ lineId: PREPAID_LINE, quantity: 400 }],
      photoKey: null,
    });
    expect(draft.state).toBe("delivery_draft");
  });

  it("checks credit accessories per line: a finished line delivers while a pending line is refused", async () => {
    await expect(
      createAndConfirmDelivery(
        env,
        "employee-director",
        {
          salesOrderId: CREDIT_ORDER,
          lines: [{ lineId: CREDIT_LINE_B, quantity: 100 }],
          photoKey: PHOTO_A,
        },
        new Date(),
      ),
    ).rejects.toMatchObject({ code: "invalid_voucher_state" });

    const record = await createAndConfirmDelivery(
      env,
      "employee-director",
      {
        salesOrderId: CREDIT_ORDER,
        lines: [{ lineId: CREDIT_LINE_A, quantity: 100 }],
        photoKey: PHOTO_B,
      },
      new Date(),
    );
    expect(record.state).toBe("delivery_done");
  });

  it("shows work_order_open on the prepaid candidate while the credit candidate stays deliverable", async () => {
    const board = await readDeliveryBoard(env);
    const prepaid = board.candidates.find(
      (entry) => entry.orderId === PREPAID_ORDER,
    );
    const credit = board.candidates.find(
      (entry) => entry.orderId === CREDIT_ORDER,
    );
    expect(prepaid?.blocked).toBe("work_order_open");
    expect(credit?.blocked).toBeNull();
    expect(
      credit?.lines.find((line) => line.lineId === CREDIT_LINE_A)?.deliverable,
    ).toBe("400");
  });

  it("replaces the draft photo only while the note is still a draft", async () => {
    const draft = await createDeliveryDraft(env, "employee-director", {
      salesOrderId: CREDIT_ORDER,
      lines: [{ lineId: CREDIT_LINE_A, quantity: 100 }],
      photoKey: PHOTO_A,
    });
    await expect(
      replaceDeliveryPhoto(env, "employee-accountant", draft.id, PHOTO_B),
    ).rejects.toMatchObject({ code: "no_permission" });
    const replaced = await replaceDeliveryPhoto(
      env,
      "employee-director",
      draft.id,
      PHOTO_B,
      new Date(),
    );
    expect(replaced.photoKey).toBe(PHOTO_B);

    await confirmDelivery(env, "employee-director", draft.id, new Date());
    await expect(
      replaceDeliveryPhoto(env, "employee-director", draft.id, PHOTO_A),
    ).rejects.toMatchObject({ code: "invalid_voucher_state" });
  });

  it("lets exactly one of two racing notes consume the same produced output", async () => {
    const first = createAndConfirmDelivery(
      env,
      "employee-director",
      {
        salesOrderId: CREDIT_ORDER,
        lines: [{ lineId: CREDIT_LINE_A, quantity: 400 }],
        photoKey: PHOTO_A,
      },
      new Date(),
    ).then(
      () => "ok",
      (error: { code?: string }) => error?.code ?? "unknown",
    );
    const second = createAndConfirmDelivery(
      envB,
      "employee-director",
      {
        salesOrderId: CREDIT_ORDER,
        lines: [{ lineId: CREDIT_LINE_A, quantity: 400 }],
        photoKey: PHOTO_B,
      },
      new Date(),
    ).then(
      () => "ok",
      (error: { code?: string }) => error?.code ?? "unknown",
    );
    const results = await Promise.all([first, second]);
    expect(results.sort()).toEqual(["invalid_quantity", "ok"]);
  });

  it("blocks a credit draft on the accessory-pending line at draft time", async () => {
    await expect(
      createDeliveryDraft(env, "employee-director", {
        salesOrderId: CREDIT_ORDER,
        lines: [{ lineId: CREDIT_LINE_B, quantity: 100 }],
        photoKey: null,
      }),
    ).rejects.toMatchObject({ code: "invalid_voucher_state" });

    const draft = await createDeliveryDraft(env, "employee-director", {
      salesOrderId: CREDIT_ORDER,
      lines: [{ lineId: CREDIT_LINE_A, quantity: 100 }],
      photoKey: null,
    });
    expect(draft.state).toBe("delivery_draft");
  });

  it("hides the accessory-pending credit line from the board while the finished sibling stays deliverable", async () => {
    const board = await readDeliveryBoard(env);
    const credit = board.candidates.find(
      (entry) => entry.orderId === CREDIT_ORDER,
    );
    expect(credit?.blocked).toBeNull();
    expect(
      credit?.lines.find((line) => line.lineId === CREDIT_LINE_A)?.deliverable,
    ).toBe("400");
    expect(credit?.lines.some((line) => line.lineId === CREDIT_LINE_B)).toBe(
      false,
    );
  });

  it("refuses a prepaid draft when another line still has an open work order", async () => {
    db.exec(
      `insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values ` +
        `('line-prepaid-b', '${PREPAID_ORDER}', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 5000, '{}', 1, 1)`,
    );
    db.exec(
      `insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values ('line-prepaid-b', ${400 * PIECE}, 1, 1)`,
    );
    db.exec(
      `insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, created_by, created_at, approved_at, done_at, updated_at) values ` +
        `('wo-prepaid-b', 'SX-2611-104', 'sales', '${PREPAID_ORDER}', 'line-prepaid-b', '${PRODUCT}', 'Tui ghep A', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 'in_progress', 'director', 1, 2, null, 2)`,
    );
    db.exec(
      `insert into work_order_flag (work_order_id, priority, paused_at, pause_reason, updated_at) values ('wo-prepaid-b', 0, null, null, 1)`,
    );
    db.prepare(
      "update sales_line_ledger set open_work_orders = 0 where sales_order_line_id = ?",
    ).run(PREPAID_LINE);
    await expect(
      createDeliveryDraft(env, "employee-director", {
        salesOrderId: PREPAID_ORDER,
        lines: [{ lineId: PREPAID_LINE, quantity: 100 }],
        photoKey: null,
      }),
    ).rejects.toMatchObject({ code: "invalid_voucher_state" });
  });

  it("refuses a photo replace on a cancelled note without claiming it is posted", async () => {
    const draft = await createDeliveryDraft(env, "employee-director", {
      salesOrderId: CREDIT_ORDER,
      lines: [{ lineId: CREDIT_LINE_A, quantity: 100 }],
      photoKey: PHOTO_A,
    });
    await cancelDeliveryDraft(env, draft.id, new Date());
    await expect(
      replaceDeliveryPhoto(env, "employee-director", draft.id, PHOTO_B),
    ).rejects.toMatchObject({
      code: "invalid_voucher_state",
      message: "a cancelled delivery photo is never replaced",
    });
  });

  it("races a photo replace against a cancel without corrupting the note", async () => {
    const draft = await createDeliveryDraft(env, "employee-director", {
      salesOrderId: CREDIT_ORDER,
      lines: [{ lineId: CREDIT_LINE_A, quantity: 100 }],
      photoKey: PHOTO_A,
    });
    const cancel = cancelDeliveryDraft(env, draft.id, new Date()).then(
      () => "ok",
      (error: { code?: string }) => error?.code ?? "unknown",
    );
    const replace = replaceDeliveryPhoto(
      envB,
      "employee-director",
      draft.id,
      PHOTO_B,
      new Date(),
    ).then(
      () => "ok",
      (error: { code?: string; message?: string }) =>
        `${error?.code ?? "unknown"}:${error?.message ?? ""}`,
    );
    const [cancelResult, replaceResult] = await Promise.all([cancel, replace]);
    expect(cancelResult).toBe("ok");
    if (replaceResult !== "ok") {
      expect(replaceResult).toContain("invalid_voucher_state");
      expect(replaceResult).toContain("cancelled");
      expect(replaceResult).not.toContain("posted");
    }
    const reread = await readDeliveryBoard(env);
    expect(reread.notes.find((note) => note.id === draft.id)?.state).toBe(
      "cancel",
    );
  });
});
