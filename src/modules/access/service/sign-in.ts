import { inArray } from "drizzle-orm";

import type { Env } from "../../platform/public.ts";
import {
  handleAuth,
  jsonResponse,
  revokeUserSessions,
} from "../../platform/public.ts";
import { isFactoryRole } from "../model/roles.ts";
import type { Outcome } from "../model/lockout.ts";
import { employee, signInAttempt } from "../schema.ts";
import {
  accessDb,
  normalizePhone,
  reserveSignInAttempt,
  setAttemptOutcome,
} from "./attempt.ts";

async function recordAttempt(
  db: ReturnType<typeof accessDb>,
  phone: string,
  employeeId: string | null,
  outcome: Outcome,
): Promise<void> {
  await db
    .insert(signInAttempt)
    .values({ phone, employeeId, outcome, attemptedAt: new Date() });
}

function jsonError(status: number, error: string): Response {
  return jsonResponse({ error }, status);
}

function readCredentials(
  input: unknown,
): { phoneNumber: string; password: string } | null {
  if (input === null || typeof input !== "object") return null;
  if (!("phoneNumber" in input) || typeof input.phoneNumber !== "string")
    return null;
  if (!("password" in input) || typeof input.password !== "string") return null;
  return { phoneNumber: input.phoneNumber, password: input.password };
}

export async function signIn(env: Env, request: Request): Promise<Response> {
  let parsed: unknown = null;
  try {
    parsed = await request.clone().json();
  } catch {
    parsed = null;
  }
  const credentials = readCredentials(parsed);
  if (!credentials) return jsonError(400, "bad_request");
  const { phoneNumber } = credentials;
  const phone = normalizePhone(phoneNumber);
  const db = accessDb(env);
  const matched = await db
    .select({
      id: employee.id,
      userId: employee.userId,
      status: employee.status,
      role: employee.role,
    })
    .from(employee)
    .where(inArray(employee.phone, [phoneNumber, phone]))
    .get();
  const reservation = await reserveSignInAttempt(
    env,
    phone,
    matched?.id ?? null,
  );
  if (!reservation.reserved) {
    await recordAttempt(db, phone, null, "account_locked");
    return jsonError(423, "account_locked");
  }
  const attemptId = reservation.attemptId;
  const response = await handleAuth(env, request);
  const usable =
    matched !== undefined &&
    matched.status === "active" &&
    !isFactoryRole(matched.role);
  if (response.status === 200 && usable) {
    await setAttemptOutcome(env, attemptId, "success");
    return response;
  }
  if (response.status === 200) {
    await setAttemptOutcome(env, attemptId, "inactive_refused");
    if (matched) await revokeUserSessions(env, matched.userId);
  }
  return jsonResponse(
    {
      error: "wrong_credentials",
      message: "Số điện thoại hoặc mật khẩu không đúng",
    },
    401,
  );
}
