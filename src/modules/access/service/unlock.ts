import { inArray } from "drizzle-orm";

import type { Env } from "../../platform/public.ts";
import {
  jsonResponse as json,
  readRequestJson,
  recordChange,
  unauthorizedResponse as unauthorized,
} from "../../platform/public.ts";
import { can, type ActionCode } from "../model/permissions.ts";
import { employee, signInAttempt } from "../schema.ts";
import { accessDb, isPhoneLocked, normalizePhone } from "./attempt.ts";
import { resolveEmployeeSession } from "./session.ts";

const UNLOCK_ACTION: ActionCode = "unlock_locked_account";

function readPhone(input: unknown): string | null {
  if (input === null || typeof input !== "object") return null;
  if (!("phone" in input) || typeof input.phone !== "string") return null;
  const phone = input.phone.trim();
  return phone === "" ? null : phone;
}

export async function unlockAccount(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await resolveEmployeeSession(env, request);
  if (!session) return unauthorized();
  if (can(session.role, UNLOCK_ACTION) !== "allow") {
    return json({ error: "no_permission", action: UNLOCK_ACTION }, 403);
  }
  const db = accessDb(env);
  const rawPhone = readPhone(await readRequestJson(request));
  if (rawPhone === null) return json({ error: "bad_request" }, 400);
  const phone = normalizePhone(rawPhone);
  if (!(await isPhoneLocked(env, phone))) return json({ unlocked: false }, 200);
  const target = await db
    .select({ id: employee.id })
    .from(employee)
    .where(inArray(employee.phone, [rawPhone, phone]))
    .get();
  await db.insert(signInAttempt).values({
    phone,
    employeeId: target?.id ?? null,
    outcome: "unlock",
    attemptedAt: new Date(),
  });
  await recordChange(env, session.actor, {
    entity: "employee",
    entityId: target?.id ?? phone,
    field: "lockout",
    before: "locked",
    after: "unlocked",
  });
  return json({ unlocked: true }, 200);
}
