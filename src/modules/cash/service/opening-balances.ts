import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";

import {
  asInteger,
  recordChange,
  type Actor,
  type Env,
} from "../../platform/public.ts";
import {
  MoneyError,
  parseAccount,
  type FinancialAccount,
} from "../model/voucher.ts";
import { accountOpeningBalance } from "../schema.ts";

export type OpeningBalanceRow = typeof accountOpeningBalance.$inferSelect;

export type OpeningBalanceMap = Record<FinancialAccount, number>;

export function parseOpeningBalance(value: unknown): number {
  const amount = asInteger(value, (message) => {
    throw new MoneyError("invalid_opening_balance", message);
  });
  if (amount < 0) {
    throw new MoneyError(
      "invalid_opening_balance",
      "opening balance must be a non-negative integer",
    );
  }
  return amount;
}

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { accountOpeningBalance } });
}

export function emptyOpeningBalances(): OpeningBalanceMap {
  return { sacom: 0, acb: 0, vietcom: 0, cash: 0 };
}

export async function listOpeningBalances(
  env: Env,
): Promise<OpeningBalanceMap> {
  const rows = await dbFor(env).select().from(accountOpeningBalance).all();
  const map = emptyOpeningBalances();
  for (const row of rows) {
    try {
      map[parseAccount(row.account)] = row.openingBalance;
    } catch {
      continue;
    }
  }
  return map;
}

export async function setOpeningBalance(
  env: Env,
  actor: Actor,
  account: FinancialAccount,
  amount: number,
  reason: string | null,
  now: Date = new Date(),
): Promise<OpeningBalanceRow> {
  const db = dbFor(env);
  const current =
    (await db
      .select()
      .from(accountOpeningBalance)
      .where(eq(accountOpeningBalance.account, account))
      .get()) ?? null;
  const before = current?.openingBalance ?? 0;
  await db
    .insert(accountOpeningBalance)
    .values({
      account,
      openingBalance: amount,
      updatedBy: actor.userId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: accountOpeningBalance.account,
      set: { openingBalance: amount, updatedBy: actor.userId, updatedAt: now },
    });
  await recordChange(env, actor, {
    entity: "account_opening_balance",
    entityId: account,
    field: "opening_balance",
    before: String(before),
    after: String(amount),
    ...(reason === null || reason === "" ? {} : { reason }),
  });
  const stored = await db
    .select()
    .from(accountOpeningBalance)
    .where(eq(accountOpeningBalance.account, account))
    .get();
  if (!stored)
    throw new MoneyError(
      "invalid_account",
      `${account} has no opening balance row`,
    );
  return stored;
}
