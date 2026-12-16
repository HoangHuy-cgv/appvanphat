import type { Env } from "../../platform/public.ts";
import { stockMinStock } from "../schema.ts";
import { dbFor } from "./db.ts";

export async function readMinStocks(env: Env): Promise<Map<string, number>> {
  const rows = await dbFor(env).select().from(stockMinStock).all();
  return new Map(
    rows.map((row) => [`${row.itemId}|${row.warehouse}`, row.minStock]),
  );
}
