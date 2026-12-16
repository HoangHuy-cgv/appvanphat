import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Actor, ApiGate, Env } from "../../platform/public.ts";
import {
  jsonResponse,
  MIN_PASSWORD_LENGTH,
  readSession,
  recordChange,
} from "../../platform/public.ts";
import { employee } from "../schema.ts";
import { setGuardedAuth, type GuardedAuth } from "./request-auth.ts";

const MUST_CHANGE_PASSWORD = "must_change_password";

export const WEAK_PASSWORD = "weak_password";

export function passwordTooWeak(password: unknown): boolean {
  return typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH;
}

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { employee } });
}

async function readGuardedAuth(
  env: Env,
  request: Request,
): Promise<GuardedAuth> {
  const actor = await readSession(env, request);
  if (!actor) return { actor: null, employee: null };
  const row = await dbFor(env)
    .select({
      id: employee.id,
      name: employee.name,
      role: employee.role,
      status: employee.status,
      mustChangePassword: employee.mustChangePassword,
    })
    .from(employee)
    .where(eq(employee.userId, actor.userId))
    .get();
  return { actor, employee: row ?? null };
}

export const passwordGuard: ApiGate = async (context, next) => {
  const request = context.req.raw;
  const auth = await readGuardedAuth(context.env, request);
  if (auth.employee && auth.employee.status !== "active") {
    return jsonResponse({ error: "inactive_employee" }, 403);
  }
  if (auth.employee?.mustChangePassword) {
    return jsonResponse({ error: MUST_CHANGE_PASSWORD }, 409);
  }
  setGuardedAuth(request, auth);
  await next();
  return;
};

export async function clearPasswordChangeRequired(
  env: Env,
  userId: string,
  actor: Actor | null = null,
): Promise<void> {
  const row = await dbFor(env)
    .select({
      id: employee.id,
      mustChangePassword: employee.mustChangePassword,
    })
    .from(employee)
    .where(eq(employee.userId, userId))
    .get();
  if (!row || !row.mustChangePassword) return;
  await dbFor(env)
    .update(employee)
    .set({ mustChangePassword: false })
    .where(eq(employee.userId, userId));
  await recordChange(env, actor, {
    entity: "employee",
    entityId: row.id,
    field: "must_change_password",
    before: "true",
    after: "false",
  });
}
