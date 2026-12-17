import { describe, expect, it } from "vitest";

import {
  formatQuotationFilmMatch,
  summarizeQuotationFilmThickness,
} from "./quotation-film-stock.ts";

describe("quotation film stock display", () => {
  it.each([
    ["offcut", 300, 12, "Cuộn dư", "12mic"],
    ["near_offcut", 320, 60, "Dư +20mm", "60mic"],
    ["near_offcut", 280, null, "Dư -20mm", null],
    ["exact", 300, 12, "Sẵn", "12mic"],
    ["slit", 620, 20, "Chia", "20mic"],
  ] as const)(
    "formats %s at %imm",
    (priority, widthMm, thicknessMic, badge, thickness) => {
      expect(
        formatQuotationFilmMatch(
          {
            priority,
            widthMm,
            thicknessMic,
            unit: "meter",
            quantityMicros: 120_500_000,
          },
          300,
        ),
      ).toEqual({
        badge,
        width: `${widthMm}mm`,
        thickness,
        quantity: "120,5m",
      });
    },
  );

  it("keeps the recorded stock unit", () => {
    expect(
      formatQuotationFilmMatch(
        {
          priority: "exact",
          widthMm: 300,
          thicknessMic: 12,
          unit: "kg",
          quantityMicros: 5_000_000,
        },
        300,
      ).quantity,
    ).toBe("5kg");
  });

  it("collapses uniform thickness into the heading and expands mixed thicknesses onto rows", () => {
    expect(summarizeQuotationFilmThickness([])).toEqual({
      sharedThickness: null,
      showRowThickness: false,
    });
    expect(
      summarizeQuotationFilmThickness([
        { thicknessMic: null },
        { thicknessMic: null },
      ]),
    ).toEqual({
      sharedThickness: null,
      showRowThickness: false,
    });
    expect(
      summarizeQuotationFilmThickness([
        { thicknessMic: 12 },
        { thicknessMic: 12 },
      ]),
    ).toEqual({
      sharedThickness: "12mic",
      showRowThickness: false,
    });
    expect(
      summarizeQuotationFilmThickness([
        { thicknessMic: 12 },
        { thicknessMic: 60 },
      ]),
    ).toEqual({
      sharedThickness: null,
      showRowThickness: true,
    });
    expect(
      summarizeQuotationFilmThickness([
        { thicknessMic: 12 },
        { thicknessMic: null },
      ]),
    ).toEqual({
      sharedThickness: null,
      showRowThickness: true,
    });
  });
});
