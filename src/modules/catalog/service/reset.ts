import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Env } from "../../platform/public.ts";
import { partner, printTool } from "../schema.ts";

type BaselineTool = {
  code: string;
  product: string;
  customerCode: string | null;
  location: "vanphat" | "trang_tin" | "kien_tam" | "tue_nhi";
};

const BASELINE_TOOLS: readonly BaselineTool[] = [
  {
    code: "G4010806",
    product: "Túi cà phê 250g",
    customerCode: "DT-00035",
    location: "vanphat",
  },
  {
    code: "G5021903",
    product: "Nhãn chai 1L",
    customerCode: null,
    location: "tue_nhi",
  },
  {
    code: "Z437761",
    product: "Màng ghép 500g",
    customerCode: "DT-00036",
    location: "kien_tam",
  },
];

export async function seedPrintToolBaseline(env: Env): Promise<number> {
  const db = drizzle(env.DB, { schema: { printTool, partner } });
  let created = 0;
  for (const tool of BASELINE_TOOLS) {
    const holder =
      tool.customerCode === null
        ? undefined
        : await db
            .select({ id: partner.id })
            .from(partner)
            .where(eq(partner.code, tool.customerCode))
            .get();
    const now = new Date();
    const inserted = await db
      .insert(printTool)
      .values({
        id: crypto.randomUUID(),
        code: tool.code,
        product: tool.product,
        partnerId: holder?.id ?? null,
        location: tool.location,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: printTool.code });
    created += inserted.meta.changes;
  }
  return created;
}
