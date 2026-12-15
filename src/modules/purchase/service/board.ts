import { listEmployeeNames } from "../../access/public.ts";
import {
  listSupplierAllocations,
  type SupplierAllocation,
} from "../../cash/public.ts";
import {
  listMaterials,
  listPartners,
  readBomLines,
  readProducts,
  type CatalogMaterial,
  type CatalogPartner,
  type CatalogProduct,
} from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import {
  listOrderViews,
  orderSummary,
  readOrderCodes,
  readOrderCustomerIds,
  readOrderLineDesignKeys,
  readOrderPurchaseHeaders,
  type OrderPurchaseHeader,
  type OrderView,
} from "../../sales/public.ts";
import {
  ACTIVE_PRINT_JOB_STATES,
  ACTIVE_PURCHASE_STATES,
  lineAmount,
  listPrintJobRecords,
  listPurchaseOrderRecords,
  toQuantity,
  type PrintJobRecord,
  type PurchaseOrderRecord,
} from "../../supply/public.ts";
import { suggestLines } from "./suggest.ts";
import {
  isSilkLine,
  printUnitOf,
  sentMicrosBySalesLine,
} from "./print-jobs.ts";
import { optionsDataOf } from "./orders.ts";
import { json, withSession } from "./session.ts";
import {
  buildViewContext,
  loadViewContext,
  printJobView,
  purchaseOrderView,
  type ViewContext,
} from "./views.ts";

function orderHead(order: OrderView) {
  return {
    id: order.id,
    code: order.code,
    createdAt: order.createdAt,
    customer: order.customer,
    brand: order.brand,
    orderType: order.orderType,
    route: order.route,
    designFileKey: order.designFileKey,
    summary: orderSummary(order),
  };
}

export type PurchaseScreenReads = {
  orders: OrderView[];
  purchaseOrders: PurchaseOrderRecord[];
  printJobs: PrintJobRecord[];
  materials: CatalogMaterial[];
  partners: CatalogPartner[];
  bom: Map<string, { materialId: string; quantityMicros: number }[]>;
  products: Map<string, CatalogProduct>;
  allocations: SupplierAllocation[];
  orderCodes: Map<string, string>;
  orderCustomerIds: Map<string, string>;
  orderHeaders: Map<string, OrderPurchaseHeader>;
  employeeNames: { id: string; name: string }[];
  lineDesignKeys: Map<string, string>;
  context: ViewContext;
};

/** Union of product ids the board needs: confirmed order lines plus print-job lines. */
export function screenProductIds(
  orders: readonly OrderView[],
  printJobs: readonly PrintJobRecord[],
): string[] {
  const confirmed = orders.filter((order) => order.state === "sale");
  return [
    ...new Set([
      ...confirmed.flatMap((order) =>
        order.lines.map((line) => line.productId),
      ),
      ...printJobs.flatMap((record) =>
        record.lines.map((line) => line.productId),
      ),
    ]),
  ];
}

function screenSalesOrderIds(
  purchaseOrders: readonly PurchaseOrderRecord[],
  printJobs: readonly PrintJobRecord[],
): string[] {
  return [
    ...new Set([
      ...purchaseOrders.flatMap((record) =>
        record.salesOrderId === null ? [] : [record.salesOrderId],
      ),
      ...printJobs.flatMap((record) =>
        record.lines.map((line) => line.salesOrderId),
      ),
    ]),
  ];
}

function screenSalesOrderLineIds(
  purchaseOrders: readonly PurchaseOrderRecord[],
  printJobs: readonly PrintJobRecord[],
): string[] {
  return [
    ...new Set([
      ...purchaseOrders.flatMap((record) =>
        record.lines.flatMap((line) =>
          line.salesOrderLineId === null ? [] : [line.salesOrderLineId],
        ),
      ),
      ...printJobs.flatMap((record) =>
        record.lines.map((line) => line.salesOrderLineId),
      ),
    ]),
  ];
}

export async function loadPurchaseScreenReads(
  env: Env,
): Promise<PurchaseScreenReads> {
  const [orders, purchaseOrders, printJobs, materials, partners] =
    await Promise.all([
      listOrderViews(env),
      listPurchaseOrderRecords(env),
      listPrintJobRecords(env),
      listMaterials(env),
      listPartners(env),
    ]);
  const salesOrderIds = screenSalesOrderIds(purchaseOrders, printJobs);
  const salesOrderLineIds = screenSalesOrderLineIds(purchaseOrders, printJobs);
  const productIds = screenProductIds(orders, printJobs);
  const [
    bom,
    products,
    allocations,
    orderCodes,
    orderCustomerIds,
    orderHeaders,
    employeeNames,
    lineDesignKeys,
  ] = await Promise.all([
    readBomLines(env, productIds),
    readProducts(env, productIds),
    listSupplierAllocations(env),
    readOrderCodes(env, salesOrderIds),
    readOrderCustomerIds(env, salesOrderIds),
    readOrderPurchaseHeaders(env, salesOrderIds),
    listEmployeeNames(env),
    readOrderLineDesignKeys(env, salesOrderLineIds),
  ]);
  const context = buildViewContext({
    partners,
    allocations,
    orderCodes,
    orderCustomerIds,
    products,
    materials,
    orderHeaders,
    employeeNames,
    lineDesignKeys,
  });
  return {
    orders,
    purchaseOrders,
    printJobs,
    materials,
    partners,
    bom,
    products,
    allocations,
    orderCodes,
    orderCustomerIds,
    orderHeaders,
    employeeNames,
    lineDesignKeys,
    context,
  };
}

export function boardDataOf(reads: {
  orders: readonly OrderView[];
  purchaseOrders: readonly PurchaseOrderRecord[];
  printJobs: readonly PrintJobRecord[];
  materials: readonly CatalogMaterial[];
  bom: Map<string, { materialId: string; quantityMicros: number }[]>;
  products: Map<string, CatalogProduct>;
  context: ViewContext;
  sentBySalesLine: Map<string, number>;
}) {
  const confirmed = reads.orders.filter((order) => order.state === "sale");
  const materialById = new Map(
    reads.materials.map((material) => [material.id, material]),
  );
  const purchased = new Set(
    reads.purchaseOrders.flatMap((record) =>
      record.state !== "cancel" && record.salesOrderId !== null
        ? [record.salesOrderId]
        : [],
    ),
  );
  const needs = confirmed.flatMap((order) => {
    if (purchased.has(order.id)) return [];
    const suggestion = suggestLines(order.lines, reads.bom, materialById);
    if (suggestion.blockedBy === null && suggestion.lines.length === 0)
      return [];
    return [
      {
        kind: "need" as const,
        createdAt: order.createdAt,
        salesOrder: orderHead(order),
        blockedBy: suggestion.blockedBy,
        lines: suggestion.lines,
      },
    ];
  });
  const active = reads.purchaseOrders.filter((record) =>
    ACTIVE_PURCHASE_STATES.includes(record.state),
  );
  const orderPurchases = active
    .filter((record) => record.origin === "order")
    .map((record) => ({
      kind: "purchase_order" as const,
      createdAt: record.createdAt.toISOString(),
      order: purchaseOrderView(record, reads.context),
    }));
  const stockOrders = active
    .filter((record) => record.origin === "stock")
    .map((record) => purchaseOrderView(record, reads.context));

  const sent = reads.sentBySalesLine;
  const silkLines = confirmed.flatMap((order) =>
    order.lines.flatMap((line) => {
      if (!isSilkLine(line)) return [];
      const remaining = line.quantityMicros - (sent.get(line.id) ?? 0);
      if (remaining <= 0) return [];
      const unitPrice =
        line.productGroup === "tui_ngcs"
          ? (reads.products.get(line.productId)?.silkPrintPrice ?? null)
          : null;
      return [
        {
          kind: "order_line" as const,
          createdAt: order.createdAt,
          salesOrder: orderHead(order),
          salesOrderLineId: line.id,
          productId: line.productId,
          productName: line.productName,
          productFullName: line.productFullName,
          productGroup: line.productGroup,
          unit: printUnitOf(line),
          quantity: toQuantity(remaining),
          unitPrice,
          lineAmount:
            unitPrice === null ? null : lineAmount(remaining, unitPrice),
        },
      ];
    }),
  );
  const silkJobs = reads.printJobs
    .filter((record) => ACTIVE_PRINT_JOB_STATES.includes(record.state))
    .map((record) => ({
      kind: "print_job" as const,
      createdAt: record.createdAt.toISOString(),
      printJob: printJobView(record, reads.context),
    }));

  const newestFirst = <T extends { createdAt: string }>(rows: T[]): T[] =>
    rows.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  return {
    orderQueue: newestFirst([...needs, ...orderPurchases]),
    silkOrders: newestFirst([...silkLines, ...silkJobs]),
    stockOrders,
  };
}

export function purchaseBoard(
  env: Env,
  request: Request,
  reads?: PurchaseScreenReads,
): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "see_supplier_prices_and_payables" },
    async () => {
      if (reads !== undefined) {
        return json(
          boardDataOf({
            ...reads,
            sentBySalesLine: await sentMicrosBySalesLine(env, reads.printJobs),
          }),
          200,
        );
      }
      const [orders, purchaseOrders, printJobs, materials] = await Promise.all([
        listOrderViews(env),
        listPurchaseOrderRecords(env),
        listPrintJobRecords(env),
        listMaterials(env),
      ]);
      const confirmed = orders.filter((order) => order.state === "sale");
      const productIds = [
        ...new Set(
          confirmed.flatMap((order) =>
            order.lines.map((line) => line.productId),
          ),
        ),
      ];
      const [bom, products] = await Promise.all([
        readBomLines(env, productIds),
        readProducts(env, productIds),
      ]);
      const context = await loadViewContext(
        env,
        [
          ...purchaseOrders.flatMap((record) =>
            record.salesOrderId === null ? [] : [record.salesOrderId],
          ),
          ...printJobs.flatMap((record) =>
            record.lines.map((line) => line.salesOrderId),
          ),
        ],
        printJobs.flatMap((record) =>
          record.lines.map((line) => line.productId),
        ),
        [
          ...purchaseOrders.flatMap((record) =>
            record.lines.flatMap((line) =>
              line.salesOrderLineId === null ? [] : [line.salesOrderLineId],
            ),
          ),
          ...printJobs.flatMap((record) =>
            record.lines.map((line) => line.salesOrderLineId),
          ),
        ],
      );
      const sent = await sentMicrosBySalesLine(env, printJobs);
      return json(
        boardDataOf({
          orders,
          purchaseOrders,
          printJobs,
          materials,
          bom,
          products,
          context,
          sentBySalesLine: sent,
        }),
        200,
      );
    },
  );
}

export function purchaseScreen(env: Env, request: Request): Promise<Response> {
  return withSession(
    env,
    request,
    { screen: true, action: "see_supplier_prices_and_payables" },
    async () => {
      const reads = await loadPurchaseScreenReads(env);
      return json(
        {
          ...boardDataOf({
            ...reads,
            sentBySalesLine: await sentMicrosBySalesLine(env, reads.printJobs),
          }),
          ...optionsDataOf(reads),
        },
        200,
      );
    },
  );
}
