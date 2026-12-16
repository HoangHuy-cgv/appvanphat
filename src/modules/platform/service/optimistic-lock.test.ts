import { describe, expect, it } from "vitest";

import {
  CONCURRENT_EDIT_CODE,
  isStaleVersion,
  parseVersionToken,
  staleEditResponse,
} from "./optimistic-lock.ts";

const CURRENT = new Date("2026-01-15T08:30:00.000Z");

describe("parseVersionToken", () => {
  it("treats a missing token as absent for backwards compatibility", () => {
    expect(parseVersionToken(undefined)).toBeNull();
    expect(parseVersionToken(null)).toBeNull();
    expect(parseVersionToken("")).toBeNull();
  });

  it("treats an unparsable token as absent instead of rejecting old callers", () => {
    expect(parseVersionToken("not-a-date")).toBeNull();
    expect(parseVersionToken(Number.NaN)).toBeNull();
  });

  it("reads an ISO instant and an epoch-millis token to the same millisecond", () => {
    expect(parseVersionToken("2026-01-15T08:30:00.000Z")).toBe(
      CURRENT.getTime(),
    );
    expect(parseVersionToken(CURRENT.getTime())).toBe(CURRENT.getTime());
    expect(parseVersionToken(String(CURRENT.getTime()))).toBe(
      CURRENT.getTime(),
    );
  });
});

describe("isStaleVersion", () => {
  it("lets an omitted token through so existing callers keep working", () => {
    expect(isStaleVersion(undefined, CURRENT)).toBe(false);
  });

  it("accepts a fresh token that matches the stored row", () => {
    expect(isStaleVersion(CURRENT.toISOString(), CURRENT)).toBe(false);
    expect(isStaleVersion(CURRENT.getTime(), CURRENT)).toBe(false);
  });

  it("flags a token older than the stored row as a concurrent edit", () => {
    const older = new Date(CURRENT.getTime() - 60_000);
    expect(isStaleVersion(older.toISOString(), CURRENT)).toBe(true);
  });

  it("lets the edit through when the stored row carries no timestamp", () => {
    expect(isStaleVersion("2026-01-01T00:00:00.000Z", null)).toBe(false);
  });
});

describe("staleEditResponse", () => {
  it("returns null for a fresh or omitted token", () => {
    expect(staleEditResponse(undefined, CURRENT)).toBeNull();
    expect(staleEditResponse(CURRENT.toISOString(), CURRENT)).toBeNull();
  });

  it("rejects a stale edit with 409 and the registered concurrent_edit refusal", async () => {
    const response = staleEditResponse("2026-01-01T00:00:00.000Z", CURRENT);
    expect(response).not.toBeNull();
    expect(response?.status).toBe(409);
    expect(await response?.json()).toEqual({ error: CONCURRENT_EDIT_CODE });
    expect(CONCURRENT_EDIT_CODE).toBe("concurrent_edit");
  });
});
