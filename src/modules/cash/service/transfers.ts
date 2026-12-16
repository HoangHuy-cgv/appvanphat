import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import {
  allocateCode,
  recordChange,
  runChanges,
  type Actor,
  type Env,
} from "../../platform/public.ts";
import {
  MoneyError,
  type AccountingUnit,
  type FinancialAccount,
} from "../model/voucher.ts";
import { cashTransfer } from "../schema.ts";

export type CashTransferRow = typeof cashTransfer.$inferSelect;

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { cashTransfer } });
}

export async function listTransferRecords(
  env: Env,
): Promise<CashTransferRow[]> {
  return dbFor(env)
    .select()
    .from(cashTransfer)
    .orderBy(desc(cashTransfer.createdAt))
    .all();
}

export async function readTransferRecord(
  env: Env,
  transferId: string,
): Promise<CashTransferRow | null> {
  const row = await dbFor(env)
    .select()
    .from(cashTransfer)
    .where(eq(cashTransfer.id, transferId))
    .get();
  return row ?? null;
}

export async function createTransferRecord(
  env: Env,
  actor: Actor,
  input: {
    fromAccount: FinancialAccount;
    toAccount: FinancialAccount;
    unit: AccountingUnit;
    amount: number;
    note: string | null;
    createdBy: string;
  },
  now: Date = new Date(),
): Promise<CashTransferRow> {
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: "TR" },
    requestId: `cash-transfer:${id}`,
  });
  const db = dbFor(env);
  await db.insert(cashTransfer).values({
    id,
    code: allocated.code,
    fromAccount: input.fromAccount,
    toAccount: input.toAccount,
    unit: input.unit,
    amount: input.amount,
    note: input.note,
    state: "posted",
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
  });
  await recordChange(env, actor, {
    entity: "cash_transfer",
    entityId: id,
    field: "state",
    before: null,
    after: "posted",
  });
  const stored = await db
    .select()
    .from(cashTransfer)
    .where(eq(cashTransfer.id, id))
    .get();
  if (!stored) throw new MoneyError("voucher_not_found", id);
  return stored;
}

export async function cancelTransferRecord(
  env: Env,
  actor: Actor,
  transferId: string,
  priorState: string,
  reason: string,
  now: Date = new Date(),
): Promise<CashTransferRow> {
  const db = dbFor(env);
  const result = await env.DB.prepare(
    "update cash_transfer set state = 'cancel', updated_at = ? where id = ? and state = ?",
  )
    .bind(Math.floor(now.getTime() / 1000), transferId, priorState)
    .run();
  if (runChanges(result) !== 1) {
    const current = await readTransferRecord(env, transferId);
    if (!current) throw new MoneyError("voucher_not_found", transferId);
    throw new MoneyError(
      "invalid_voucher_state",
      "transfer is already cancelled",
    );
  }
  await recordChange(env, actor, {
    entity: "cash_transfer",
    entityId: transferId,
    field: "state",
    before: priorState,
    after: "cancel",
    reason,
  });
  const updated = await db
    .select()
    .from(cashTransfer)
    .where(eq(cashTransfer.id, transferId))
    .get();
  if (!updated) throw new MoneyError("voucher_not_found", transferId);
  return updated;
}
