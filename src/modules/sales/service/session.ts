import {
  can,
  canOpenScreen,
  resolveEmployeeSession,
  type ActionCode,
  type EmployeeSession,
  type Role,
} from "../../access/public.ts";

import { readRequestJson } from "../../platform/public.ts";

export {
  forbiddenResponse as forbidden,
  jsonResponse as json,
  unauthorizedResponse as unauthorized,
} from "../../platform/public.ts";

export type SalesSession = EmployeeSession;
export const sessionFor = resolveEmployeeSession;

export function ownOrder(
  role: string,
  employeeId: string,
  salespersonId: string | null,
): boolean {
  if (role !== "sales") return true;
  return salespersonId !== null && salespersonId === employeeId;
}

export function jsonRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object") return null;
  return { ...value };
}

export async function readJsonRecord(
  request: Request,
): Promise<Record<string, unknown> | null> {
  return jsonRecord(await readRequestJson(request));
}

export function mayOpen(role: Role): boolean {
  return canOpenScreen(role, "sales");
}

export function mayOpenQuotations(role: Role): boolean {
  return canOpenScreen(role, "quotations");
}

export function allowed(session: SalesSession, action: ActionCode): boolean {
  return mayOpen(session.role) && can(session.role, action) === "allow";
}

export function allowedOnQuotations(
  session: SalesSession,
  action: ActionCode,
): boolean {
  return (
    mayOpenQuotations(session.role) && can(session.role, action) === "allow"
  );
}
