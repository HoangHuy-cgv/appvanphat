import { describe, expect, it } from "vitest";

import { filmSaleTotals } from "./film-sale.ts";

describe("film sale totals", () => {
  it("rounds the line before applying 8% VAT", () => {
    expect(filmSaleTotals(1_000_000, 10_000)).toEqual({
      subtotal: 10_000,
      vatAmount: 800,
      total: 10_800,
    });
    expect(filmSaleTotals(1_500_000, 10_000)).toEqual({
      subtotal: 15_000,
      vatAmount: 1_200,
      total: 16_200,
    });
  });

  it("keeps fractional kilograms and whole-dong totals", () => {
    expect(filmSaleTotals(120_500_000, 42_000)).toEqual({
      subtotal: 5_061_000,
      vatAmount: 404_880,
      total: 5_465_880,
    });
  });
});
