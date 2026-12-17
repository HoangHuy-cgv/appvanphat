import type { Env } from "../../platform/public.ts";
import type { StockWarehouse } from "../model/supply.ts";

const reservedMicros =
  "select coalesce(sum(quantity_micros), 0) from material_reservation where material_id = ";

export const availableFilmMicros = `sum(e.quantity_micros) - (${reservedMicros}m.id)`;

export async function availableStockMicros(
  env: Env,
  warehouse: StockWarehouse,
  materialId: string | null,
  productId: string | null,
  owningLineId: string | null = null,
): Promise<number> {
  const row = await env.DB.prepare(
    "select (select coalesce(sum(quantity_micros), 0) from stock_ledger_entry " +
      "where warehouse = ? and material_id is ? and product_id is ?) - " +
      `(${reservedMicros}? and ? = 'van_phat' and ? is null and sales_order_line_id is not ?) as total`,
  )
    .bind(
      warehouse,
      materialId,
      productId,
      materialId,
      warehouse,
      productId,
      owningLineId,
    )
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export function reserveMaterialStatement(
  env: Env,
  line: {
    id: string;
    orderId: string;
    productId: string;
    quantityMicros: number;
  },
  materialId: string,
  demandMicros: number,
  orderState: "draft" | "sale",
): D1PreparedStatement {
  return env.DB.prepare(
    "insert into material_reservation (sales_order_line_id, material_id, quantity_micros) " +
      "select ?, ?, quantity from (select min(?, " +
      "(select coalesce(sum(quantity_micros), 0) from stock_ledger_entry " +
      "where warehouse = 'van_phat' and material_id = ? and product_id is null) - " +
      `(${reservedMicros}?)) as quantity) where quantity > 0 and exists (` +
      "select 1 from sales_order_line l join sales_order o on o.id = l.order_id " +
      "where l.id = ? and o.id = ? and o.state = ? and l.product_id = ? " +
      "and l.quantity_micros = ? and l.product_group = 'laminated_pouch' and l.route = 'in_house') " +
      "on conflict(sales_order_line_id, material_id) do nothing",
  ).bind(
    line.id,
    materialId,
    demandMicros,
    materialId,
    materialId,
    line.id,
    line.orderId,
    orderState,
    line.productId,
    line.quantityMicros,
  );
}

export function releaseWorkOrderReservation(
  env: Env,
  workOrderId: string,
): D1PreparedStatement {
  return env.DB.prepare(
    "delete from material_reservation where sales_order_line_id = " +
      "(select sales_order_line_id from work_order where id = ? and state = 'draft')",
  ).bind(workOrderId);
}
