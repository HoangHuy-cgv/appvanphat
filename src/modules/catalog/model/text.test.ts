import { describe, expect, it } from "vitest";

import { optionalText } from "./text.ts";

describe("optionalText strict shape", () => {
  it.each([[12345], [{ x: 1 }], [["a"]], [true]])(
    "rejects %p with invalid_text instead of null",
    (value) => {
      let shape: { code?: unknown; name?: unknown; status?: unknown } | null =
        null;
      try {
        optionalText(value);
      } catch (error) {
        shape = error as { code?: unknown; name?: unknown; status?: unknown };
      }
      expect(shape?.name).toBe("InputError");
      expect(shape?.code).toBe("invalid_text");
      expect(shape?.status).toBe(400);
    },
  );

  it("keeps omitted and blank values as null", () => {
    expect(optionalText(undefined)).toBeNull();
    expect(optionalText(null)).toBeNull();
    expect(optionalText("")).toBeNull();
    expect(optionalText("   ")).toBeNull();
  });

  it("trims kept text", () => {
    expect(optionalText("  hi  ")).toBe("hi");
  });
});
