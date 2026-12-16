import { and, desc, eq, gte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { runChanges, type Env } from "../../platform/public.ts";
import {
  isLocked,
  LOCKOUT_THRESHOLD,
  parseOutcome,
  type Outcome,
} from "../model/lockout.ts";
import { employee, signInAttempt } from "../schema.ts";

const RECENT_ATTEMPT_LIMIT = 6;

/**
 * A phone locks after LOCKOUT_THRESHOLD wrong passwords inside this window;
 * failures older than the window stop counting, so the lock expires on its
 * own. A successful sign-in or a director unlock resets the count.
 */
export const LOCKOUT_WINDOW_MS = 15 * 60_000;

export function lockoutCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - LOCKOUT_WINDOW_MS);
}

/**
 * Canonical phone identity for lockout keys, employee lookup and attempt
 * records: separators are removed and the +84/84 country prefix becomes the
 * domestic trunk 0, so formatting variants of one number share one lock.
 */
export function normalizePhone(raw: string): string {
  const stripped = raw.replace(/[\s.\-()]/g, "");
  if (stripped.startsWith("+84")) return `0${stripped.slice(3)}`;
  if (stripped.startsWith("84") && stripped.length === 11) {
    return `0${stripped.slice(2)}`;
  }
  return stripped;
}

export function accessDb(env: Env) {
  return drizzle(env.DB, { schema: { employee, signInAttempt } });
}

export async function isPhoneLocked(env: Env, phone: string): Promise<boolean> {
  const recent = await accessDb(env)
    .select({ outcome: signInAttempt.outcome })
    .from(signInAttempt)
    .where(
      and(
        eq(signInAttempt.phone, normalizePhone(phone)),
        gte(signInAttempt.attemptedAt, lockoutCutoff()),
      ),
    )
    .orderBy(desc(signInAttempt.id))
    .limit(RECENT_ATTEMPT_LIMIT);
  return isLocked(recent.map((row) => parseOutcome(row.outcome)));
}

export async function lockedPhonesInWindow(env: Env): Promise<Set<string>> {
  const rows = await accessDb(env)
    .select({ phone: signInAttempt.phone, outcome: signInAttempt.outcome })
    .from(signInAttempt)
    .where(gte(signInAttempt.attemptedAt, lockoutCutoff()))
    .orderBy(desc(signInAttempt.id))
    .all();
  const recentByPhone = new Map<string, Outcome[]>();
  for (const row of rows) {
    const outcomes = recentByPhone.get(row.phone) ?? [];
    if (outcomes.length >= RECENT_ATTEMPT_LIMIT) continue;
    outcomes.push(parseOutcome(row.outcome));
    recentByPhone.set(row.phone, outcomes);
  }
  const locked = new Set<string>();
  for (const [phone, outcomes] of recentByPhone) {
    if (isLocked(outcomes)) locked.add(phone);
  }
  return locked;
}

export type SignInReservation =
  { reserved: true; attemptId: number } | { reserved: false };

/**
 * Atomically claims one sign-in guess slot for the phone: a single
 * conditional insert records a provisional wrong_password row only while
 * fewer than LOCKOUT_THRESHOLD wrong passwords sit inside the window since
 * the last success or unlock. Concurrent requests therefore cannot exceed
 * the threshold. The caller rewrites the outcome once the password check
 * settles (setAttemptOutcome); a crash mid-check fails closed as a wrong
 * password.
 */
export async function reserveSignInAttempt(
  env: Env,
  phone: string,
  employeeId: string | null,
  now: Date = new Date(),
): Promise<SignInReservation> {
  const phoneKey = normalizePhone(phone);
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const cutoffSeconds = Math.floor(lockoutCutoff(now).getTime() / 1000);
  const result = await env.DB.prepare(
    "insert into sign_in_attempt (phone, employee_id, outcome, attempted_at) " +
      "select ?, ?, 'wrong_password', ? " +
      "where (select count(*) from sign_in_attempt " +
      "where phone = ? and outcome = 'wrong_password' and attempted_at >= ? " +
      "and id > coalesce((select max(id) from sign_in_attempt " +
      "where phone = ? and outcome in ('success', 'unlock')), 0)) < ?",
  )
    .bind(
      phoneKey,
      employeeId,
      nowSeconds,
      phoneKey,
      cutoffSeconds,
      phoneKey,
      LOCKOUT_THRESHOLD,
    )
    .run();
  if (runChanges(result) !== 1) return { reserved: false };
  const meta = (result as { meta?: { last_row_id?: unknown } }).meta;
  const attemptId =
    meta !== null && typeof meta === "object"
      ? Number(meta.last_row_id ?? 0)
      : 0;
  return { reserved: true, attemptId };
}

export async function setAttemptOutcome(
  env: Env,
  attemptId: number,
  outcome: Outcome,
): Promise<void> {
  if (attemptId <= 0) return;
  await accessDb(env)
    .update(signInAttempt)
    .set({ outcome })
    .where(eq(signInAttempt.id, attemptId));
}
