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
import { SalesError } from "../../sales/public.ts";
import { SupplyError } from "../../supply/public.ts";
import { InventoryError } from "../model/inventory.ts";

export type InventorySession = EmployeeSession;

export function allowed(
  session: InventorySession,
  action: ActionCode,
): boolean {
  return can(session.role, action) === "allow";
}

type Handler = (session: InventorySession) => Promise<Response>;

export async function withSession(
  env: Env,
  request: Request,
  gate: { screen: boolean; action?: ActionCode },
  handler: Handler,
): Promise<Response> {
  const session = await resolveEmployeeSession(env, request);
  if (!session) return unauthorizedResponse();
  if (gate.screen && !canOpenScreen(session.role, "inventory"))
    return forbiddenResponse();
  if (gate.action !== undefined && !allowed(session, gate.action))
    return forbiddenResponse();
  try {
    return await handler(session);
  } catch (error) {
    if (error instanceof InventoryError)
      return jsonResponse({ error: error.code }, error.status);
    if (error instanceof SupplyError)
      return jsonResponse({ error: error.code }, error.status);
    if (error instanceof SalesError)
      return jsonResponse({ error: error.code }, error.status);
    if (error instanceof MoneyError)
      return jsonResponse({ error: error.code }, 400);
    if (isInputError(error)) return jsonResponse({ error: error.code }, 400);
    throw error;
  }
}

export { readBody, textOrNull as optionalText };

export { jsonResponse as json };
