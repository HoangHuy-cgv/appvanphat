import { describe, expect, it } from "vitest";

import { updatedAtOf } from "./products.ts";

describe("updatedAtOf", () => {
  it("reads the version token from a request object", () => {
    expect(updatedAtOf({ updatedAt: "2026-01-15T08:30:00.000Z" })).toBe(
      "2026-01-15T08:30:00.000Z",
    );
    expect(updatedAtOf({ updatedAt: 1768465800000 })).toBe(1768465800000);
  });

  it("returns undefined when the object carries no token", () => {
    expect(updatedAtOf({})).toBeUndefined();
    expect(updatedAtOf({ name: "Tên mới" })).toBeUndefined();
  });

  it("returns undefined for bodies that are not objects", () => {
    expect(updatedAtOf(null)).toBeUndefined();
    expect(updatedAtOf(undefined)).toBeUndefined();
    expect(updatedAtOf("2026-01-15T08:30:00.000Z")).toBeUndefined();
    expect(updatedAtOf(42)).toBeUndefined();
    expect(
      updatedAtOf([{ updatedAt: "2026-01-15T08:30:00.000Z" }]),
    ).toBeUndefined();
  });
});
