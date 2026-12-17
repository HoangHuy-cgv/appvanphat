import { expect, it } from "vitest";
import { freshDatabase } from "../../../testing/db.ts";
import { prepReadiness } from "../model/material-prep.ts";
import { planFor } from "./board.ts";
import {
  readMaterialPrep,
  saveMaterialPrep,
  syncPrintedFilmPrep,
} from "./material-prep.ts";
import { readWorkOrderRow } from "./store.ts";

it("shares independent prep tracks across work orders for the same offset sales line", async () => {
  const { db, env } = freshDatabase("pouch-prep-");
  db.exec(`
    insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at)
      values ('sale', 'DH-PREP', 'customer', 'credit', 8, 'sale', 1, 1);
    insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, spec_json, created_at, updated_at)
      values ('line', 'sale', 'product', 'Túi', 'laminated_pouch', 'offset', 'in_house', 1000000, '{}', 1, 1);
    insert into purchase_order (id, code, origin, sales_order_id, supplier_id, created_by, created_at, updated_at)
      values ('po', 'PO-PREP', 'order', 'sale', 'supplier', 'director', 1, 1);
    insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, created_by, created_at, updated_at)
      values ('wo', 'SX-PREP', 'sales', 'sale', 'line', 'product', 'Túi', 'laminated_pouch', 'offset', 'in_house', 1000000, 'draft', 'director', 1, 1);
  `);
  const order = (await readWorkOrderRow(env, "wo"))!;
  const read = async () =>
    (await readMaterialPrep(env, { ...order, id: "wo-rework" }))!;

  expect(prepReadiness(await read())).toEqual({
    bodyReady: false,
    cuttingReady: false,
  });
  await expect(
    saveMaterialPrep(env, order, "plainFilmSlitting", { status: "ordered" }),
  ).rejects.toMatchObject({ code: "invalid_step" });
  await expect(
    saveMaterialPrep(env, order, "printedFilm", {
      status: "ordered",
      purchaseOrderCode: "missing",
    }),
  ).rejects.toMatchObject({ code: "invalid_material" });
  await Promise.all([
    saveMaterialPrep(env, order, "printedFilm", {
      status: "ready",
      widthMm: 620,
      purchaseOrderCode: "PO-PREP",
      note: "Mặt trước và sau",
    }),
    saveMaterialPrep(env, order, "plainFilmSlitting", {
      status: "ready",
      note: "Chia từ cuộn kho",
    }),
  ]);
  expect((await read()).printedFilm).toEqual({
    status: "ready",
    widthMm: 620,
    purchaseOrderCode: "PO-PREP",
    note: "Mặt trước và sau",
  });
  expect((await read()).plainFilmSlitting.note).toBe("Chia từ cuộn kho");
  expect(prepReadiness(await read())).toEqual({
    bodyReady: true,
    cuttingReady: false,
  });
  await saveMaterialPrep(env, order, "bottomFilm", { status: "ready" });
  expect(prepReadiness(await read())).toEqual({
    bodyReady: true,
    cuttingReady: true,
  });
  await saveMaterialPrep(env, order, "printedFilm", { status: "pending" });
  expect((await read()).printedFilm).toEqual({
    status: "pending",
    widthMm: null,
    purchaseOrderCode: null,
    note: null,
  });
  expect(prepReadiness(await read())).toEqual({
    bodyReady: false,
    cuttingReady: false,
  });
  expect(
    await readMaterialPrep(env, { ...order, printType: "rotogravure" }),
  ).not.toBeNull();
  expect(
    await readMaterialPrep(env, { ...order, printType: "silk_screen" }),
  ).toBeNull();
  await expect(
    saveMaterialPrep(env, { ...order, route: "combine" }, "bottomFilm", {
      status: "ready",
    }),
  ).rejects.toMatchObject({ code: "invalid_work_order_state" });
  expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
});

it("includes laminate step for rotogravure in_house laminated_pouch and syncs printedFilm prep without downgrading ready", async () => {
  const { db, env } = freshDatabase("roto-prep-");
  db.exec(`
    insert into sales_order (id, code, customer_id, payment_mode, vat_rate, state, created_at, updated_at)
      values ('sale', 'DH-ROTO', 'customer', 'credit', 8, 'sale', 1, 1);
    insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, spec_json, created_at, updated_at)
      values
        ('line-roto', 'sale', 'product-roto', 'Túi Roto', 'laminated_pouch', 'rotogravure', 'in_house', 1000000, '{}', 1, 1),
        ('line-combine', 'sale', 'product-comb', 'Túi Combine', 'laminated_pouch', 'rotogravure', 'combine', 1000000, '{}', 1, 1);
    insert into purchase_order (id, code, origin, sales_order_id, supplier_id, created_by, created_at, updated_at)
      values
        ('po-1', 'PO-ROTO-1', 'order', 'sale', 'supplier', 'director', 1, 1),
        ('po-2', 'PO-ROTO-2', 'order', 'sale', 'supplier', 'director', 1, 1);
    insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, created_by, created_at, updated_at)
      values ('wo-roto', 'SX-ROTO', 'sales', 'sale', 'line-roto', 'product-roto', 'Túi Roto', 'laminated_pouch', 'rotogravure', 'in_house', 1000000, 'draft', 'director', 1, 1);
  `);

  expect(
    planFor(
      {
        id: "product-roto",
        code: "SP-1",
        name: "Túi Roto",
        fullName: null,
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        sellingPrice: 1000,
        silkPrintPrice: null,
        customerId: null,
        pendingPlateFee: 0,
        hasBom: true,
        hasTag: false,
        active: true,
        spec: {
          productGroup: "laminated_pouch",
          printType: "rotogravure",
          pouchStyle: "three_side_seal",
          sealType: null,
          closure: "open",
          spoutMm: null,
          features: [],
          handleType: "none",
          cutPitchMm: 100,
          webWidthMm: 400,
          finishedWidthMm: null,
          lengthMm: 200,
          widthMm: 100,
          thicknessMic: 80,
          bottomGussetMm: null,
          sideGussetMm: null,
          sizeClass: null,
          colour: null,
          materialSpec: "PET/PE",
        },
      },
      "sales",
      "in_house",
    ),
  ).toEqual(["laminate", "cut"]);

  await syncPrintedFilmPrep(env, {
    purchaseOrderId: "po-1",
    salesOrderLineIds: ["line-roto", "line-combine"],
    status: "ordered",
  });

  const order = (await readWorkOrderRow(env, "wo-roto"))!;
  expect((await readMaterialPrep(env, order))?.printedFilm).toEqual({
    status: "ordered",
    note: null,
    widthMm: null,
    purchaseOrderCode: "PO-ROTO-1",
  });
  expect(
    db
      .prepare(
        "select count(*) as n from pouch_material_prep where sales_order_line_id = 'line-combine'",
      )
      .get(),
  ).toEqual({ n: 0 });

  await syncPrintedFilmPrep(env, {
    purchaseOrderId: "po-1",
    salesOrderLineIds: ["line-roto"],
    status: "ready",
  });
  expect((await readMaterialPrep(env, order))?.printedFilm).toEqual({
    status: "ready",
    note: null,
    widthMm: null,
    purchaseOrderCode: "PO-ROTO-1",
  });

  // Never downgrades ready back to ordered
  await syncPrintedFilmPrep(env, {
    purchaseOrderId: "po-2",
    salesOrderLineIds: ["line-roto"],
    status: "ordered",
  });
  expect((await readMaterialPrep(env, order))?.printedFilm).toEqual({
    status: "ready",
    note: null,
    widthMm: null,
    purchaseOrderCode: "PO-ROTO-1",
  });
});
