import { readSession, type Actor, type Env } from "../../platform/public.ts";
import { isFactoryRole, parseRoleCode, type Role } from "../model/roles.ts";
import { readEmployeeByUserId } from "./employee.ts";
import { guardedAuthOf } from "./request-auth.ts";

export type EmployeeSession = { actor: Actor; role: Role; employeeId: string };

export async function resolveEmployeeSession(
  env: Env,
  request: Request,
): Promise<EmployeeSession | null> {
  const guarded = guardedAuthOf(request);
  if (guarded !== undefined) {
    if (guarded.actor === null || guarded.employee === null) return null;
    if (isFactoryRole(guarded.employee.role)) return null;
    return {
      actor: guarded.actor,
      role: parseRoleCode(guarded.employee.role),
      employeeId: guarded.employee.id,
    };
  }
  const actor = await readSession(env, request);
  if (!actor) return null;
  const employee = await readEmployeeByUserId(env, actor.userId);
  if (!employee) return null;
  return { actor, role: employee.role, employeeId: employee.id };
}
