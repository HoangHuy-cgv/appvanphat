import { eq } from "drizzle-orm";

import { listSalespeople } from "../../access/public.ts";
import {
  listCustomers,
  readProducts,
  type CatalogPartner,
} from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import { quotation, quotationLine } from "../schema.ts";
import { microsToQuantity, toolTotal } from "../model/order.ts";
import {
  isQuotationExpired,
  parseQuotationState,
  parseQuotePrintType,
  parseQuoteProductGroup,
  type QuotationLineView,
  type QuotationState,
  type QuotationView,
} from "../model/quotation.ts";
import { dbFor, readOrderSnapshot } from "./orders.ts";
import { jsonRecord } from "./session.ts";

export function parseJsonSpec(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return {};
    return jsonRecord(parsed) ?? {};
  } catch (error) {
    throw new Error(`a quotation line spec is not JSON: ${raw}`, {
      cause: error,
    });
  }
}

async function expireIfNeeded(
  env: Env,
  row: typeof quotation.$inferSelect,
  now = new Date(),
): Promise<QuotationState> {
  const current = parseQuotationState(row.state);
  if (!isQuotationExpired(current, row.expiresAt, now)) return current;
  await dbFor(env)
    .update(quotation)
    .set({ state: "expired", updatedAt: now })
    .where(eq(quotation.id, row.id));
  return "expired";
}

export async function loadQuotationBundle(env: Env, quotationId: string) {
  const db = dbFor(env);
  const row = await db
    .select()
    .from(quotation)
    .where(eq(quotation.id, quotationId))
    .get();
  if (!row) return null;
  const effectiveState = await expireIfNeeded(env, row);
  const fresh =
    effectiveState !== row.state
      ? ((await db
          .select()
          .from(quotation)
          .where(eq(quotation.id, quotationId))
          .get()) ?? row)
      : row;
  const lines = await db
    .select()
    .from(quotationLine)
    .where(eq(quotationLine.quotationId, quotationId))
    .all();
  return { row: fresh, lines };
}

export type QuotationViewLookups = {
  customersById: Map<string, CatalogPartner>;
  salespersonNameById: Map<string, string>;
  convertedOrderCodeById: Map<string, string>;
};

export async function buildQuotationView(
  env: Env,
  row: typeof quotation.$inferSelect,
  lines: (typeof quotationLine.$inferSelect)[],
  lookups?: QuotationViewLookups,
): Promise<QuotationView> {
  const customer =
    lookups !== undefined
      ? lookups.customersById.get(row.customerId)
      : (await listCustomers(env)).find((entry) => entry.id === row.customerId);
  const salesperson =
    lookups !== undefined
      ? customer?.salespersonId != null
        ? (lookups.salespersonNameById.get(customer.salespersonId) ?? null)
        : null
      : ((await listSalespeople(env)).find(
          (entry) => entry.id === customer?.salespersonId,
        )?.name ?? null);
  let convertedOrderCode: string | null = null;
  if (row.convertedOrderId) {
    convertedOrderCode =
      lookups !== undefined
        ? (lookups.convertedOrderCodeById.get(row.convertedOrderId) ?? null)
        : ((await readOrderSnapshot(env, row.convertedOrderId))?.code ?? null);
  }
  const state = parseQuotationState(row.state);
  const effectiveState = isQuotationExpired(state, row.expiresAt)
    ? "expired"
    : state;
  const lineViews: QuotationLineView[] = [];
  const linkedProductIds = [
    ...new Set(
      lines
        .map((line) => line.productId)
        .filter((id): id is string => id !== null),
    ),
  ];
  const linkedProducts =
    linkedProductIds.length === 0
      ? new Map<string, { name: string; fullName: string | null }>()
      : await readProducts(env, linkedProductIds);
  for (const line of lines) {
    const linked =
      line.productId === null ? undefined : linkedProducts.get(line.productId);
    const linkedShort = linked?.name?.trim() ?? "";
    const linkedFull = linked?.fullName?.trim() ?? "";
    lineViews.push({
      id: line.id,
      productId: line.productId,
      productName: linkedShort === "" ? line.productName : linkedShort,
      productFullName: linkedFull === "" ? null : linkedFull,
      quantityMicros: line.quantityMicros,
      quantity: microsToQuantity(line.quantityMicros),
      moqMicros: line.moqMicros,
      moq: line.moqMicros === null ? null : microsToQuantity(line.moqMicros),
      unitPrice: line.unitPrice,
      spec: { strictSize: false, ...parseJsonSpec(line.specJson) },
      convertedProductId: line.convertedProductId,
    });
  }
  const toolAmount = toolTotal(row);
  return {
    id: row.id,
    code: row.code,
    customer: {
      id: row.customerId,
      code: customer?.code ?? "",
      name: customer?.name ?? "",
      fullName: customer?.fullName ?? null,
      paymentMode: customer?.paymentMode ?? "prepaid",
    },
    salesperson,
    brand: row.brand,
    productGroup: parseQuoteProductGroup(row.productGroup),
    printType: parseQuotePrintType(row.printType),
    hasCylinder: row.hasCylinder ?? null,
    colorCount: row.colorCount ?? null,
    cylinderQuantity: row.cylinderQuantity,
    cylinderUnitPrice: row.cylinderUnitPrice,
    plateFee: row.plateFee,
    toolAmount,
    designFileKey: row.designFileKey,
    note: row.note,
    state,
    effectiveState,
    rejectionReason: row.rejectionReason,
    pricedAt: row.pricedAt ? row.pricedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    convertedOrderId: row.convertedOrderId,
    convertedOrderCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lines: lineViews,
  };
}
