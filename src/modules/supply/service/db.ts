import { drizzle } from "drizzle-orm/d1";

import type { Env } from "../../platform/public.ts";
import {
  printJob,
  printJobLine,
  purchaseOrder,
  purchaseOrderLine,
  receipt,
  receiptLine,
  stockLedgerEntry,
} from "../schema.ts";

export function dbFor(env: Env) {
  return drizzle(env.DB, {
    schema: {
      purchaseOrder,
      purchaseOrderLine,
      receipt,
      receiptLine,
      printJob,
      printJobLine,
      stockLedgerEntry,
    },
  });
}
