import { drizzle } from "drizzle-orm/d1";

import type { Env } from "../../platform/public.ts";
import { stockAdjustment, stockMinStock } from "../schema.ts";

export function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { stockAdjustment, stockMinStock } });
}
