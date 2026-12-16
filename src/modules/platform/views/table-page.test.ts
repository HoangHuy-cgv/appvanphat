import { describe, expect, it } from "vitest";

import { nextPageSearchParams, parsePageParam } from "./table-page.ts";

describe("parsePageParam", () => {
  it("accepts positive integer page strings", () => {
    expect(parsePageParam("1")).toBe(1);
    expect(parsePageParam("4")).toBe(4);
  });

  it("falls back to 1 for null, empty, zero, negative, fractional, or non-numeric values", () => {
    for (const raw of [null, "", "0", "-2", "abc", "1.5"]) {
      expect(parsePageParam(raw)).toBe(1);
    }
  });
});

describe("nextPageSearchParams", () => {
  it("deletes page when page <= 1 while preserving other params", () => {
    const prev = new URLSearchParams("tab=products&q=tui&open=SP-1&page=3");

    const pageOne = nextPageSearchParams(prev, 1);
    expect(pageOne.get("page")).toBeNull();
    expect(pageOne.get("tab")).toBe("products");
    expect(pageOne.get("q")).toBe("tui");
    expect(pageOne.get("open")).toBe("SP-1");

    const pageZero = nextPageSearchParams(prev, 0);
    expect(pageZero.get("page")).toBeNull();
    expect(pageZero.get("tab")).toBe("products");
    expect(pageZero.get("q")).toBe("tui");
    expect(pageZero.get("open")).toBe("SP-1");
  });

  it("sets page when page > 1 while preserving other params", () => {
    const prev = new URLSearchParams("tab=products&q=tui&open=SP-1");

    const next = nextPageSearchParams(prev, 4);
    expect(next.get("page")).toBe("4");
    expect(next.get("tab")).toBe("products");
    expect(next.get("q")).toBe("tui");
    expect(next.get("open")).toBe("SP-1");
    expect(prev.get("page")).toBeNull();
  });
});
