import type { SupplierAllocation } from "../../cash/public.ts";
import {
  catalogReadStatements,
  catalogSnapshotFromStatements,
  externalName,
  shortName,
  type CatalogMaterial,
  type CatalogPartner,
  type CatalogProduct,
} from "../../catalog/public.ts";
import {
  HISTORY_PERIODS,
  periodSeconds,
  resultRows,
  type Env,
} from "../../platform/public.ts";
import {
  listOrderViews,
  orderSummary,
  type OrderPurchaseHeader,
  type OrderView,
} from "../../sales/public.ts";
import {
  ACTIVE_PRINT_JOB_STATES,
  ACTIVE_PURCHASE_STATES,
  availableFilmStockFromStatement,
  availableFilmStockStatement,
  lineAmount,
  printJobReadStatements,
  printJobRecordsFromStatements,
  purchaseOrderReadStatements,
  purchaseOrderRecordsFromStatements,
  toQuantity,
  type AvailableFilmStock,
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

type MaterialRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  material_group: CatalogMaterial["group"];
  material_unit: CatalogMaterial["unit"];
  width_mm: number | null;
  thickness_mic: number | null;
  is_offcut: number;
  kind: string | null;
  status: string;
};

type PartnerRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  tax_code: string | null;
  contact_phone: string | null;
  shipping_address: string | null;
  is_customer: number;
  is_supplier: number;
  payment_mode: CatalogPartner["paymentMode"] | null;
  supplier_kind: CatalogPartner["supplierKind"];
  salesperson_id: string | null;
  brands_json: string;
  status: string;
};

type SupplierAllocationRow = {
  voucherId: string;
  state: SupplierAllocation["state"];
  referenceType: SupplierAllocation["referenceType"];
  referenceId: string;
  allocatedAmount: number;
};

type ComponentRow = {
  product_id: string;
  material_id: string;
  quantity_micros: number;
};

const MATERIAL_COLUMNS =
  "id, code, name, full_name, material_group, material_unit, width_mm, thickness_mic, is_offcut, kind, status";

const PARTNER_COLUMNS =
  "id, code, name, full_name, tax_code, contact_phone, shipping_address, is_customer, is_supplier, payment_mode, supplier_kind, " +
  "salesperson_id, brands_json, status";

const SUPPLIER_ALLOCATIONS_SQL =
  "select cv.id as voucherId, cv.state as state, cvl.reference_type as referenceType, " +
  "cvl.reference_id as referenceId, cvl.allocated_amount as allocatedAmount " +
  "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
  "where cv.kind = 'pay' and cv.category = 'supplier_payment' and cv.state in ('draft', 'unapproved', 'posted') " +
  "and cvl.reference_type in ('purchase_order', 'print_job')";

function parseBrandsJson(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((brand): brand is string => typeof brand === "string")
      : [];
  } catch (error) {
    throw new Error(`a partner brands column is not JSON: ${value}`, {
      cause: error,
    });
  }
}

function materialOf(row: MaterialRow): CatalogMaterial {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    group: row.material_group,
    unit: row.material_unit,
    widthMm: row.width_mm,
    thicknessMic: row.thickness_mic,
    isOffcut: row.is_offcut === 1,
    kind: row.kind,
    active: row.status === "active",
  };
}

function partnerOf(row: PartnerRow): CatalogPartner {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    taxCode: row.tax_code,
    contactPhone: row.contact_phone,
    shippingAddress: row.shipping_address,
    paymentMode: row.payment_mode ?? "prepaid",
    salespersonId: row.salesperson_id,
    brands: parseBrandsJson(row.brands_json),
    isCustomer: row.is_customer === 1,
    isSupplier: row.is_supplier === 1,
    supplierKind: row.supplier_kind,
    active: row.status === "active",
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
  availableFilmStock: AvailableFilmStock[];
  lineDesignKeys: Map<string, string>;
  context: ViewContext;
  sentBySalesLine: Map<string, number>;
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
  const purchaseOrdersRead = purchaseOrderReadStatements(env);
  const printJobsRead = printJobReadStatements(env);
  const catalog = catalogReadStatements(env);
  const components = env.DB.prepare(
    "select product_id, material_id, quantity_micros from product_component order by created_at, id",
  );
  const [results, orders] = await Promise.all([
    env.DB.batch([
      purchaseOrdersRead.orders,
      purchaseOrdersRead.lines,
      purchaseOrdersRead.receipts,
      purchaseOrdersRead.receiptLines,
      printJobsRead.jobs,
      printJobsRead.lines,
      catalog.products,
      components,
      env.DB.prepare(`select ${MATERIAL_COLUMNS} from material order by code`),
      env.DB.prepare(`select ${PARTNER_COLUMNS} from partner order by code`),
      env.DB.prepare(SUPPLIER_ALLOCATIONS_SQL),
      env.DB.prepare("select id, name from employee order by name"),
      availableFilmStockStatement(env),
    ]),
    listOrderViews(env),
  ]);
  const purchaseOrders = purchaseOrderRecordsFromStatements({
    orders: results[0],
    lines: results[1],
    receipts: results[2],
    receiptLines: results[3],
  });
  const printJobs = printJobRecordsFromStatements({
    jobs: results[4],
    lines: results[5],
  });
  const snapshot = catalogSnapshotFromStatements({
    customers: undefined,
    products: results[6],
    boms: results[7],
  });
  const materials = resultRows<MaterialRow>(results[8]).map(materialOf);
  const partners = resultRows<PartnerRow>(results[9]).map(partnerOf);
  const allocations = resultRows<SupplierAllocationRow>(results[10]).map(
    (row): SupplierAllocation => ({
      ...row,
      allocatedAmount: Number(row.allocatedAmount),
    }),
  );
  const employeeNames = resultRows<{ id: string; name: string }>(results[11]);
  const availableFilmStock = results[12]
    ? availableFilmStockFromStatement(results[12])
    : [];
  const salesOrderIds = screenSalesOrderIds(purchaseOrders, printJobs);
  const salesOrderLineIds = screenSalesOrderLineIds(purchaseOrders, printJobs);
  const productIds = screenProductIds(orders, printJobs);
  const orderIdSet = new Set(salesOrderIds);
  const lineIdSet = new Set(salesOrderLineIds);
  const productIdSet = new Set(productIds);
  const products = new Map<string, CatalogProduct>();
  for (const product of snapshot.products) {
    if (productIdSet.has(product.id)) products.set(product.id, product);
  }
  const bom = new Map<
    string,
    { materialId: string; quantityMicros: number }[]
  >();
  for (const row of resultRows<ComponentRow>(results[7])) {
    if (!productIdSet.has(row.product_id)) continue;
    const lines = bom.get(row.product_id) ?? [];
    lines.push({
      materialId: row.material_id,
      quantityMicros: Number(row.quantity_micros),
    });
    bom.set(row.product_id, lines);
  }
  const orderCodes = new Map<string, string>();
  const orderCustomerIds = new Map<string, string>();
  const orderHeaders = new Map<string, OrderPurchaseHeader>();
  const lineDesignKeys = new Map<string, string>();
  for (const order of orders) {
    if (orderIdSet.has(order.id)) {
      orderCodes.set(order.id, order.code);
      orderCustomerIds.set(order.id, order.customer.id);
      orderHeaders.set(order.id, {
        id: order.id,
        brand: order.brand,
        orderType: order.orderType,
        route: order.route,
        designFileKey: order.designFileKey,
      });
    }
    for (const line of order.lines) {
      if (!lineIdSet.has(line.id)) continue;
      const key = (line.designFileKey ?? "").trim();
      if (key !== "") lineDesignKeys.set(line.id, key);
    }
  }
  const sentBySalesLine = await sentMicrosBySalesLine(env, printJobs);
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
    availableFilmStock,
    lineDesignKeys,
    context,
    sentBySalesLine,
  };
}

export function boardDataOf(
  reads: {
    orders: readonly OrderView[];
    purchaseOrders: readonly PurchaseOrderRecord[];
    printJobs: readonly PrintJobRecord[];
    materials: readonly CatalogMaterial[];
    bom: Map<string, { materialId: string; quantityMicros: number }[]>;
    products: Map<string, CatalogProduct>;
    context: ViewContext;
    sentBySalesLine: Map<string, number>;
  },
  history?: (date: Date) => boolean,
) {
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
        lines: suggestion.lines.map((line) => {
          const product = reads.products.get(line.productId);
          return {
            ...line,
            webWidthMm: product?.spec.webWidthMm ?? null,
            productGroup: product?.productGroup ?? null,
          };
        }),
      },
    ];
  });
  const active = reads.purchaseOrders.filter(
    (record) =>
      ACTIVE_PURCHASE_STATES.includes(record.state) ||
      history?.(record.createdAt) === true,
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
    .filter(
      (record) =>
        ACTIVE_PRINT_JOB_STATES.includes(record.state) ||
        history?.(record.createdAt) === true,
    )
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
      const loaded = reads ?? (await loadPurchaseScreenReads(env));
      return json(boardDataOf(loaded), 200);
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
      const bounds = periodSeconds(
        new URL(request.url).searchParams,
        HISTORY_PERIODS,
      );
      return json(
        {
          ...boardDataOf(reads, (createdAt) => {
            const seconds = createdAt.getTime() / 1000;
            return (
              bounds === null ||
              (seconds >= bounds.from && seconds < bounds.until)
            );
          }),
          ...optionsDataOf(reads),
        },
        200,
      );
    },
  );
}
