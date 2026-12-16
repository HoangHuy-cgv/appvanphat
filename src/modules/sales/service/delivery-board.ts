import {
  bomUnits,
  externalName,
  readProducts,
  shortName,
} from "../../catalog/public.ts";
import {
  paidAmountsForSaleOrdersStatement,
  parsePaidAmountsForOrders,
} from "../../cash/public.ts";
import { resultRows, type Env } from "../../platform/public.ts";
import { printOutstandingMicros } from "../../supply/public.ts";
import {
  deliveryLineFacts,
  deliveryPaymentRefusal,
  deliveryWaitingForAccessories,
  deliveryWorkOrderRefusal,
  deliverableMicros,
  parseDeliveryState,
  silkDeliveryRefusal,
  type DeliverySource,
  type DeliveryState,
} from "../model/delivery.ts";
import {
  formatMicrosQuantity,
  parseProductGroup,
  QUANTITY_MICROS_SCALE,
  type OrderView,
  type PaymentMode,
  type ProductGroup,
} from "../model/order.ts";
import { buildOrderView, type StoredLine } from "./order-view.ts";
import {
  storedLineFromRaw,
  storedOrderFromRaw,
  type RawSalesOrderLineRow,
  type RawSalesOrderRow,
} from "./orders.ts";
import {
  chargesFromResult,
  saleOrderChargesStatement,
} from "./tool-charge-read.ts";

export type DeliveryBlocker =
  | "delivery_unpaid"
  | "silk_job_pending"
  | "accessories_pending"
  | "work_order_open";

export type DeliveryUnit = "kg" | "meter" | "piece";

export type DeliveryCandidateLine = {
  lineId: string;
  productId: string;
  productName: string;
  productFullName: string | null;
  productCode: string;
  source: DeliverySource;
  unit: DeliveryUnit;
  ordered: string;
  produced: string;
  delivered: string;
  deliverable: string;
};

export type DeliveryCandidate = {
  orderId: string;
  orderCode: string;
  customerName: string;
  customerFullName?: string | null;
  paymentMode: PaymentMode;
  blocked: DeliveryBlocker | null;
  lines: DeliveryCandidateLine[];
};

export type DeliveryNoteLine = {
  productName: string;
  productFullName: string | null;
  unit: DeliveryUnit;
  quantity: string;
  unitPrice: number;
};

export type DeliveryNoteView = {
  id: string;
  code: string;
  salesOrderId: string;
  orderCode: string;
  customerName: string;
  customerFullName?: string | null;
  state: DeliveryState;
  photoKey: string | null;
  postedBy: string | null;
  postedAt: string | null;
  createdAt: string;
  lines: DeliveryNoteLine[];
};

export type DeliveryBoard = {
  candidates: DeliveryCandidate[];
  notes: DeliveryNoteView[];
};

type DeliveryNoteRow = {
  id: string;
  code: string;
  salesOrderId: string;
  state: string;
  photoKey: string | null;
  postedBy: string | null;
  postedAt: number | null;
  createdAt: number;
  orderCode: string;
  customerName: string;
  customerFullName: string | null;
};

type DeliveryNoteLineRow = {
  deliveryId: string;
  productId: string;
  quantityMicros: number;
  unitPrice: number;
};

function isoFromSeconds(value: number): string {
  return new Date(Number(value) * 1000).toISOString();
}

async function readDeliveryNotes(env: Env): Promise<DeliveryNoteView[]> {
  const result = await env.DB.prepare(
    "select d.id as id, d.code as code, d.sales_order_id as salesOrderId, d.state as state, " +
      "d.photo_key as photoKey, d.posted_by as postedBy, d.posted_at as postedAt, d.created_at as createdAt, " +
      "o.code as orderCode, p.name as customerName, p.full_name as customerFullName " +
      "from delivery d join sales_order o on o.id = d.sales_order_id " +
      "left join partner p on p.id = o.customer_id " +
      "order by d.created_at desc, d.id desc",
  ).all<DeliveryNoteRow>();
  const notes = result.results ?? [];
  if (notes.length === 0) return [];
  const marks = notes.map(() => "?").join(",");
  const lineResult = await env.DB.prepare(
    "select dl.delivery_id as deliveryId, dl.product_id as productId, " +
      "dl.quantity_micros as quantityMicros, dl.unit_price as unitPrice from delivery_line dl " +
      `where dl.delivery_id in (${marks}) order by dl.created_at asc, dl.id asc`,
  )
    .bind(...notes.map((note) => note.id))
    .all<DeliveryNoteLineRow>();
  const lineRows = lineResult.results ?? [];
  const products = await readProducts(env, [
    ...new Set(lineRows.map((line) => line.productId)),
  ]);
  const linesByDelivery = new Map<string, DeliveryNoteLine[]>();
  for (const row of lineRows) {
    const product = products.get(row.productId);
    if (product === undefined) continue;
    const lines = linesByDelivery.get(row.deliveryId) ?? [];
    lines.push({
      productName: product.name,
      productFullName: product.fullName,
      unit: bomUnits(product.productGroup).per,
      quantity: formatMicrosQuantity(Number(row.quantityMicros)),
      unitPrice: Number(row.unitPrice),
    });
    linesByDelivery.set(row.deliveryId, lines);
  }
  return notes.map((note) => ({
    id: note.id,
    code: note.code,
    salesOrderId: note.salesOrderId,
    orderCode: note.orderCode,
    customerName: note.customerName ?? "",
    customerFullName:
      note.customerFullName === null || note.customerFullName.trim() === ""
        ? null
        : note.customerFullName.trim(),
    state: parseDeliveryState(note.state),
    photoKey: note.photoKey,
    postedBy: note.postedBy,
    postedAt: note.postedAt === null ? null : isoFromSeconds(note.postedAt),
    createdAt: isoFromSeconds(note.createdAt),
    lines: linesByDelivery.get(note.id) ?? [],
  }));
}

type BoardOrderRow = RawSalesOrderRow & {
  customer_name: string | null;
  customer_full_name: string | null;
};

type BoardProductRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  product_group: string;
};

type BoardProduct = {
  code: string;
  name: string;
  fullName: string | null;
  productGroup: ProductGroup;
};

const SALE_ORDER_LINE_IDS =
  "select l.id from sales_order_line l join sales_order o on o.id = l.order_id " +
  "where o.state = 'sale'";

export async function readDeliveryBoard(env: Env): Promise<DeliveryBoard> {
  const results = await env.DB.batch([
    env.DB.prepare(
      "select o.*, p.name as customer_name, p.full_name as customer_full_name " +
        "from sales_order o left join partner p on p.id = o.customer_id and p.is_customer = 1 " +
        "where o.state = 'sale' order by o.code desc",
    ),
    env.DB.prepare(
      `select * from sales_order_line where order_id in (select id from sales_order where state = 'sale') order by rowid`,
    ),
    env.DB.prepare(
      "select l.sales_order_line_id as lineId, l.produced_micros as producedMicros, " +
        "l.open_work_orders as openWorkOrders from sales_line_ledger l " +
        `where l.sales_order_line_id in (${SALE_ORDER_LINE_IDS})`,
    ),
    env.DB.prepare(
      "select dl.sales_order_line_id as lineId, coalesce(sum(dl.quantity_micros), 0) as delivered " +
        "from delivery_line dl join delivery d on d.id = dl.delivery_id " +
        "where d.state = 'delivery_done' and d.is_return = 0 " +
        `and dl.sales_order_line_id in (${SALE_ORDER_LINE_IDS}) ` +
        "group by dl.sales_order_line_id",
    ),
    saleOrderChargesStatement(env),
    paidAmountsForSaleOrdersStatement(env),
    env.DB.prepare(
      "select id, code, name, full_name, product_group from product " +
        `where id in (select product_id from sales_order_line where id in (${SALE_ORDER_LINE_IDS}))`,
    ),
    env.DB.prepare(
      "select pl.sales_order_id as orderId, pl.sales_order_line_id as lineId, " +
        "coalesce(sum(pl.returned_micros), 0) as returned " +
        "from print_job_line pl join print_job pj on pj.id = pl.print_job_id " +
        "where pj.state <> 'cancel' and pl.sales_order_id in " +
        "(select id from sales_order where state = 'sale') group by pl.sales_order_line_id",
    ),
    env.DB.prepare(
      "select pl.sales_order_id as orderId, pl.sent_micros as sentMicros, " +
        "pl.returned_micros as returnedMicros, pl.damaged_micros as damagedMicros " +
        "from print_job_line pl join print_job pj on pj.id = pl.print_job_id " +
        "where pj.state <> 'cancel' and pl.sales_order_id in " +
        "(select id from sales_order where state = 'sale')",
    ),
    env.DB.prepare(
      "select wo.sales_order_line_id as lineId, wos.done_at as doneAt " +
        "from work_order wo join work_order_stage wos on wos.work_order_id = wo.id " +
        `where wo.sales_order_line_id in (${SALE_ORDER_LINE_IDS}) ` +
        "and wo.state <> 'cancel' and wos.stage = 'accessories'",
    ),
  ]);
  const orderRows = resultRows<BoardOrderRow>(results[0]);
  const lineRows = resultRows<RawSalesOrderLineRow>(results[1]);
  const production = new Map(
    resultRows<{
      lineId: string;
      producedMicros: number;
      openWorkOrders: number;
    }>(results[2]).map((row) => [
      row.lineId,
      {
        producedMicros: Number(row.producedMicros),
        openWorkOrders: Number(row.openWorkOrders),
      },
    ]),
  );
  const delivered = new Map(
    resultRows<{ lineId: string; delivered: number }>(results[3]).map((row) => [
      row.lineId,
      Number(row.delivered),
    ]),
  );
  const chargesByOrder = chargesFromResult(results[4]);
  const paidByOrder = parsePaidAmountsForOrders(results[5]);
  const products = new Map<string, BoardProduct>();
  for (const row of resultRows<BoardProductRow>(results[6])) {
    products.set(row.id, {
      code: row.code,
      name: shortName(row.name, row.full_name),
      fullName: externalName(row.full_name, "") || null,
      productGroup: parseProductGroup(row.product_group),
    });
  }
  const silkReturnedByOrder = new Map<string, Map<string, number>>();
  for (const row of resultRows<{
    orderId: string;
    lineId: string;
    returned: number;
  }>(results[7])) {
    let lines = silkReturnedByOrder.get(row.orderId);
    if (lines === undefined) {
      lines = new Map<string, number>();
      silkReturnedByOrder.set(row.orderId, lines);
    }
    lines.set(row.lineId, Number(row.returned));
  }
  const silkOutstandingByOrder = new Map<string, number>();
  for (const row of resultRows<{
    orderId: string;
    sentMicros: number;
    returnedMicros: number;
    damagedMicros: number;
  }>(results[8])) {
    silkOutstandingByOrder.set(
      row.orderId,
      (silkOutstandingByOrder.get(row.orderId) ?? 0) +
        printOutstandingMicros({
          sentMicros: Number(row.sentMicros),
          returnedMicros: Number(row.returnedMicros),
          damagedMicros: Number(row.damagedMicros),
        }),
    );
  }
  const accessoryDoneByLine = new Map<string, boolean>();
  for (const row of lineRows) accessoryDoneByLine.set(row.id, true);
  for (const row of resultRows<{ lineId: string; doneAt: number | null }>(
    results[9],
  )) {
    if (row.doneAt === null) accessoryDoneByLine.set(row.lineId, false);
  }
  const linesByOrder = new Map<string, StoredLine[]>();
  for (const row of lineRows) {
    const list = linesByOrder.get(row.order_id) ?? [];
    list.push(storedLineFromRaw(row));
    linesByOrder.set(row.order_id, list);
  }
  const productCodes = new Map<string, string>();
  const productFullNames = new Map<string, string | null>();
  const productNames = new Map<string, string>();
  for (const [id, product] of products) {
    productCodes.set(id, product.code);
    productFullNames.set(id, product.fullName);
    productNames.set(id, product.name);
  }
  const views = orderRows.map((row) => {
    const order = storedOrderFromRaw(row, []);
    const customerName =
      row.customer_name === null
        ? ""
        : shortName(row.customer_name, row.customer_full_name);
    return buildOrderView(
      order,
      {
        id: order.customerId,
        code: "",
        name: customerName,
        fullName: externalName(row.customer_full_name, "") || null,
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      null,
      linesByOrder.get(order.id) ?? [],
      productCodes,
      {
        orderPaid: paidByOrder.get(order.id) ?? 0,
        hasPendingPlateFee: false,
        production,
        delivered,
        toolCharges: chargesByOrder.get(order.id) ?? [],
        productFullNames,
        productNames,
      },
    );
  });
  const candidates: DeliveryCandidate[] = [];
  for (const view of views) {
    const silkReturned =
      silkReturnedByOrder.get(view.id) ?? new Map<string, number>();
    const lines: DeliveryCandidateLine[] = [];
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
    const blocked = blockerForSaleView(
      view,
      lines,
      silkOutstandingByOrder,
      accessoryDoneByLine,
      production,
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
  return { candidates, notes: await readDeliveryNotes(env) };
}

function blockerForSaleView(
  view: Pick<
    OrderView,
    "id" | "paymentMode" | "orderPaid" | "amountToCollect" | "lines"
  >,
  lines: readonly { lineId: string }[],
  silkOutstandingByOrder: Map<string, number>,
  accessoryDoneByLine: Map<string, boolean>,
  productionByLine: Map<string, { openWorkOrders: number }>,
): DeliveryBlocker | null {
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
    return "work_order_open";
  }
  if (view.paymentMode === "credit") {
    const pending = lines.filter(
      (line) => accessoryDoneByLine.get(line.lineId) === false,
    );
    if (pending.length > 0 && pending.length === lines.length) {
      return "accessories_pending";
    }
  } else if (
    deliveryWaitingForAccessories({
      paymentMode: view.paymentMode,
      accessoryDone: view.lines.every(
        (line) => accessoryDoneByLine.get(line.id) ?? true,
      ),
    })
  ) {
    return "accessories_pending";
  }
  return silkDeliveryRefusal(silkOutstandingByOrder.get(view.id) ?? 0);
}
