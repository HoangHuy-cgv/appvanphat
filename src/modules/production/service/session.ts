import {
  can,
  canOpenScreen,
  resolveEmployeeSession,
  type ActionCode,
  type EmployeeSession,
} from "../../access/public.ts";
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
import { PREP_GATE_ERRORS } from "../model/material-prep.ts";
import { ProductionError } from "../model/production.ts";

export type ProductionSession = EmployeeSession;

export function allowed(
  session: ProductionSession,
  action: ActionCode,
): boolean {
  return can(session.role, action) === "allow";
}

type Handler = (session: ProductionSession) => Promise<Response>;

export async function withSession(
  env: Env,
  request: Request,
  gate: { screen: boolean; action?: ActionCode },
  handler: Handler,
): Promise<Response> {
  const session = await resolveEmployeeSession(env, request);
  if (!session) return unauthorizedResponse();
  if (gate.screen && !canOpenScreen(session.role, "production"))
    return forbiddenResponse();
  if (gate.action !== undefined && !allowed(session, gate.action))
    return forbiddenResponse();
  try {
    return await handler(session);
  } catch (error) {
    if (error instanceof ProductionError)
      return jsonResponse({ error: error.code }, error.status);
    if (error instanceof SupplyError)
      return jsonResponse({ error: error.code }, error.status);
    if (isInputError(error)) return jsonResponse({ error: error.code }, 400);
    if (error instanceof Error) {
      const gate = PREP_GATE_ERRORS.find((code) =>
        error.message.includes(code),
      );
      if (gate) return jsonResponse({ error: gate }, 400);
    }
    throw error;
  }
}

export { readBody, textOrNull as optionalText };

export { jsonResponse as json };
