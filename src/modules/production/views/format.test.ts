import { describe, expect, it } from "vitest";

import { errorText, formatQuantity, unitText } from "./format.ts";

describe("production format helpers", () => {
  it("labels known units and keeps unknown units verbatim", () => {
    expect(unitText("meter")).not.toBe("");
    expect(unitText("kg")).not.toBe("");
    expect(unitText("piece")).not.toBe("");
    expect(unitText("roll")).not.toBe("");
    expect(unitText("box")).toBe("box");
  });

  it("formats quantities with their unit", () => {
    expect(formatQuantity(1250.5, "meter")).toContain("1.250,5");
    expect(formatQuantity(0, "piece")).toContain("0");
  });

  it("maps error codes and falls back for unknown or missing codes", () => {
    expect(errorText("concurrent_edit")).not.toBe("concurrent_edit");
    expect(errorText("stage_not_found")).not.toBe("");
    expect(errorText("not_a_real_code")).toBe(
      errorText("unknown_error_marker_that_is_also_missing"),
    );
    expect(errorText(null)).toBe(
      errorText("unknown_error_marker_that_is_also_missing"),
    );
    expect(errorText(undefined)).toBe(errorText(null));
  });
});
