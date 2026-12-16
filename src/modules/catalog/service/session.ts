import {
  can,
  canOpenScreen,
  resolveEmployeeSession,
  type ActionCode,
  type EmployeeSession,
  type Role,
} from "../../access/public.ts";

export {
  forbiddenResponse as forbidden,
  jsonResponse as json,
  readRequestJson as readJson,
  unauthorizedResponse as unauthorized,
} from "../../platform/public.ts";

type CatalogSession = EmployeeSession;
export const sessionFor = resolveEmployeeSession;

export function mayOpen(role: Role): boolean {
  return canOpenScreen(role, "catalog");
}

export function mayManageCatalog(role: Role): boolean {
  return (
    role === "director" || role === "workshop_manager" || role === "accountant"
  );
}

export function allowed(session: CatalogSession, action: ActionCode): boolean {
  return mayOpen(session.role) && can(session.role, action) === "allow";
}
