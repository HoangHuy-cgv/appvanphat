import type { Env } from "./auth.ts";
import { isRecord } from "../model/record.ts";

const IDEMPOTENCY_SERIES = "idempotency";
const MAX_REQUEST_ID = 200;
const CLAIM_ATTEMPTS = 5;

function idempotencyRequestId(
  route: string,
  resourceId: string,
  key: string,
): string {
  const combined = `${route}:${resourceId}:${key}`;
  if (combined.length <= MAX_REQUEST_ID) return combined;
  let hash = 0;
  for (let index = 0; index < combined.length; index += 1) {
    hash = (hash * 31 + combined.charCodeAt(index)) >>> 0;
  }
  return `${combined.slice(0, MAX_REQUEST_ID - 9)}:${hash.toString(16)}`;
}

export function readIdempotencyKey(request: Request): string | null {
  const raw = request.headers.get("idempotency-key");
  if (raw === null) return null;
  const key = raw.trim();
  return key === "" ? null : key;
}

export type RunResult = { meta?: { changes: unknown } };

export function runChanges(result: unknown): number {
  if (!isRecord(result)) return 0;
  const meta = result.meta;
  if (!isRecord(meta)) return 0;
  const raw = meta.changes;
  if (typeof raw !== "number" && typeof raw !== "string") return 0;
  if (typeof raw === "string" && raw.trim() === "") return 0;
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 0) return 0;
  return count === 0 ? 0 : count;
}

export function runBatchChanges(
  results: readonly unknown[] | undefined,
  index: number,
): number {
  return runChanges(results?.[index]);
}

export async function tryClaimIdempotencyKey(
  env: Env,
  input: { route: string; resourceId: string; key: string; at?: Date },
): Promise<boolean> {
  const key = input.key.trim();
  if (key === "") return true;
  const requestId = idempotencyRequestId(input.route, input.resourceId, key);
  const allocatedAt = Math.floor((input.at ?? new Date()).getTime() / 1000);
  for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt += 1) {
    const value = Math.floor(Math.random() * 2 ** 31) + 1;
    try {
      const result = await env.DB.prepare(
        "insert into code_allocation (series, request_id, value, allocated_at) " +
          "values (?, ?, ?, ?) on conflict do nothing",
      )
        .bind(IDEMPOTENCY_SERIES, requestId, value, allocatedAt)
        .run();
      return runChanges(result) === 1;
    } catch {
      continue;
    }
  }
  return false;
}
