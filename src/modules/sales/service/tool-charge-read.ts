import { chunked, resultRows, type Env } from "../../platform/public.ts";
import {
  parseToolChargeState,
  type ToolChargeView,
} from "../model/tool-charge.ts";

type ToolChargeRow = {
  id: string;
  code: string;
  salesOrderId: string;
  printToolId: string;
  printToolCode: string | null;
  printToolProduct: string | null;
  amount: number;
  vatRate: number;
  vatAmount: number;
  total: number;
  state: string;
  chargeMonth: string;
  note: string | null;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

function toView(row: ToolChargeRow): ToolChargeView {
  return {
    id: row.id,
    code: row.code,
    orderId: row.salesOrderId,
    printToolId: row.printToolId,
    printToolCode: row.printToolCode ?? "",
    printToolProduct: row.printToolProduct ?? "",
    amount: Number(row.amount),
    vatRate: Number(row.vatRate),
    vatAmount: Number(row.vatAmount),
    total: Number(row.total),
    state: parseToolChargeState(row.state),
    chargeMonth: row.chargeMonth,
    note: row.note,
    createdBy: row.createdBy,
    approvedBy: row.approvedBy,
    approvedAt:
      row.approvedAt === null
        ? null
        : new Date(Number(row.approvedAt) * 1000).toISOString(),
    createdAt: new Date(Number(row.createdAt) * 1000).toISOString(),
    updatedAt: new Date(Number(row.updatedAt) * 1000).toISOString(),
  };
}

const CHARGE_SELECT =
  "select c.id as id, c.code as code, c.sales_order_id as salesOrderId, " +
  "c.print_tool_id as printToolId, p.code as printToolCode, p.product as printToolProduct, " +
  "c.amount as amount, c.vat_rate as vatRate, c.vat_amount as vatAmount, c.total as total, " +
  "c.state as state, c.charge_month as chargeMonth, c.note as note, c.created_by as createdBy, " +
  "c.approved_by as approvedBy, c.approved_at as approvedAt, c.created_at as createdAt, c.updated_at as updatedAt " +
  "from sales_tool_charge c left join print_tool p on p.id = c.print_tool_id ";

export function allChargesStatement(
  env: Env,
  salespersonId?: string,
): D1PreparedStatement {
  if (salespersonId === undefined)
    return env.DB.prepare(`${CHARGE_SELECT}order by c.created_at, c.code`);
  return env.DB.prepare(
    `${CHARGE_SELECT}where c.sales_order_id in ` +
      "(select o.id from sales_order o join partner p on p.id = o.customer_id " +
      "where p.is_customer = 1 and p.salesperson_id = ?) order by c.created_at, c.code",
  ).bind(salespersonId);
}

export function saleOrderChargesStatement(env: Env): D1PreparedStatement {
  return env.DB.prepare(
    `${CHARGE_SELECT}where c.sales_order_id in ` +
      "(select id from sales_order where state = 'sale') order by c.created_at, c.code",
  );
}

export function chargesFromResult(
  result: unknown,
): Map<string, ToolChargeView[]> {
  const out = new Map<string, ToolChargeView[]>();
  for (const row of resultRows<ToolChargeRow>(result)) {
    const view = toView(row);
    const list = out.get(view.orderId) ?? [];
    list.push(view);
    out.set(view.orderId, list);
  }
  return out;
}

export async function readChargesForOrders(
  env: Env,
  orderIds: readonly string[],
): Promise<Map<string, ToolChargeView[]>> {
  const out = new Map<string, ToolChargeView[]>();
  const unique = [...new Set(orderIds.filter((id) => id !== ""))];
  if (unique.length === 0) return out;
  for (const chunk of chunked(unique)) {
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `${CHARGE_SELECT}where c.sales_order_id in (${marks}) order by c.created_at, c.code`,
    )
      .bind(...chunk)
      .all<ToolChargeRow>();
    for (const [orderId, list] of chargesFromResult(result)) {
      const existing = out.get(orderId) ?? [];
      existing.push(...list);
      out.set(orderId, existing);
    }
  }
  return out;
}
