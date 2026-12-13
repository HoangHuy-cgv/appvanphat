import { describe, expect, it } from "vitest";

import {
  applyLineChange,
  isAccessoryStep,
  lineCounts,
  parseQuantityMicros,
  proratedRequirement,
  productUnit,
  stepPlan,
  suggestLaminateTargetMicros,
  unusedMicros,
  ProductionError,
} from "./production.ts";

const base = {
  origin: "sales" as const,
  productGroup: "laminated_pouch",
  route: "in_house",
  closure: "open",
  handleType: "none",
  hasTag: false,
};

describe("work step plan", () => {
  it("runs cut then the accessories of an in-house pouch", () => {
    expect(
      stepPlan({
        ...base,
        closure: "spout",
        handleType: "fit_handle",
        hasTag: true,
      }),
    ).toEqual(["cut", "fit_spout", "fit_handle", "fit_tag"]);
  });

  it("runs one laminate step for a roll", () => {
    expect(
      stepPlan({ ...base, productGroup: "laminated_roll", route: null }),
    ).toEqual(["laminate"]);
  });

  it("runs cut for a stock replenishment run", () => {
    expect(
      stepPlan({ ...base, origin: "stock", productGroup: "tui_ngcs" }),
    ).toEqual(["cut"]);
  });

  it("refuses a laminated pouch with no route", () => {
    expect(() => stepPlan({ ...base, route: null })).toThrow(ProductionError);
    expect(() => stepPlan({ ...base, route: null })).toThrow("needs its route");
  });

  it("refuses a plan with no workshop step", () => {
    expect(() => stepPlan({ ...base, route: "trading" })).toThrow(
      "no workshop step",
    );
  });
});

describe("quantities", () => {
  it("keeps a piece quantity whole and allows metres to carry decimals", () => {
    expect(parseQuantityMicros("1000", "piece")).toBe(1_000_000_000);
    expect(() => parseQuantityMicros("1.5", "piece")).toThrow(
      "a whole-unit quantity must be an integer",
    );
    expect(parseQuantityMicros("1200.5", "meter")).toBe(1_200_500_000);
    expect(parseQuantityMicros("0", "meter", true)).toBe(0);
    expect(() => parseQuantityMicros("0", "meter")).toThrow("above zero");
  });

  it("reads the product unit from the product group", () => {
    expect(productUnit("laminated_roll")).toBe("meter");
    expect(productUnit("single_film_pouch")).toBe("kg");
    expect(productUnit("tui_ngcs")).toBe("piece");
  });

  it("prorates the plan by the produced output", () => {
    expect(proratedRequirement(1_200_000_000, 900_000_000, 1_000_000_000)).toBe(
      1_080_000_000,
    );
    expect(proratedRequirement(1_200_000_000, 0, 1_000_000_000)).toBe(0);
    expect(unusedMicros(1_200_000_000, 1_080_000_000)).toBe(120_000_000);
    expect(unusedMicros(1_000, 1_080)).toBe(0);
  });
});

describe("line production report", () => {
  it("treats spout, handle, and tag as the accessory steps and nothing else", () => {
    expect(isAccessoryStep("fit_spout")).toBe(true);
    expect(isAccessoryStep("fit_handle")).toBe(true);
    expect(isAccessoryStep("fit_tag")).toBe(true);
    expect(isAccessoryStep("cut")).toBe(false);
    expect(isAccessoryStep("laminate")).toBe(false);
  });

  it("sums produced output over live work orders and counts only the open ones", () => {
    expect(
      lineCounts([
        { state: "done", producedMicros: 800_000_000 },
        { state: "in_progress", producedMicros: 100_000_000 },
        { state: "draft", producedMicros: 0 },
        { state: "cancel", producedMicros: 500_000_000 },
      ]),
    ).toEqual({ producedMicros: 900_000_000, openWorkOrders: 2 });
  });

  it("opens, closes, and corrects one line without losing the other count", () => {
    const opened = applyLineChange(
      { producedMicros: 0, openWorkOrders: 0 },
      { kind: "open" },
    );
    expect(opened).toEqual({ producedMicros: 0, openWorkOrders: 1 });
    const reported = applyLineChange(opened, {
      kind: "output",
      deltaMicros: 900_000_000,
    });
    expect(reported).toEqual({
      producedMicros: 900_000_000,
      openWorkOrders: 1,
    });
    const corrected = applyLineChange(reported, {
      kind: "output",
      deltaMicros: -100_000_000,
    });
    expect(corrected).toEqual({
      producedMicros: 800_000_000,
      openWorkOrders: 1,
    });
    expect(applyLineChange(corrected, { kind: "close" })).toEqual({
      producedMicros: 800_000_000,
      openWorkOrders: 0,
    });
    expect(
      applyLineChange(
        { producedMicros: 0, openWorkOrders: 0 },
        { kind: "close" },
      ),
    ).toEqual({
      producedMicros: 0,
      openWorkOrders: 0,
    });
  });
});

describe("suggestLaminateTargetMicros", () => {
  it("converts the run size through the cut pitch into metres", () => {
    expect(suggestLaminateTargetMicros(40_000_000_000, 100)).toBe(
      4_000_000_000,
    );
    expect(suggestLaminateTargetMicros(1_000_000, 100)).toBe(100_000);
  });

  it("returns null without a usable cut pitch or run size", () => {
    expect(suggestLaminateTargetMicros(40_000_000_000, null)).toBeNull();
    expect(suggestLaminateTargetMicros(40_000_000_000, 0)).toBeNull();
    expect(suggestLaminateTargetMicros(0, 100)).toBeNull();
  });
});
