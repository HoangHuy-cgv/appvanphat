import {
  assertCodeValue,
  CodeError,
  formatCode,
  MASTER_LIMIT,
  resolveSeries,
  type CodeRequest,
  type MasterPrefix,
} from "../model/code.ts";
import type { Env } from "./auth.ts";

type AllocatedCode = { code: string; series: string; value: number };

const FIND_ALLOCATION =
  "select value from code_allocation where series = ? and request_id = ?";
const CURRENT_VALUE =
  "select coalesce(max(value), 0) as value from code_allocation where series = ?";
const INSERT_ALLOCATION =
  "insert into code_allocation (series, request_id, value, allocated_at) " +
  "values (?, ?, (select coalesce(max(value), 0) + 1 from code_allocation where series = ?), ?) " +
  "on conflict do nothing";

const MAX_ATTEMPTS = 3;

const RESERVE_VALUE =
  "insert into code_allocation (series, request_id, value, allocated_at) " +
  "values (?, ?, ?, ?) on conflict do nothing";

export async function reserveSeriesValues(
  env: Env,
  input: {
    series: MasterPrefix;
    values: number[];
    requester: string;
    at?: Date;
  },
): Promise<void> {
  const at = input.at ?? new Date();
  const allocatedAt = Math.floor(at.getTime() / 1000);
  for (const value of input.values) {
    const reserved = assertCodeValue(input.series, MASTER_LIMIT, value);
    const requestId = requireRequestId(
      `${input.requester}:${String(reserved)}`,
    );
    await env.DB.prepare(RESERVE_VALUE)
      .bind(input.series, requestId, reserved, allocatedAt)
      .run();
  }
}

function requireRequestId(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new CodeError(
      "invalid_request",
      "a code needs the id of the action that asks for it",
    );
  }
  if (value.length > 200) {
    throw new CodeError(
      "invalid_request",
      "a request id is at most 200 characters",
    );
  }
  return value;
}

async function find(
  env: Env,
  series: string,
  requestId: string,
): Promise<number | null> {
  const row = await env.DB.prepare(FIND_ALLOCATION)
    .bind(series, requestId)
    .first<{ value: number }>();
  return row === null ? null : Number(row.value);
}

async function currentValue(env: Env, series: string): Promise<number> {
  const row = await env.DB.prepare(CURRENT_VALUE)
    .bind(series)
    .first<{ value: number }>();
  return row === null ? 0 : Number(row.value);
}

export async function allocateCode(
  env: Env,
  input: { request: CodeRequest; requestId: string; at?: Date },
): Promise<AllocatedCode> {
  const at = input.at ?? new Date();
  const series = resolveSeries(input.request, at);
  const requestId = requireRequestId(input.requestId);
  const allocatedAt = Math.floor(at.getTime() / 1000);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const stored = await find(env, series.key, requestId);
    if (stored !== null) {
      return {
        code: formatCode(series, stored),
        series: series.key,
        value: stored,
      };
    }
    if ((await currentValue(env, series.key)) >= series.limit) {
      throw new CodeError(
        "series_exhausted",
        `${series.key} holds ${series.limit} codes`,
      );
    }
    await env.DB.prepare(INSERT_ALLOCATION)
      .bind(series.key, requestId, series.key, allocatedAt)
      .run();
  }

  const stored = await find(env, series.key, requestId);
  if (stored !== null) {
    return {
      code: formatCode(series, stored),
      series: series.key,
      value: stored,
    };
  }
  throw new CodeError(
    "allocation_failed",
    `${series.key} did not issue a code for ${requestId}`,
  );
}
