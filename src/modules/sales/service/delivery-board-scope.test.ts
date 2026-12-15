import type { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import { bomUnits, readProducts } from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import { printOutstandingMicros } from "../../supply/public.ts";
import {
  deliverableMicros,
  deliveryLineFacts,
  deliveryPaymentRefusal,
  deliveryWaitingForAccessories,
  deliveryWorkOrderRefusal,
  silkDeliveryRefusal,
} from "../model/delivery.ts";
import {
  formatMicrosQuantity,
  QUANTITY_MICROS_SCALE,
  type OrderView,
} from "../model/order.ts";
import { readDeliveryBoard, type DeliveryBoard } from "./deliveries.ts";
import { readLineProduction } from "./line-ledger.ts";
import { listOrderViews } from "./orders.ts";

const PIECE = 1_000_000;
const PRODUCT_POUCH = "product-pouch";
const PRODUCT_SILK = "product-silk";
const CUSTOMER_PREPAID = "customer-prepaid";
const CUSTOMER_CREDIT = "customer-credit";
const SALE_PREPAID = "order-sale-prepaid";
const SALE_CREDIT = "order-sale-credit";
const DRAFT_ORDER = "order-draft";
const CANCEL_ORDER = "order-cancel";
const LINE_S1 = "line-s1";
const LINE_S2 = "line-s2";
const LINE_S3 = "line-s3";
const LINE_DRAFT = "line-draft";
const LINE_CANCEL = "line-cancel";

let db: DatabaseSync;
let env: Env;

function seed(): void {
  db.exec("pragma foreign_keys = on");
  db.exec(
    "insert into partner (id, code, name, name_key, full_name, is_customer, payment_mode, salesperson_id, is_supplier, status, created_at, updated_at) values " +
      `('${CUSTOMER_PREPAID}', 'DT-00001', 'An', 'an', 'CÔNG TY AN', 1, 'prepaid', null, 0, 'active', 1, 1), ` +
      `('${CUSTOMER_CREDIT}', 'DT-00002', 'Binh', 'binh', 'CÔNG TY BÌNH', 1, 'credit', null, 0, 'active', 1, 1)`,
  );
  db.exec(
    "insert into product (id, code, name, name_key, full_name, product_group, print_type, pouch_style, seal_type, closure, features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, selling_price, customer_id, pending_plate_fee, status, created_at, updated_at) values " +
      `('${PRODUCT_POUCH}', 'SP-00001', 'Tui Ghep', 'tui ghep', 'TÚI GHÉP FULL', 'laminated_pouch', 'rotogravure', 'three_side_seal', 'none', 'open', '[]', 'none', 200, 700, 350, 240, 160, 60, null, null, null, null, 5000, null, 0, 'active', 1, 1), ` +
      `('${PRODUCT_SILK}', 'SP-00002', 'Tui In Lua', 'tui in lua', 'TÚI IN LỤA FULL', 'tui_ngcs', 'silk_screen', 'stand_up_pouch', 'back_center', 'spout', '[]', 'none', 200, 700, 350, 240, 160, 60, 40, null, 'large', 'red', 10000, null, 0, 'active', 1, 1)`,
  );
  db.exec(
    "insert into sales_order (id, code, customer_id, brand, payment_mode, vat_rate, state, created_at, updated_at) values " +
      `('${DRAFT_ORDER}', 'DH-00004', '${CUSTOMER_PREPAID}', 'An', 'prepaid', 8, 'draft', 1, 1), ` +
      `('${CANCEL_ORDER}', 'DH-00001', '${CUSTOMER_PREPAID}', 'An', 'prepaid', 8, 'cancel', 1, 1), ` +
      `('${SALE_PREPAID}', 'DH-00002', '${CUSTOMER_PREPAID}', 'An', 'prepaid', 8, 'sale', 1, 1), ` +
      `('${SALE_CREDIT}', 'DH-00003', '${CUSTOMER_CREDIT}', 'Binh', 'credit', 8, 'sale', 1, 1)`,
  );
  db.exec(
    "insert into sales_order_line (id, order_id, product_id, product_name, product_group, print_type, route, quantity_micros, unit_price, spec_json, created_at, updated_at) values " +
      `('${LINE_S1}', '${SALE_PREPAID}', '${PRODUCT_POUCH}', 'Tui Ghep', 'laminated_pouch', 'rotogravure', 'in_house', ${1000 * PIECE}, 5000, '{}', 1, 1), ` +
      `('${LINE_S2}', '${SALE_PREPAID}', '${PRODUCT_SILK}', 'Tui In Lua', 'tui_ngcs', 'silk_screen', null, ${500 * PIECE}, 10000, '{}', 2, 2), ` +
      `('${LINE_S3}', '${SALE_CREDIT}', '${PRODUCT_POUCH}', 'Tui Ghep', 'laminated_pouch', 'rotogravure', 'in_house', ${500 * PIECE}, 5000, '{}', 3, 3), ` +
      `('${LINE_DRAFT}', '${DRAFT_ORDER}', '${PRODUCT_POUCH}', 'Tui Ghep', 'laminated_pouch', 'rotogravure', 'in_house', ${100 * PIECE}, 5000, '{}', 4, 4), ` +
      `('${LINE_CANCEL}', '${CANCEL_ORDER}', '${PRODUCT_POUCH}', 'Tui Ghep', 'laminated_pouch', 'rotogravure', 'in_house', ${100 * PIECE}, 5000, '{}', 5, 5)`,
  );
  db.exec(
    "insert into sales_line_ledger (sales_order_line_id, produced_micros, open_work_orders, updated_at) values " +
      `('${LINE_S1}', ${400 * PIECE}, 0, 1), ` +
      `('${LINE_S2}', ${300 * PIECE}, 0, 1), ` +
      `('${LINE_S3}', ${250 * PIECE}, 1, 1), ` +
      `('${LINE_DRAFT}', ${90 * PIECE}, 0, 1), ` +
      `('${LINE_CANCEL}', ${90 * PIECE}, 0, 1)`,
  );
  db.exec(
    "insert into work_order (id, code, origin, sales_order_id, sales_order_line_id, product_id, product_name, product_group, print_type, route, quantity_micros, state, created_by, created_at, approved_at, done_at, updated_at) values " +
      `('wo-s3', 'SX-00001', 'sales', '${SALE_CREDIT}', '${LINE_S3}', '${PRODUCT_POUCH}', 'Tui Ghep', 'laminated_pouch', 'rotogravure', 'in_house', ${500 * PIECE}, 'in_progress', 'director', 1, 2, null, 2)`,
  );
  db.exec(
    "insert into work_order_stage (id, work_order_id, stage, sequence, output_micros, done_at, scrap_kind, scrap_micros, reported_by, created_at, updated_at) values " +
      "('stage-s3-acc', 'wo-s3', 'accessories', 2, 0, null, null, null, null, 1, 1)",
  );
  db.exec(
    "insert into print_job (id, code, supplier_id, state, invoiced, invoice_number, note, sent_at, created_by, created_at, updated_at) values " +
      "('pj-1', 'IN-00001', 'supplier-silk', 'partial', 0, null, null, 2, 'director', 1, 2)",
  );
  db.exec(
    "insert into print_job_line (id, print_job_id, position, sales_order_id, sales_order_line_id, product_id, name, unit, sent_micros, returned_micros, damaged_micros, unit_price, created_at, updated_at) values " +
      `('pjl-1', 'pj-1', 1, '${SALE_PREPAID}', '${LINE_S2}', '${PRODUCT_SILK}', 'Tui In Lua', 'piece', ${350 * PIECE}, ${300 * PIECE}, ${50 * PIECE}, 800, 1, 2)`,
  );
  db.exec(
    "insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, posted_by, posted_at, created_at, updated_at) values " +
      `('pt-1', 'PT-00001', 'receive', 'customer_receipt', '${CUSTOMER_PREPAID}', 'cash', 'van_phat', 5400000, 'posted', 'director', 'director', 1, 1, 1)`,
  );
  db.exec(
    "insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) values " +
      `('cvl-1', 'pt-1', 'sales_order', '${SALE_PREPAID}', 5400000, 1, 1)`,
  );
  db.exec(
    "insert into delivery (id, code, sales_order_id, state, is_return, posted_by, posted_at, created_by, created_at, updated_at) values " +
      `('delivery-1', 'PX-00001', '${SALE_PREPAID}', 'delivery_draft', 0, null, null, 'director', 3, 3)`,
  );
  db.exec(
    "insert into delivery_line (id, delivery_id, sales_order_line_id, product_id, quantity_micros, unit_price, created_at) values " +
      `('delivery-line-1', 'delivery-1', '${LINE_S2}', '${PRODUCT_SILK}', ${100 * PIECE}, 10000, 3)`,
  );
  db.exec(
    "update delivery set state = 'delivery_done', posted_by = 'director', posted_at = 3 where id = 'delivery-1'",
  );
}

async function legacyBoard(targetEnv: Env): Promise<DeliveryBoard> {
  const views = (await listOrderViews(targetEnv)).filter(
    (view) => view.state === "sale",
  );
  const products = await readProducts(targetEnv, [
    ...new Set(
      views.flatMap((view) => view.lines.map((line) => line.productId)),
    ),
  ]);
  const saleOrderIds = views.map((view) => view.id);
  const allBoardLineIds = views.flatMap((view) =>
    view.lines.map((line) => line.id),
  );
  const marks = saleOrderIds.map(() => "?").join(",");
  const returnedByOrder = new Map<string, Map<string, number>>();
  if (saleOrderIds.length > 0) {
    const returned = await targetEnv.DB.prepare(
      "select pl.sales_order_id as orderId, pl.sales_order_line_id as lineId, coalesce(sum(pl.returned_micros), 0) as returned " +
        "from print_job_line pl join print_job pj on pj.id = pl.print_job_id " +
        `where pj.state <> 'cancel' and pl.sales_order_id in (${marks}) group by pl.sales_order_line_id`,
    )
      .bind(...saleOrderIds)
      .all<{ orderId: string; lineId: string; returned: number }>();
    for (const row of returned.results ?? []) {
      const lines =
        returnedByOrder.get(row.orderId) ?? new Map<string, number>();
      lines.set(row.lineId, Number(row.returned));
      returnedByOrder.set(row.orderId, lines);
    }
  }
  const outstandingByOrder = new Map<string, number>();
  if (saleOrderIds.length > 0) {
    const outstanding = await targetEnv.DB.prepare(
      "select pl.sales_order_id as orderId, pl.sent_micros as sentMicros, " +
        "pl.returned_micros as returnedMicros, pl.damaged_micros as damagedMicros " +
        "from print_job_line pl join print_job pj on pj.id = pl.print_job_id " +
        `where pj.state <> 'cancel' and pl.sales_order_id in (${marks})`,
    )
      .bind(...saleOrderIds)
      .all<{
        orderId: string;
        sentMicros: number;
        returnedMicros: number;
        damagedMicros: number;
      }>();
    for (const row of outstanding.results ?? []) {
      outstandingByOrder.set(
        row.orderId,
        (outstandingByOrder.get(row.orderId) ?? 0) +
          printOutstandingMicros({
            sentMicros: Number(row.sentMicros),
            returnedMicros: Number(row.returnedMicros),
            damagedMicros: Number(row.damagedMicros),
          }),
      );
    }
  }
  const accessoryDoneByLine = new Map<string, boolean>();
  for (const id of new Set(allBoardLineIds)) accessoryDoneByLine.set(id, true);
  if (allBoardLineIds.length > 0) {
    const lineMarks = allBoardLineIds.map(() => "?").join(",");
    const accessories = await targetEnv.DB.prepare(
      "select wo.sales_order_line_id as lineId, wos.done_at as doneAt " +
        "from work_order wo join work_order_stage wos on wos.work_order_id = wo.id " +
        `where wo.sales_order_line_id in (${lineMarks}) and wo.state <> 'cancel' and wos.stage = 'accessories'`,
    )
      .bind(...allBoardLineIds)
      .all<{ lineId: string; doneAt: number | null }>();
    for (const row of accessories.results ?? [])
      if (row.doneAt === null) accessoryDoneByLine.set(row.lineId, false);
  }
  const productionByLine = await readLineProduction(targetEnv, allBoardLineIds);
  const candidates: DeliveryBoard["candidates"] = [];
  for (const view of views) {
    const silkReturned =
      returnedByOrder.get(view.id) ?? new Map<string, number>();
    const lines: DeliveryBoard["candidates"][number]["lines"] = [];
    for (const line of view.lines) {
      const product = products.get(line.productId);
      const productGroup = product?.productGroup ?? line.productGroup;
      const deliveredMicros = Math.round(
        line.ledger.delivered * QUANTITY_MICROS_SCALE,
      );
      const producedMicros = Math.round(
        line.ledger.produced * QUANTITY_MICROS_SCALE,
      );
      const facts = deliveryLineFacts({
        productGroup,
        printType: line.printType,
        route: line.route,
        orderedMicros: line.quantityMicros,
        quantityMicros: 0,
        deliveredMicros,
        producedMicros,
        silkReturnedGoodMicros: silkReturned.get(line.id) ?? 0,
      });
      const deliverable = deliverableMicros(facts);
      if (deliverable <= 0) continue;
      lines.push({
        lineId: line.id,
        productId: line.productId,
        productName: product?.name ?? line.productName,
        productFullName: product?.fullName ?? null,
        productCode: product?.code ?? line.productCode,
        source: facts.source,
        unit: bomUnits(productGroup).per,
        ordered: formatMicrosQuantity(line.quantityMicros),
        produced: formatMicrosQuantity(facts.producedMicros),
        delivered: formatMicrosQuantity(deliveredMicros),
        deliverable: formatMicrosQuantity(deliverable),
      });
    }
    if (lines.length === 0) continue;
    const blocked = legacyBlocker(
      view,
      lines,
      outstandingByOrder,
      accessoryDoneByLine,
      productionByLine,
    );
    const visible =
      view.paymentMode === "credit"
        ? lines.filter((line) => accessoryDoneByLine.get(line.lineId) !== false)
        : lines;
    candidates.push({
      orderId: view.id,
      orderCode: view.code,
      customerName: view.customer.name,
      customerFullName: view.customer.fullName ?? null,
      paymentMode: view.paymentMode,
      blocked,
      lines: visible.length > 0 ? visible : lines,
    });
  }
  const notes = await targetEnv.DB.prepare(
    "select d.id as id, d.code as code, d.sales_order_id as salesOrderId, d.state as state, " +
      "d.photo_key as photoKey, d.posted_by as postedBy, d.posted_at as postedAt, d.created_at as createdAt, " +
      "o.code as orderCode, p.name as customerName, p.full_name as customerFullName " +
      "from delivery d join sales_order o on o.id = d.sales_order_id " +
      "left join partner p on p.id = o.customer_id order by d.created_at desc, d.id desc",
  ).all<{
    id: string;
    code: string;
    salesOrderId: string;
    state: string;
    photoKey: string | null;
    postedBy: string | null;
    postedAt: number | null;
    createdAt: number;
    orderCode: string;
    customerName: string | null;
    customerFullName: string | null;
  }>();
  const noteRows = notes.results ?? [];
  const noteLines =
    noteRows.length === 0
      ? []
      : ((
          await targetEnv.DB.prepare(
            "select dl.delivery_id as deliveryId, dl.product_id as productId, " +
              "dl.quantity_micros as quantityMicros, dl.unit_price as unitPrice " +
              "from delivery_line dl where dl.delivery_id in (" +
              noteRows.map(() => "?").join(",") +
              ") order by dl.created_at asc, dl.id asc",
          )
            .bind(...noteRows.map((note) => note.id))
            .all<{
              deliveryId: string;
              productId: string;
              quantityMicros: number;
              unitPrice: number;
            }>()
        ).results ?? []);
  const noteProducts = await readProducts(targetEnv, [
    ...new Set(noteLines.map((line) => line.productId)),
  ]);
  const linesByDelivery = new Map<
    string,
    DeliveryBoard["notes"][number]["lines"]
  >();
  for (const row of noteLines) {
    const product = noteProducts.get(row.productId);
    if (product === undefined) continue;
    const list = linesByDelivery.get(row.deliveryId) ?? [];
    list.push({
      productName: product.name,
      productFullName: product.fullName,
      unit: bomUnits(product.productGroup).per,
      quantity: formatMicrosQuantity(Number(row.quantityMicros)),
      unitPrice: Number(row.unitPrice),
    });
    linesByDelivery.set(row.deliveryId, list);
  }
  return {
    candidates,
    notes: noteRows.map((note) => ({
      id: note.id,
      code: note.code,
      salesOrderId: note.salesOrderId,
      orderCode: note.orderCode,
      customerName: note.customerName ?? "",
      customerFullName:
        note.customerFullName === null || note.customerFullName.trim() === ""
          ? null
          : note.customerFullName.trim(),
      state: note.state as DeliveryBoard["notes"][number]["state"],
      photoKey: note.photoKey,
      postedBy: note.postedBy,
      postedAt:
        note.postedAt === null
          ? null
          : new Date(Number(note.postedAt) * 1000).toISOString(),
      createdAt: new Date(Number(note.createdAt) * 1000).toISOString(),
      lines: linesByDelivery.get(note.id) ?? [],
    })),
  };
}

function legacyBlocker(
  view: Pick<
    OrderView,
    "id" | "paymentMode" | "orderPaid" | "amountToCollect" | "lines"
  >,
  lines: readonly { lineId: string }[],
  silkOutstandingByOrder: Map<string, number>,
  accessoryDoneByLine: Map<string, boolean>,
  productionByLine: Map<string, { openWorkOrders: number }>,
) {
  const paymentRefusal = deliveryPaymentRefusal({
    paymentMode: view.paymentMode,
    paidMicros: view.orderPaid,
    amountToCollectMicros: view.amountToCollect,
  });
  if (paymentRefusal !== null) return paymentRefusal;
  const anyOpen = view.lines.some(
    (line) => (productionByLine.get(line.id)?.openWorkOrders ?? 0) > 0,
  );
  if (
    deliveryWorkOrderRefusal({
      paymentMode: view.paymentMode,
      openWorkOrders: anyOpen ? 1 : 0,
    }) !== null
  ) {
    return "work_order_open" as const;
  }
  if (view.paymentMode === "credit") {
    const pending = lines.filter(
      (line) => accessoryDoneByLine.get(line.lineId) === false,
    );
    if (pending.length > 0 && pending.length === lines.length)
      return "accessories_pending" as const;
  } else if (
    deliveryWaitingForAccessories({
      paymentMode: view.paymentMode,
      accessoryDone: view.lines.every(
        (line) => accessoryDoneByLine.get(line.id) ?? true,
      ),
    })
  ) {
    return "accessories_pending" as const;
  }
  return silkDeliveryRefusal(silkOutstandingByOrder.get(view.id) ?? 0);
}

beforeEach(() => {
  ({ db, env } = freshDatabase("v3-delivery-board-scope-"));
  seed();
});

describe("delivery board dedicated sale-order reads", () => {
  it("keeps candidates and notes value-identical to the legacy view path with fewer D1 reads", async () => {
    const legacyTracked = trackQueries(env);
    const legacy = await legacyBoard(legacyTracked.env);
    const boardTracked = trackQueries(env);
    const board = await readDeliveryBoard(boardTracked.env);

    expect(board).toEqual(legacy);
    expect(board.candidates.map((entry) => entry.orderCode)).toEqual([
      "DH-00003",
      "DH-00002",
    ]);
    expect(
      board.candidates
        .find((entry) => entry.orderId === SALE_PREPAID)
        ?.lines.map((line) => [line.lineId, line.deliverable]),
    ).toEqual([
      [LINE_S1, "400"],
      [LINE_S2, "200"],
    ]);
    expect(
      board.candidates.find((entry) => entry.orderId === SALE_CREDIT),
    ).toMatchObject({
      blocked: "accessories_pending",
      lines: [{ lineId: LINE_S3, deliverable: "250" }],
    });
    expect(board.notes.map((note) => note.code)).toEqual(["PX-00001"]);

    const legacyStatements = legacyTracked.log.executedQueries.length;
    const boardStatements = boardTracked.log.executedQueries.length;
    const legacyRows = legacyTracked.log.executedQueries.reduce(
      (sum, query) => sum + query.rowsRead,
      0,
    );
    const boardRows = boardTracked.log.executedQueries.reduce(
      (sum, query) => sum + query.rowsRead,
      0,
    );
    expect(boardTracked.log.batches).toHaveLength(1);
    expect(boardTracked.log.batches[0]?.sqls).toHaveLength(10);
    expect(boardTracked.log.roundTrips).toBeLessThan(
      legacyTracked.log.roundTrips,
    );
    expect(boardStatements).toBeLessThan(legacyStatements);
    expect(boardRows).toBeLessThan(legacyRows);

    const orderBatchSql = boardTracked.log.batches[0]?.sqls[0] ?? "";
    expect(orderBatchSql).toMatch(/where o\.state = 'sale'/i);
    expect(
      boardTracked.log.executedQueries.find((query) =>
        /^select o\.\*,.*from sales_order o/i.test(query.sql),
      )?.rowsRead,
    ).toBe(2);
    expect(
      boardTracked.log.executedQueries.find((query) =>
        /^select \* from sales_order_line\b/i.test(query.sql),
      )?.rowsRead,
    ).toBe(3);
    for (const sql of boardTracked.log.batches[0]?.sqls.slice(0, 10) ?? []) {
      expect(sql).toContain("'sale'");
    }
  });
});
