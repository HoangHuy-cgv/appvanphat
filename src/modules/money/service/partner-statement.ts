import {
  externalName,
  listPartners,
  type CatalogPartner,
} from "../../catalog/public.ts";
import { listUnallocatedCustomerReceipts } from "../../cash/public.ts";
import {
  externalProductName,
  listOrderViews,
  type OrderView,
} from "../../sales/public.ts";
import type { Env } from "../../platform/public.ts";
import type {
  PartnerStatement,
  StatementInstallment,
  StatementOrder,
  StatementOrderLine,
  StatementToolRow,
} from "../model/partner-statement.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";

const settledQuantityOf = (line: OrderView["lines"][number]): number =>
  line.ledger.settled > 0 ? line.ledger.settled : line.quantity;

function toolRowsOf(order: OrderView): StatementToolRow[] {
  const rows: StatementToolRow[] = [];
  if (order.tool.cylinderQuantity > 0 && order.tool.cylinderUnitPrice > 0) {
    rows.push({
      name: `Trục in ống đồng ${order.tool.cylinderQuantity} màu`,
      amount: order.tool.cylinderQuantity * order.tool.cylinderUnitPrice,
    });
  }
  if (order.tool.plateFee > 0) {
    rows.push({ name: "Phí khuôn in", amount: order.tool.plateFee });
  }
  if (order.toolChargeAmount > 0) {
    rows.push({
      name: "Trục in phát sinh (đã duyệt)",
      amount: order.toolChargeAmount,
    });
  }
  return rows;
}

/**
 * Build the partner statement from server-owned order views. Only live open
 * orders (`state === 'sale' && orderReceivable > 0`) become sections, sorted
 * oldest-first to match `/money` receivables. `null` means the customer has
 * no open debt to print. `refundDueTotal` spans every live `sale` order of
 * the partner (overpaid orders carry `receivable === 0` and never section).
 */
export function buildPartnerStatement(input: {
  partner: CatalogPartner;
  orderViews: readonly OrderView[];
  installments: readonly StatementInstallment[];
  unallocatedTotal: number;
  unallocatedCount: number;
  statementDate?: string | undefined;
}): PartnerStatement | null {
  const mine = input.orderViews.filter(
    (order) => order.customer.id === input.partner.id,
  );
  const open = mine
    .filter((order) => order.state === "sale" && order.orderReceivable > 0)
    .sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) ||
        left.code.localeCompare(right.code),
    );
  if (open.length === 0) return null;

  const byOrder = new Map<string, StatementInstallment[]>();
  for (const installment of input.installments) {
    const list = byOrder.get(installment.orderId) ?? [];
    list.push(installment);
    byOrder.set(installment.orderId, list);
  }

  const orders: StatementOrder[] = open.map((order) => {
    const lines: StatementOrderLine[] = order.lines.map((line) => ({
      name: externalProductName(line),
      productGroup: line.productGroup,
      quantity: settledQuantityOf(line),
      unitPrice: line.unitPrice ?? 0,
      amount: line.lineAmount,
    }));
    const toolRows = toolRowsOf(order);
    const subtotal =
      lines.reduce((sum, line) => sum + line.amount, 0) +
      toolRows.reduce((sum, row) => sum + row.amount, 0);
    return {
      id: order.id,
      code: order.code,
      createdAt: order.createdAt,
      invoiceNumber: order.invoiceNumber,
      invoiced: order.invoiced,
      lines,
      toolRows,
      subtotal,
      vat: order.settlementTotal - subtotal,
      settlementTotal: order.settlementTotal,
      paid: order.orderPaid,
      receivable: order.orderReceivable,
      refundDue: order.refundDue,
      installments:
        byOrder
          .get(order.id)
          ?.slice()
          .sort((left, right) =>
            (left.postedAt ?? "").localeCompare(right.postedAt ?? ""),
          ) ?? [],
    };
  });

  const refundDueTotal = mine
    .filter((order) => order.state === "sale")
    .reduce((sum, order) => sum + order.refundDue, 0);

  return {
    partner: {
      id: input.partner.id,
      code: input.partner.code,
      name: externalName(input.partner.fullName, input.partner.name),
      fullName: input.partner.fullName,
      taxCode: input.partner.taxCode,
      contactPhone: input.partner.contactPhone,
      shippingAddress: input.partner.shippingAddress,
    },
    statementDate: input.statementDate ?? new Date().toISOString(),
    orders,
    totalBilled: orders.reduce((sum, order) => sum + order.settlementTotal, 0),
    totalPaid: orders.reduce((sum, order) => sum + order.paid, 0),
    receivable: orders.reduce((sum, order) => sum + order.receivable, 0),
    unallocatedTotal: input.unallocatedTotal,
    unallocatedCount: input.unallocatedCount,
    refundDueTotal,
  };
}

type InstallmentRow = {
  orderId: string;
  voucherId: string;
  code: string;
  kind: string;
  category: string;
  postedAt: number | null;
  createdAt: number;
  allocatedAmount: number;
};

/**
 * Posted money movements allocated to the given orders: posted `receive`
 * voucher lines (PT installments) and posted `customer_refund` deductions.
 * Draft/unapproved/cancelled lines never move money, so they stay out.
 */
export async function listStatementInstallments(
  env: Env,
  orderIds: string[],
): Promise<StatementInstallment[]> {
  if (orderIds.length === 0) return [];
  const marks = orderIds.map(() => "?").join(",");
  const rows = await env.DB.prepare(
    `select cvl.reference_id as orderId, cv.id as voucherId, cv.code as code, ` +
      `cv.kind as kind, cv.category as category, cv.posted_at as postedAt, ` +
      `cv.created_at as createdAt, cvl.allocated_amount as allocatedAmount ` +
      `from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id ` +
      `where cvl.reference_type = 'sales_order' and cvl.reference_id in (${marks}) ` +
      `and cv.state = 'posted' ` +
      `and ((cv.kind = 'receive') or (cv.kind = 'pay' and cv.category = 'customer_refund')) ` +
      `order by cv.created_at asc`,
  )
    .bind(...orderIds)
    .all<InstallmentRow>();
  return (rows.results ?? []).map((row) => {
    const postedAt =
      row.postedAt === null
        ? null
        : new Date(Number(row.postedAt) * 1000).toISOString();
    return {
      orderId: row.orderId,
      voucherId: row.voucherId,
      code: row.code,
      postedAt,
      date: postedAt ?? new Date(Number(row.createdAt) * 1000).toISOString(),
      kind: row.kind === "pay" ? ("refund" as const) : ("receipt" as const),
      amount: Number(row.allocatedAmount),
    };
  });
}

/**
 * `GET /api/money/partner-statement/:partnerId` — director and accountant
 * only, same gate as `/api/money/board`. Server-anchored money: every total
 * comes from the same `OrderView` fields the board reads.
 */
export async function partnerStatement(
  env: Env,
  request: Request,
  partnerId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  const partners = await listPartners(env);
  const partner = partners.find((entry) => entry.id === partnerId);
  if (!partner) return json({ error: "invalid_partner" }, 404);
  const [orderViews, unallocated] = await Promise.all([
    listOrderViews(env),
    listUnallocatedCustomerReceipts(env, partnerId),
  ]);
  const mine = orderViews.filter((order) => order.customer.id === partnerId);
  const statement = buildPartnerStatement({
    partner,
    orderViews: mine,
    installments: await listStatementInstallments(
      env,
      mine.map((order) => order.id),
    ),
    unallocatedTotal: unallocated.reduce(
      (sum, row) => sum + row.unallocatedAmount,
      0,
    ),
    unallocatedCount: unallocated.length,
  });
  if (!statement) return json({ error: "order_not_found" }, 404);
  return json({ statement }, 200);
}
