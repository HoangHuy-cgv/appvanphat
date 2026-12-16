import { describe, expect, it } from "vitest";

import type { CodecFail } from "./codec.ts";
import { asArray, asInteger, asRecord } from "./codec.ts";

class ShapeError extends Error {
  override readonly name = "ShapeError";
}

function fail(): CodecFail {
  return (message: string): never => {
    throw new ShapeError(message);
  };
}

function shapeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ShapeError);
    return (error as ShapeError).message;
  }
  throw new Error("expected the codec to fail");
}

describe("asRecord strict shape", () => {
  it("copies a plain object instead of aliasing it", () => {
    const input = { note: "hi" };
    const out = asRecord(input, fail());
    expect(out).toEqual({ note: "hi" });
    expect(out).not.toBe(input);
  });

  it.each([[null], [undefined], ["x"], [123], [true], [["a"]], [[1, 2]]])(
    "rejects %p instead of coercing it",
    (value) => {
      expect(() => asRecord(value, fail())).toThrow(ShapeError);
    },
  );

  it("rejects an array body instead of spreading it into {}", () => {
    const message = shapeOf(() => asRecord([{ productId: "p" }], fail()));
    expect(typeof message).toBe("string");
  });
});

describe("asArray strict shape", () => {
  it("keeps array entries in order", () => {
    expect(asArray([1, "a", null], fail())).toEqual([1, "a", null]);
  });

  it.each([[null], [undefined], ["x"], [123], [true], [{ length: 0 }]])(
    "rejects %p instead of wrapping it",
    (value) => {
      expect(() => asArray(value, fail())).toThrow(ShapeError);
    },
  );

  it("rejects a record with a lines-like shape", () => {
    expect(() => asArray({ length: 2 }, fail())).toThrow(ShapeError);
  });
});

describe("asInteger whole shape", () => {
  it.each([
    [0, 0],
    [7, 7],
    [-7, -7],
    ["500000", 500_000],
    [" 42 ", 42],
  ])("accepts %p as %p", (value, expected) => {
    expect(asInteger(value, fail())).toBe(expected);
  });

  it.each([
    ["fraction", 12.5],
    ["fraction string", "12.5"],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["-Infinity", Number.NEGATIVE_INFINITY],
    ["boolean true", true],
    ["empty string", ""],
    ["non-numeric string", "abc"],
    ["null", null],
    ["array", [2]],
    ["object", { n: 2 }],
  ])("rejects %s", (_label, value) => {
    expect(() => asInteger(value, fail())).toThrow(ShapeError);
  });

  it("leaves range checks to the domain fail closure", () => {
    expect(asInteger(0, fail())).toBe(0);
    expect(asInteger(-1, fail())).toBe(-1);
  });
});
