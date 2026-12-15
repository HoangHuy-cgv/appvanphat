import { resultRows, type Env } from "../../platform/public.ts";
import { livePrintLinesForSalesOrders } from "./print-jobs.ts";
import { livePurchaseOrdersForSalesOrders } from "./purchase-orders.ts";

export type SupplyChild = {
  kind: "purchase_order" | "print_job_line";
  id: string;
  code: string;
  at: number;
};

type SupplyChildRow = {
  salesOrderId: string;
  id: string;
  code: string;
  at: number;
};

export type LiveSupplyChildStatements = {
  purchaseOrders: D1PreparedStatement;
  printJobLines: D1PreparedStatement;
};

const SALESPERSON_SALES_ORDER_IDS =
  "select o.id from sales_order o join partner p on p.id = o.customer_id " +
  "where p.is_customer = 1 and p.salesperson_id = ?";

export function liveSupplyChildStatements(
  env: Env,
  salespersonId?: string,
): LiveSupplyChildStatements {
  if (salespersonId === undefined) {
    return {
      purchaseOrders: env.DB.prepare(
        "select sales_order_id as salesOrderId, id, code, created_at * 1000 as at " +
          "from purchase_order where cancelled_at is null and sales_order_id is not null",
      ),
      printJobLines: env.DB.prepare(
        "select pl.sales_order_id as salesOrderId, pl.id as id, pj.code as code, pl.created_at * 1000 as at " +
          "from print_job_line pl join print_job pj on pj.id = pl.print_job_id where pj.state <> 'cancel'",
      ),
    };
  }
  return {
    purchaseOrders: env.DB.prepare(
      "select sales_order_id as salesOrderId, id, code, created_at * 1000 as at " +
        "from purchase_order where cancelled_at is null and sales_order_id is not null " +
        `and sales_order_id in (${SALESPERSON_SALES_ORDER_IDS})`,
    ).bind(salespersonId),
    printJobLines: env.DB.prepare(
      "select pl.sales_order_id as salesOrderId, pl.id as id, pj.code as code, pl.created_at * 1000 as at " +
        "from print_job_line pl join print_job pj on pj.id = pl.print_job_id where pj.state <> 'cancel' " +
        `and pl.sales_order_id in (${SALESPERSON_SALES_ORDER_IDS})`,
    ).bind(salespersonId),
  };
}

export function liveSupplyChildrenFromStatements(input: {
  purchaseOrders: unknown;
  printJobLines: unknown;
}): Map<string, SupplyChild[]> {
  const children = new Map<string, SupplyChild[]>();
  const push = (salesOrderId: string, child: SupplyChild) => {
    const list = children.get(salesOrderId) ?? [];
    list.push(child);
    children.set(salesOrderId, list);
  };
  for (const row of resultRows<SupplyChildRow>(input.purchaseOrders)) {
    push(row.salesOrderId, {
      kind: "purchase_order",
      id: row.id,
      code: row.code,
      at: Number(row.at),
    });
  }
  for (const row of resultRows<SupplyChildRow>(input.printJobLines)) {
    push(row.salesOrderId, {
      kind: "print_job_line",
      id: row.id,
      code: row.code,
      at: Number(row.at),
    });
  }
  for (const list of children.values())
    list.sort((left, right) => right.at - left.at);
  return children;
}

export async function liveSupplyChildren(
  env: Env,
  salesOrderIds: readonly string[],
): Promise<Map<string, SupplyChild[]>> {
  const children = new Map<string, SupplyChild[]>();
  if (salesOrderIds.length === 0) return children;
  const [orders, lines] = await Promise.all([
    livePurchaseOrdersForSalesOrders(env, salesOrderIds),
    livePrintLinesForSalesOrders(env, salesOrderIds),
  ]);
  const push = (salesOrderId: string, child: SupplyChild) => {
    const list = children.get(salesOrderId) ?? [];
    list.push(child);
    children.set(salesOrderId, list);
  };
  for (const order of orders) {
    push(order.salesOrderId, {
      kind: "purchase_order",
      id: order.id,
      code: order.code,
      at: order.createdAt.getTime(),
    });
  }
  for (const line of lines) {
    push(line.salesOrderId, {
      kind: "print_job_line",
      id: line.id,
      code: line.code,
      at: line.createdAt.getTime(),
    });
  }
  for (const list of children.values())
    list.sort((left, right) => right.at - left.at);
  return children;
}
