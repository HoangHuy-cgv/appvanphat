import type { CodecFail } from "./codec.ts";

export const MICROS = 1_000_000;

export function requiredMicros(
  bomQuantityMicros: number,
  producedMicros: number,
): number {
  if (producedMicros <= 0) return 0;
  return Math.round((bomQuantityMicros * producedMicros) / MICROS);
}

export function parseMicrosQuantity(
  value: unknown,
  options: {
    allowZero?: boolean;
    wholeOnly?: boolean;
    fail: CodecFail;
  },
): number {
  const allowZero = options.allowZero ?? false;
  const wholeOnly = options.wholeOnly ?? false;
  const fail = options.fail;
  const num = typeof value === "string" ? Number(value.trim()) : value;
  if (
    typeof num !== "number" ||
    !Number.isFinite(num) ||
    num < 0 ||
    (!allowZero && num === 0)
  ) {
    return fail("quantity must be a finite number above zero");
  }
  const scaled = num * MICROS;
  const micros = Math.round(scaled);
  if (!allowZero && micros <= 0) {
    return fail("quantity must be a finite number above zero");
  }
  if (Math.abs(scaled - micros) > 1e-4) {
    return fail("quantity supports at most 6 decimal places");
  }
  if (wholeOnly && micros % MICROS !== 0) {
    return fail("a whole-unit quantity must be an integer");
  }
  if (!Number.isSafeInteger(micros)) {
    return fail("quantity exceeds the safe integer limit");
  }
  return micros;
}
