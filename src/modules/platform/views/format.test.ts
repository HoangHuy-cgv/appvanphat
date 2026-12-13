import { describe, expect, it } from "vitest";
import {
  formatDong,
  formatGroupedInput,
  formatNumber,
  formatQuantityNumber,
  formatTableMoney,
  parseGroupedInput,
} from "./format.ts";

describe("formatTableMoney", () => {
  it("returns null for zero, null, undefined, and NaN", () => {
    expect(formatTableMoney(0)).toBeNull();
    expect(formatTableMoney(null)).toBeNull();
    expect(formatTableMoney(undefined)).toBeNull();
    expect(formatTableMoney(Number.NaN)).toBeNull();
  });

  it("formats positive and negative amounts with vi-VN grouping", () => {
    expect(formatTableMoney(9720000)).toBe("9.720.000");
    expect(formatTableMoney(-120000000)).toBe("-120.000.000");
  });
});

describe("formatGroupedInput", () => {
  it("returns empty for empty input", () => {
    expect(formatGroupedInput("", false)).toBe("");
    expect(formatGroupedInput("", true)).toBe("");
  });

  it("groups integer input with vi-VN separators", () => {
    expect(formatGroupedInput("1000", false)).toBe("1.000");
    expect(formatGroupedInput("9720000", false)).toBe("9.720.000");
    expect(formatGroupedInput("1.000", false)).toBe("1.000");
  });

  it("keeps decimals with comma separator and grouped integer part", () => {
    expect(formatGroupedInput("1200.5", true)).toBe("1.200,5");
    expect(formatGroupedInput("1200.", true)).toBe("1.200,");
    expect(formatGroupedInput("0.25", true)).toBe("0,25");
  });

  it("round-trips through parseGroupedInput", () => {
    expect(parseGroupedInput(formatGroupedInput("9720000", false), false)).toBe(
      "9720000",
    );
    expect(parseGroupedInput(formatGroupedInput("1200.5", true), true)).toBe(
      "1200.5",
    );
  });
});

describe("parseGroupedInput", () => {
  it("returns empty for empty input", () => {
    expect(parseGroupedInput("", false)).toBe("");
    expect(parseGroupedInput("", true)).toBe("");
  });

  it("strips grouping dots from integer input", () => {
    expect(parseGroupedInput("1.000", false)).toBe("1000");
    expect(parseGroupedInput("1.000", true)).toBe("1000");
  });

  it("converts comma decimals to canonical dot decimals", () => {
    expect(parseGroupedInput("1.200,5", true)).toBe("1200.5");
    expect(parseGroupedInput("1.200,", true)).toBe("1200.");
  });

  it("keeps exact wire values while typing digit by digit", () => {
    const typeInto = (allowDecimal: boolean) => {
      let wire = "";
      const type = (displayed: string) => {
        wire = parseGroupedInput(displayed, allowDecimal);
        return formatGroupedInput(wire, allowDecimal);
      };
      return { type, get: () => wire };
    };

    for (const [digits, display, wire] of [
      ["10000", "10.000", "10000"],
      ["12000", "12.000", "12000"],
      ["150000", "150.000", "150000"],
    ] as const) {
      const session = typeInto(true);
      let shown = "";
      for (const digit of digits) {
        shown = session.type(`${shown}${digit}`);
      }
      expect(shown).toBe(display);
      expect(session.get()).toBe(wire);
    }
  });

  it("keeps pasted dot decimals with one fractional digit", () => {
    expect(parseGroupedInput("120.5", true)).toBe("120.5");
    expect(parseGroupedInput("1.5", true)).toBe("1.5");
    expect(parseGroupedInput("0.5", true)).toBe("0.5");
  });

  it("keeps wire exact when backspacing inside grouped digits", () => {
    expect(parseGroupedInput("1.00", true)).toBe("100");
    expect(formatGroupedInput(parseGroupedInput("1.00", true), true)).toBe(
      "100",
    );
  });

  it("merges integer digits when the decimal comma is deleted", () => {
    expect(parseGroupedInput("1.2005", true)).toBe("12005");
    expect(formatGroupedInput(parseGroupedInput("1.2005", true), true)).toBe(
      "12.005",
    );
  });

  it("types decimals through the comma without value corruption", () => {
    let wire = "";
    const type = (displayed: string) => {
      wire = parseGroupedInput(displayed, true);
      return formatGroupedInput(wire, true);
    };
    let shown = "";
    for (const key of ["1", "2", "0", "0", ",", "5"]) {
      shown = type(`${shown}${key}`);
    }
    expect(shown).toBe("1.200,5");
    expect(wire).toBe("1200.5");
  });

  it("unifies Vietnamese grouped integers", () => {
    expect(parseGroupedInput("1.000", true)).toBe("1000");
    expect(parseGroupedInput("1.000.000", true)).toBe("1000000");
    expect(formatGroupedInput("1000000", false)).toBe("1.000.000");
  });

  it("unifies comma and dot decimals", () => {
    expect(parseGroupedInput("12,5", true)).toBe("12.5");
    expect(parseGroupedInput("12.5", true)).toBe("12.5");
    expect(parseGroupedInput("12.55", true)).toBe("12.55");
    expect(formatGroupedInput("12.55", true)).toBe("12,55");
  });

  it("keeps backspace inside grouped digits exact", () => {
    expect(parseGroupedInput("1.00", true)).toBe("100");
    expect(parseGroupedInput("1.2005", true)).toBe("12005");
  });
});

describe("canonical money and number formatters", () => {
  it("formats đồng with vi-VN grouping", () => {
    expect(formatDong(9720000)).toBe("9.720.000 đ");
    expect(formatNumber(9720000)).toBe("9.720.000");
  });

  it("formats quantities with up to 6 fraction digits", () => {
    expect(formatQuantityNumber(1200.5)).toBe("1.200,5");
  });
});
