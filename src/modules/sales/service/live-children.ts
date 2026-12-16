import { resultRows, type Env } from "../../platform/public.ts";
import {
  liveSupplyChildStatements,
  liveSupplyChildrenFromStatements,
} from "../../supply/public.ts";
import type { LiveChild } from "../model/order.ts";

type ChildRow = {
  salesOrderId: string;
  id: string;
  code: string;
  at: number;
};

export type LiveChildrenStatements = {
  purchaseOrders: D1PreparedStatement;
  printJobLines: D1PreparedStatement;
  workOrders: D1PreparedStatement;
  deliveries: D1PreparedStatement;
};

const SALESPERSON_SALES_ORDER_IDS =
  "select o.id from sales_order o join partner p on p.id = o.customer_id " +
  "where p.is_customer = 1 and p.salesperson_id = ?";

export function liveChildrenStatements(
  env: Env,
  salespersonId?: string,
): LiveChildrenStatements {
  const supply = liveSupplyChildStatements(env, salespersonId);
  if (salespersonId === undefined) {
    return {
      purchaseOrders: supply.purchaseOrders,
      printJobLines: supply.printJobLines,
      workOrders: env.DB.prepare(
        "select sales_order_id as salesOrderId, id, code, created_at * 1000 as at " +
          "from work_order where sales_order_id is not null and state in ('draft', 'ready', 'in_progress')",
      ),
      deliveries: env.DB.prepare(
        "select sales_order_id as salesOrderId, id, code, created_at * 1000 as at " +
          "from delivery where state in ('delivery_draft', 'delivery_done')",
      ),
    };
  }
  return {
    purchaseOrders: supply.purchaseOrders,
    printJobLines: supply.printJobLines,
    workOrders: env.DB.prepare(
      "select sales_order_id as salesOrderId, id, code, created_at * 1000 as at " +
        "from work_order where sales_order_id is not null and state in ('draft', 'ready', 'in_progress') " +
        `and sales_order_id in (${SALESPERSON_SALES_ORDER_IDS})`,
    ).bind(salespersonId),
    deliveries: env.DB.prepare(
      "select sales_order_id as salesOrderId, id, code, created_at * 1000 as at " +
        "from delivery where state in ('delivery_draft', 'delivery_done') " +
        `and sales_order_id in (${SALESPERSON_SALES_ORDER_IDS})`,
    ).bind(salespersonId),
  };
}

export function liveChildrenFromStatements(input: {
  purchaseOrders: unknown;
  printJobLines: unknown;
  workOrders: unknown;
  deliveries: unknown;
}): Map<string, LiveChild[]> {
  const children = new Map<string, LiveChild[]>();
  const push = (salesOrderId: string, list: readonly LiveChild[]) => {
    const merged = children.get(salesOrderId) ?? [];
    merged.push(...list);
    children.set(salesOrderId, merged);
  };
  for (const [salesOrderId, list] of liveSupplyChildrenFromStatements({
    purchaseOrders: input.purchaseOrders,
    printJobLines: input.printJobLines,
  })) {
    push(salesOrderId, list);
  }
  for (const row of resultRows<ChildRow>(input.workOrders)) {
    push(row.salesOrderId, [
      {
        kind: "work_order",
        id: row.id,
        code: row.code,
        at: Number(row.at),
      },
    ]);
  }
  for (const row of resultRows<ChildRow>(input.deliveries)) {
    push(row.salesOrderId, [
      {
        kind: "delivery",
        id: row.id,
        code: row.code,
        at: Number(row.at),
      },
    ]);
  }
  for (const list of children.values())
    list.sort((left, right) => right.at - left.at);
  return children;
}

/**
 * Live children of each sale order, newest-first: supply documents, the `work_order` rows in
 * `draft`, `ready`, or `in_progress`, and the `delivery` rows in `delivery_draft` or
 * `delivery_done`. `sales` reads the work order table directly because `production` depends on
 * `sales` and publishes no `public.ts`, so an import would close a cycle.
 */
export async function liveChildrenForSalesOrders(
  env: Env,
  salesOrderIds: readonly string[],
): Promise<Map<string, LiveChild[]>> {
  const allowed = new Set(salesOrderIds.filter((id) => id !== ""));
  if (allowed.size === 0) return new Map();
  const statements = liveChildrenStatements(env);
  const results = await env.DB.batch([
    statements.purchaseOrders,
    statements.printJobLines,
    statements.workOrders,
    statements.deliveries,
  ]);
  const all = liveChildrenFromStatements({
    purchaseOrders: results[0],
    printJobLines: results[1],
    workOrders: results[2],
    deliveries: results[3],
  });
  const children = new Map<string, LiveChild[]>();
  for (const [salesOrderId, list] of all) {
    if (allowed.has(salesOrderId)) children.set(salesOrderId, list);
  }
  return children;
}
