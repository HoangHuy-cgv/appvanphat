import { drizzle } from "drizzle-orm/d1";

import { importMarker } from "../schema.ts";
import type { Env } from "./auth.ts";

export async function hasImportMarker(env: Env): Promise<boolean> {
  const db = drizzle(env.DB, { schema: { importMarker } });
  const row = await db.select({ id: importMarker.id }).from(importMarker).get();
  return row !== undefined;
}
