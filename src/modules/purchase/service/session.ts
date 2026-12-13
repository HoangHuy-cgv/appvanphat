import {
  can,
  canOpenScreen,
  resolveEmployeeSession,
  type ActionCode,
  type EmployeeSession,
} from "../../access/public.ts";
import { MoneyError } from "../../cash/public.ts";
import {
  isInputError,
  forbiddenResponse,
  jsonResponse,
  readBody,
  textOrNull,
  unauthorizedResponse,
  type Env,
} from "../../platform/public.ts";
import { SupplyError } from "../../supply/public.ts";
import { isRecord } from "../../platform/public.ts";

export type PurchaseSession = EmployeeSession;

export function allowed(session: PurchaseSession, action: ActionCode): boolean {
  return can(session.role, action) === "allow";
}

export { isRecord };

export function seesPrices(session: PurchaseSession): boolean {
  return (
    canOpenScreen(session.role, "purchase") &&
    allowed(session, "see_supplier_prices_and_payables")
  );
}

type Handler = (session: PurchaseSession) => Promise<Response>;

export async function withSession(
  env: Env,
  request: Request,
  gate: { screen: boolean; action?: ActionCode },
  handler: Handler,
): Promise<Response> {
  const session = await resolveEmployeeSession(env, request);
  if (!session) return unauthorizedResponse();
  if (gate.screen && !canOpenScreen(session.role, "purchase"))
    return forbiddenResponse();
  if (gate.action !== undefined && !allowed(session, gate.action))
    return forbiddenResponse();
  try {
    return await handler(session);
  } catch (error) {
    if (error instanceof SupplyError)
      return jsonResponse({ error: error.code }, error.status);
    if (error instanceof MoneyError)
      return jsonResponse({ error: error.code }, 400);
    if (isInputError(error)) return jsonResponse({ error: error.code }, 400);
    throw error;
  }
}

export { readBody, textOrNull as optionalText };

export function requiredReason(value: unknown): string {
  const reason = textOrNull(value);
  if (reason === null)
    throw new SupplyError("missing_reason", "this action carries a reason");
  return reason;
}

export { jsonResponse as json };
