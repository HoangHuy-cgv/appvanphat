import {
  isInputError,
  readBody,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import {
  emptyOpeningBalances,
  listOpeningBalances,
  MoneyError,
  parseAccount,
  parseOpeningBalance,
  setOpeningBalance,
  type FinancialAccount,
  type OpeningBalanceMap,
} from "../../cash/public.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { moneyFail } from "./vouchers.ts";

export function openingBalancesFromRows(
  rows: readonly { account: string; openingBalance: number }[],
): OpeningBalanceMap {
  const map = emptyOpeningBalances();
  for (const row of rows) {
    try {
      map[parseAccount(row.account)] = Number(row.openingBalance);
    } catch {
      continue;
    }
  }
  return map;
}

export async function listOpeningBalanceRows(
  env: Env,
): Promise<OpeningBalanceMap> {
  return listOpeningBalances(env);
}

export async function listOpeningBalancesRoute(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  return json({ openings: await listOpeningBalanceRows(env) }, 200);
}

export async function setOpeningBalanceRoute(
  env: Env,
  request: Request,
  accountParam: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "set_opening_balance") !== "allow")
    return forbidden();

  try {
    const account: FinancialAccount = parseAccount(accountParam);
    const raw = await readBody(request);
    const amount = parseOpeningBalance(raw.amount);
    const stored = await setOpeningBalance(
      env,
      session.actor,
      account,
      amount,
      textOrNull(raw.reason),
      now,
    );
    return json(
      {
        opening: {
          account: stored.account,
          openingBalance: stored.openingBalance,
        },
      },
      200,
    );
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
