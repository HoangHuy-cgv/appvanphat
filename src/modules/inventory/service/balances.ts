import { MICROS, type Env } from "../../platform/public.ts";
import {
  listPurchaseOrderRecords,
  member,
  readStockAverageCosts,
  readStockPeriodTotals,
  toQuantity,
  type PurchaseOrderRecord,
  type StockAverageCost,
  type StockPeriodTotal,
} from "../../supply/public.ts";
import {
  INVENTORY_PERIODS,
  STOCK_GROUPS,
  InventoryError,
  averageCost,
  closingValue,
  formatItemId,
  groupMatchesFilter,
  matchesStockSearch,
  periodWindow,
  sortStockRows,
  stockStatus,
  type InventoryPeriod,
  type StockGroup,
} from "../model/inventory.ts";
import { identityOf, loadItemCatalog, type ItemCatalog } from "./items.ts";
import { json, withSession } from "./session.ts";
import { readMinStocks } from "./thresholds.ts";

type IncomingKey = string;

function stockKey(
  materialId: string | null,
  productId: string | null,
  warehouse: string,
): string {
  return `${materialId ?? ""}|${productId ?? ""}|${warehouse}`;
}

function incomingOf(
  orders: readonly PurchaseOrderRecord[],
): Map<IncomingKey, number> {
  const incoming = new Map<IncomingKey, number>();
  for (const order of orders) {
    if (order.state !== "ordered" && order.state !== "partial_receipt")
      continue;
    for (const line of order.lines) {
      const remaining = Math.max(
        0,
        line.orderedMicros - line.netReceivedMicros,
      );
      if (remaining === 0) continue;
      const materialId = line.kind === "pouch" ? null : line.materialId;
      const productId =
        line.kind === "plain_film" || line.kind === "accessory"
          ? null
          : line.productId;
      const key = stockKey(materialId, productId, order.unit);
      incoming.set(key, (incoming.get(key) ?? 0) + remaining);
    }
  }
  return incoming;
}

function costOf(
  costs: readonly StockAverageCost[],
): Map<IncomingKey, number | null> {
  const prices = new Map<IncomingKey, number | null>();
  for (const cost of costs) {
    prices.set(
      stockKey(cost.materialId, cost.productId, cost.warehouse),
      averageCost(cost.costMicros, cost.quantityMicros),
    );
  }
  return prices;
}

export type BalanceReads = {
  totals: StockPeriodTotal[];
  costs: StockAverageCost[];
  orders: PurchaseOrderRecord[];
  catalog: ItemCatalog;
  thresholds: Map<string, number>;
  period: InventoryPeriod;
  from: Date | null;
  to: Date;
};

export async function loadBalanceReads(
  env: Env,
  period: InventoryPeriod,
  now: Date = new Date(),
  catalog?: ItemCatalog,
): Promise<BalanceReads> {
  const window = periodWindow(period, now);
  const fromSeconds =
    window.from === null ? 0 : Math.floor(window.from.getTime() / 1000);
  const toSeconds = Math.floor(window.to.getTime() / 1000) + 1;
  const [totals, costs, orders, loadedCatalog, thresholds] = await Promise.all([
    readStockPeriodTotals(env, fromSeconds, toSeconds),
    readStockAverageCosts(env),
    listPurchaseOrderRecords(env),
    catalog ?? loadItemCatalog(env),
    readMinStocks(env),
  ]);
  return {
    totals,
    costs,
    orders,
    catalog: loadedCatalog,
    thresholds,
    period,
    from: window.from,
    to: window.to,
  };
}

export type BalanceQuery = {
  group: StockGroup | null;
  search: string;
};

export function balanceDataOf(reads: BalanceReads, query: BalanceQuery) {
  const { totals, costs, orders, catalog, thresholds } = reads;
  const { group, search } = query;
  const incoming = incomingOf(orders);
  const prices = costOf(costs);

  const rows = totals.map((total: StockPeriodTotal) => {
    const key = stockKey(total.materialId, total.productId, total.warehouse);
    const identity = identityOf(
      catalog,
      total.materialId,
      total.productId,
      total.warehouse,
      total.unit,
    );
    const closingMicros =
      total.openingMicros + total.inMicros - total.outMicros;
    const unitPrice = prices.get(key) ?? null;
    const minStock =
      thresholds.get(
        `${formatItemId(total.materialId, total.productId)}|${total.warehouse}`,
      ) ?? null;
    const material =
      total.productId === null && total.materialId !== null
        ? catalog.materials.get(total.materialId)
        : undefined;
    return {
      id: formatItemId(total.materialId, total.productId),
      materialId: total.materialId,
      productId: total.productId,
      warehouse: total.warehouse,
      widthMm: material?.widthMm ?? null,
      thicknessMic: material?.thicknessMic ?? null,
      isOffcut: material?.isOffcut ?? false,
      active: material?.active ?? true,
      name:
        identity.name === ""
          ? formatItemId(total.materialId, total.productId)
          : identity.name,
      fullName:
        identity.fullName === ""
          ? formatItemId(total.materialId, total.productId)
          : identity.fullName,
      code: identity.code,
      group: identity.group,
      unit: identity.unit,
      openingQuantity: toQuantity(total.openingMicros),
      inQuantity: toQuantity(total.inMicros),
      outQuantity: toQuantity(total.outMicros),
      closingQuantity: toQuantity(closingMicros),
      incomingQuantity: toQuantity(incoming.get(key) ?? 0),
      unitPrice,
      closingValue: closingValue(closingMicros, unitPrice, MICROS),
      status: stockStatus(
        closingMicros,
        minStock === null ? null : minStock * MICROS,
      ),
      minStock,
    };
  });

  const known = new Set(
    rows.map((row) => stockKey(row.materialId, row.productId, row.warehouse)),
  );
  const pending = [...incoming.entries()]
    .filter(([key, micros]) => micros !== 0 && !known.has(key))
    .map(([key, micros]) => {
      const [materialPart = "", productPart = "", warehouse] = key.split("|");
      const materialId = materialPart === "" ? null : materialPart;
      const productId = productPart === "" ? null : productPart;
      if (warehouse === undefined) return null;
      const identity = identityOf(
        catalog,
        materialId,
        productId,
        warehouse,
        null,
      );
      const id = formatItemId(materialId, productId);
      const minStock = thresholds.get(`${id}|${warehouse}`) ?? null;
      const material =
        productId === null && materialId !== null
          ? catalog.materials.get(materialId)
          : undefined;
      return {
        id,
        materialId,
        productId,
        warehouse,
        widthMm: material?.widthMm ?? null,
        thicknessMic: material?.thicknessMic ?? null,
        isOffcut: material?.isOffcut ?? false,
        active: material?.active ?? true,
        name: identity.name === "" ? id : identity.name,
        fullName: identity.fullName === "" ? id : identity.fullName,
        code: identity.code,
        group: identity.group,
        unit: identity.unit,
        openingQuantity: 0,
        inQuantity: 0,
        outQuantity: 0,
        closingQuantity: 0,
        incomingQuantity: toQuantity(micros),
        unitPrice: null,
        closingValue: null,
        status: "out_of_stock" as const,
        minStock,
      };
    })
    .filter((row) => row !== null);

  const filtered = [...rows, ...pending]
    .filter((row) => group === null || groupMatchesFilter(row.group, group))
    .filter((row) => matchesStockSearch(row, search));
  const ordered = sortStockRows(filtered).map(
    ({ code: _code, materialId: _material, productId: _product, ...row }) =>
      row,
  );

  return {
    period: reads.period,
    from: reads.from === null ? null : reads.from.toISOString(),
    to: reads.to.toISOString(),
    rows: ordered,
  };
}

export async function stockBalance(
  env: Env,
  request: Request,
  reads?: BalanceReads,
): Promise<Response> {
  return withSession(env, request, { screen: true }, async () => {
    const url = new URL(request.url);
    const periodParam = url.searchParams.get("period");
    const period: InventoryPeriod = member(INVENTORY_PERIODS, periodParam)
      ? periodParam
      : "month";
    const groupParam = url.searchParams.get("group");
    if (groupParam === "material") {
      throw new InventoryError(
        "invalid_group",
        "group=material was removed; use printed_film, plain_film, supplies, pouch_ngcs, scrap, or blowing_machine",
      );
    }
    const group: StockGroup | null = member(STOCK_GROUPS, groupParam)
      ? groupParam
      : null;
    const search = (url.searchParams.get("search") ?? "")
      .trim()
      .toLocaleLowerCase("vi");
    const loaded = reads ?? (await loadBalanceReads(env, period));
    return json(balanceDataOf(loaded, { group, search }), 200);
  });
}
