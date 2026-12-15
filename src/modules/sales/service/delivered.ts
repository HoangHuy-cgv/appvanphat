import { chunked, type Env } from "../../platform/public.ts";

export async function readDeliveredMicros(
  env: Env,
  lineIds: readonly string[],
): Promise<Map<string, number>> {
  const delivered = new Map<string, number>();
  const unique = [...new Set(lineIds.filter((id) => id !== ""))];
  if (unique.length === 0) return delivered;
  for (const chunk of chunked(unique)) {
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      "select dl.sales_order_line_id as lineId, coalesce(sum(dl.quantity_micros), 0) as delivered " +
        "from delivery_line dl join delivery d on d.id = dl.delivery_id " +
        "where d.state = 'delivery_done' and d.is_return = 0 " +
        `and dl.sales_order_line_id in (${marks}) group by dl.sales_order_line_id`,
    )
      .bind(...chunk)
      .all<{ lineId: string; delivered: number }>();
    for (const row of result.results ?? [])
      delivered.set(row.lineId, Number(row.delivered));
  }
  return delivered;
}
