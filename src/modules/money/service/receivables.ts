import {
  hoChiMinhMonth,
  ictDaysSince,
  type BlowingInternalDebtSeller,
  type ReceivablePartner,
} from "../../cash/public.ts";
import {
  listFilmSaleAllocations,
  listFilmSaleRecords,
  parseFilmBuyer,
  postedFilmSalePaid,
  type BlowingReceivablePartner,
  type FilmSaleAllocation,
  type FilmSaleRow,
} from "../../cash/public.ts";
import { listPartners, type CatalogPartner } from "../../catalog/public.ts";
import {
  listOrderViews,
  orderSummary,
  type OrderView,
} from "../../sales/public.ts";
import type { Env } from "../../platform/public.ts";
import type { BoardReads } from "./board-reads.ts";

type ReceivableBoard = {
  total: number;
  partners: ReceivablePartner[];
};

function roleOf(partner: CatalogPartner): ReceivablePartner["role"] {
  if (partner.isCustomer && partner.isSupplier) return "both";
  if (partner.isSupplier) return "supplier";
  return "customer";
}

export function groupReceivables(
  orders: readonly OrderView[],
  partners: readonly CatalogPartner[],
  today: Date,
): ReceivableBoard {
  const byId = new Map(partners.map((partner) => [partner.id, partner]));
  const grouped = new Map<string, ReceivablePartner>();

  for (const order of orders) {
    if (order.state !== "sale") continue;
    if (order.orderReceivable <= 0) continue;
    const partner = byId.get(order.customer.id);
    const entry = grouped.get(order.customer.id) ?? {
      partnerId: order.customer.id,
      code: order.customer.code,
      name: order.customer.name,
      fullName: partner?.fullName ?? order.customer.fullName ?? null,
      role: partner === undefined ? "customer" : roleOf(partner),
      paymentMode: partner?.paymentMode ?? order.paymentMode,
      totalBilled: 0,
      totalPaid: 0,
      receivable: 0,
      orders: [],
    };
    entry.totalBilled += order.amountToCollect;
    entry.totalPaid += order.amountToCollect - order.orderReceivable;
    entry.receivable += order.orderReceivable;
    entry.orders.push({
      id: order.id,
      code: order.code,
      createdAt: order.createdAt,
      daysOwed: ictDaysSince(order.createdAt, today),
      state: order.state,
      summary: orderSummary(order),
      invoiced: order.invoiced,
      invoiceNumber: order.invoiceNumber ?? null,
      delivered: order.full,
      amountToCollect: order.amountToCollect,
      paid: order.amountToCollect - order.orderReceivable,
      receivable: order.orderReceivable,
    });
    grouped.set(order.customer.id, entry);
  }

  const rows = [...grouped.values()]
    .map((entry) => ({
      ...entry,
      orders: entry.orders.sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt),
      ),
    }))
    .sort((left, right) => right.receivable - left.receivable);

  return {
    total: rows.reduce((sum, row) => sum + row.receivable, 0),
    partners: rows,
  };
}

export async function receivablesByPartner(
  env: Env,
  reads?: BoardReads,
): Promise<ReceivableBoard> {
  const orders = reads?.orderViews ?? (await listOrderViews(env));
  const partners = reads?.partners ?? (await listPartners(env));
  return groupReceivables(orders, partners, new Date());
}

export function groupBlowingInternalDebts(
  sales: readonly FilmSaleRow[],
  partners: readonly CatalogPartner[],
  month: string,
): { total: number; sellers: BlowingInternalDebtSeller[] } {
  const byId = new Map(partners.map((partner) => [partner.id, partner]));
  const grouped = new Map<string, BlowingInternalDebtSeller>();
  for (const sale of sales) {
    if (sale.state !== "posted") continue;
    if (hoChiMinhMonth(sale.createdAt) !== month) continue;
    const seller = parseFilmBuyer(sale.buyer);
    const entry = grouped.get(seller) ?? { seller, total: 0, sales: [] };
    const total = Number(sale.total);
    entry.total += total;
    const partner =
      sale.partnerId === null ? undefined : byId.get(sale.partnerId);
    entry.sales.push({
      id: sale.id,
      code: sale.code,
      createdAt: sale.createdAt.toISOString(),
      customerId: sale.partnerId,
      customerName:
        sale.partnerId === null
          ? "Vạn Phát (nội bộ)"
          : (partner?.name ?? sale.partnerId),
      quantity: Number(sale.quantityMicros) / 1_000_000,
      amountToCollect: total,
    });
    grouped.set(seller, entry);
  }
  const sellers = [...grouped.values()]
    .map((entry) => ({
      ...entry,
      sales: entry.sales.sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt),
      ),
    }))
    .sort((left, right) => right.total - left.total);
  return { total: sellers.reduce((sum, row) => sum + row.total, 0), sellers };
}

export async function blowingInternalDebtsBySeller(
  env: Env,
  month: string,
  reads?: BoardReads,
): Promise<{ total: number; sellers: BlowingInternalDebtSeller[] }> {
  const sales = reads?.filmSaleRecords ?? (await listFilmSaleRecords(env));
  const partners = reads?.partners ?? (await listPartners(env));
  return groupBlowingInternalDebts(sales, partners, month);
}

export function groupBlowingReceivables(
  sales: readonly FilmSaleRow[],
  partners: readonly CatalogPartner[],
  allocations: readonly FilmSaleAllocation[],
  today: Date = new Date(),
): { total: number; partners: BlowingReceivablePartner[] } {
  const paid = postedFilmSalePaid(allocations);
  const byId = new Map(partners.map((partner) => [partner.id, partner]));
  const grouped = new Map<string, BlowingReceivablePartner>();
  for (const sale of sales) {
    if (sale.state !== "posted" || sale.partnerId === null) continue;
    const partner = byId.get(sale.partnerId);
    if (partner?.paymentMode !== "credit") continue;
    const key = `${sale.partnerId}:${sale.buyer}`;
    const entry = grouped.get(key) ?? {
      partnerId: sale.partnerId,
      code: partner?.code ?? "",
      name: partner?.name ?? "",
      fullName: partner?.fullName ?? null,
      role: partner === undefined ? "customer" : roleOf(partner),
      paymentMode: partner?.paymentMode ?? "credit",
      channel: parseFilmBuyer(sale.buyer),
      totalBilled: 0,
      totalPaid: 0,
      receivable: 0,
      sales: [],
    };
    const billed = Number(sale.total);
    const settled = paid.get(sale.id) ?? 0;
    const left = billed - settled;
    if (left <= 0) continue;
    entry.totalBilled += billed;
    entry.totalPaid += settled;
    entry.receivable += left;
    entry.sales.push({
      id: sale.id,
      code: sale.code,
      createdAt: sale.createdAt.toISOString(),
      daysOwed: ictDaysSince(sale.createdAt.toISOString(), today),
      state: sale.state,
      quantity: Number(sale.quantityMicros) / 1_000_000,
      amountToCollect: billed,
      paid: settled,
      receivable: left,
    });
    grouped.set(key, entry);
  }
  const rows = [...grouped.values()]
    .map((entry) => ({
      ...entry,
      sales: entry.sales.sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt),
      ),
    }))
    .sort((left, right) => right.receivable - left.receivable);
  return {
    total: rows.reduce((sum, row) => sum + row.receivable, 0),
    partners: rows,
  };
}

export async function blowingReceivablesByPartner(
  env: Env,
  reads?: BoardReads,
): Promise<{ total: number; partners: BlowingReceivablePartner[] }> {
  const sales = reads?.filmSaleRecords ?? (await listFilmSaleRecords(env));
  const partners = reads?.partners ?? (await listPartners(env));
  const allocations =
    reads?.filmSaleAllocations ?? (await listFilmSaleAllocations(env));
  return groupBlowingReceivables(sales, partners, allocations, new Date());
}
