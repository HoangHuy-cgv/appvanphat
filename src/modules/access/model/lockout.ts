export const LOCKOUT_THRESHOLD = 5;

const OUTCOMES = [
  "success",
  "wrong_password",
  "account_locked",
  "unlock",
  "inactive_refused",
] as const;

export type Outcome = (typeof OUTCOMES)[number];

export function parseOutcome(value: unknown): Outcome {
  const found = OUTCOMES.find((outcome) => outcome === value);
  if (found === undefined)
    throw new Error(`${String(value)} is not a sign-in outcome`);
  return found;
}

export function isLocked(outcomesNewestFirst: readonly Outcome[]): boolean {
  if (outcomesNewestFirst[0] === "unlock") return false;
  if (outcomesNewestFirst[0] === "account_locked") return true;
  let consecutive = 0;
  for (const outcome of outcomesNewestFirst) {
    if (outcome !== "wrong_password") break;
    consecutive += 1;
    if (consecutive >= LOCKOUT_THRESHOLD) return true;
  }
  return false;
}
