import { describe, expect, it } from "vitest";

import { formatQuotationFilmMatch } from "./quotation-film-stock.ts";

describe("quotation film stock display", () => {
  it.each([
    ["offcut", 300, "Cuộn dư"],
    ["near_offcut", 320, "Dư +20mm"],
    ["near_offcut", 280, "Dư -20mm"],
    ["exact", 300, "Sẵn"],
    ["slit", 620, "Chia"],
  ] as const)("formats %s at %imm", (priority, widthMm, badge) => {
    expect(
      formatQuotationFilmMatch(
        { priority, widthMm, unit: "meter", quantityMicros: 120_500_000 },
        300,
      ),
    ).toEqual({ badge, width: `${widthMm}mm`, quantity: "120,5m" });
  });

  it("keeps the recorded stock unit", () => {
    expect(
      formatQuotationFilmMatch(
        {
          priority: "exact",
          widthMm: 300,
          unit: "kg",
          quantityMicros: 5_000_000,
        },
        300,
      ).quantity,
    ).toBe("5kg");
  });
});
