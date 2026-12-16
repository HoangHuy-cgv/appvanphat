import { describe, expect, it } from "vitest";

import type { Env } from "./auth.ts";
import {
  runBatchChanges,
  runChanges,
  tryClaimIdempotencyKey,
  type RunResult,
} from "./idempotency.ts";

describe("runChanges", () => {
  it("reads the change count from a run result", () => {
    const result: RunResult = { meta: { changes: 1 } };
    expect(runChanges(result)).toBe(1);
    expect(runChanges({ meta: { changes: 0 } })).toBe(0);
    expect(runChanges({ meta: { changes: "2" } })).toBe(2);
  });

  it("treats a missing result or meta as zero changes", () => {
    expect(runChanges(undefined)).toBe(0);
    expect(runChanges(null)).toBe(0);
    expect(runChanges({})).toBe(0);
    expect(runChanges({ meta: undefined })).toBe(0);
    expect(runChanges({ meta: { changes: undefined } })).toBe(0);
    expect(runChanges("not a result")).toBe(0);
  });

  it.each([
    ["null result", null],
    ["undefined result", undefined],
    ["string result", "not a result"],
    ["array result", []],
    ["array result with entries", [{ meta: { changes: 3 } }]],
  ])("returns exactly 0 for %s", (_label, result) => {
    expect(runChanges(result)).toBe(0);
  });

  it.each([
    ["meta missing", {}],
    ["meta null", { meta: null }],
    ["meta string", { meta: "meta" }],
    ["meta undefined", { meta: undefined }],
  ])("returns exactly 0 when %s", (_label, result) => {
    expect(runChanges(result)).toBe(0);
  });

  it.each([
    ["changes 2", 2, 2],
    ["changes 0", 0, 0],
    ["changes '2'", "2", 2],
    ["changes '0'", "0", 0],
  ])("counts %s as exactly %p", (_label, changes, expected) => {
    expect(runChanges({ meta: { changes } })).toBe(expected);
  });

  it.each([
    ["changes undefined", undefined],
    ["changes null", null],
    ["changes 'abc'", "abc"],
    ["changes ''", ""],
    ["changes NaN", Number.NaN],
    ["changes Infinity", Number.POSITIVE_INFINITY],
    ["changes -Infinity", Number.NEGATIVE_INFINITY],
    ["changes -1", -1],
    ["changes 1.5", 1.5],
    ["changes '1.5'", "1.5"],
    ["changes true", true],
    ["changes {}", {}],
  ])("returns exactly 0 for %s, never NaN or Infinity", (_label, changes) => {
    expect(runChanges({ meta: { changes } })).toBe(0);
  });
});

describe("runBatchChanges", () => {
  it("reads the change count at the requested index", () => {
    const results: RunResult[] = [
      { meta: { changes: 0 } },
      { meta: { changes: 1 } },
    ];
    expect(runBatchChanges(results, 0)).toBe(0);
    expect(runBatchChanges(results, 1)).toBe(1);
  });

  it("treats a missing batch or index as zero changes", () => {
    expect(runBatchChanges(undefined, 0)).toBe(0);
    expect(runBatchChanges([], 0)).toBe(0);
    expect(runBatchChanges([{ meta: { changes: 1 } }], 5)).toBe(0);
  });

  it("returns exactly 0 when results is undefined or the index is missing", () => {
    expect(runBatchChanges(undefined, 0)).toBe(0);
    expect(runBatchChanges(undefined, 3)).toBe(0);
    expect(runBatchChanges([], 0)).toBe(0);
    expect(runBatchChanges([{ meta: { changes: 1 } }], 1)).toBe(0);
    expect(runBatchChanges([{ meta: { changes: 1 } }], -1)).toBe(0);
  });

  it("applies the same guard to batch entries", () => {
    expect(runBatchChanges([{ meta: { changes: "abc" } }], 0)).toBe(0);
    expect(runBatchChanges([{ meta: { changes: Number.NaN } }], 0)).toBe(0);
    expect(
      runBatchChanges([{ meta: { changes: Number.POSITIVE_INFINITY } }], 0),
    ).toBe(0);
    expect(runBatchChanges([{ meta: { changes: true } }], 0)).toBe(0);
    expect(runBatchChanges([{ meta: { changes: 1.5 } }], 0)).toBe(0);
    expect(runBatchChanges([{ meta: { changes: "2" } }], 0)).toBe(2);
  });
});

function envReturningChanges(changes: unknown): Env {
  return {
    DB: {
      prepare: () => ({
        bind: () => ({
          run: async () => ({ meta: { changes } }),
        }),
      }),
    },
  } as unknown as Env;
}

describe("tryClaimIdempotencyKey regression (guarded runChanges)", () => {
  it("treats exactly 1 change as claimed", async () => {
    await expect(
      tryClaimIdempotencyKey(envReturningChanges(1), {
        route: "/test",
        resourceId: "r1",
        key: "k1",
      }),
    ).resolves.toBe(true);
    await expect(
      tryClaimIdempotencyKey(envReturningChanges("1"), {
        route: "/test",
        resourceId: "r1",
        key: "k1",
      }),
    ).resolves.toBe(true);
  });

  it.each([
    ["changes 0", 0],
    ["changes 2", 2],
    ["changes NaN", Number.NaN],
    ["changes Infinity", Number.POSITIVE_INFINITY],
    ["changes 'abc'", "abc"],
    ["changes ''", ""],
    ["changes -1", -1],
    ["changes 1.5", 1.5],
    ["changes true", true],
    ["changes {}", {}],
    ["changes null", null],
    ["changes undefined", undefined],
  ])("treats %s as not claimed", async (_label, changes) => {
    await expect(
      tryClaimIdempotencyKey(envReturningChanges(changes), {
        route: "/test",
        resourceId: "r1",
        key: "k1",
      }),
    ).resolves.toBe(false);
  });
});
