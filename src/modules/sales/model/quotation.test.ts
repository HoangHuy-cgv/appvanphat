import { describe, expect, it } from "vitest";

import {
  QuotationError,
  expiresAtFromPriced,
  isQuotationExpired,
  parseColorCount,
  parseQuoteMoqMicros,
  parseQuoteProductGroup,
  parseQuoteQuantityMicros,
  parseQuoteUnitPrice,
  quotationFilmWidthMm,
} from "./quotation.ts";

function failOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof QuotationError) return error.code;
    throw error;
  }
  throw new Error("expected QuotationError");
}

describe("quotation model", () => {
  it("enforces UOM decimals per group on quote quantity and MOQ", () => {
    expect(parseQuoteQuantityMicros("12.5", "laminated_roll")).toBe(12_500_000);
    expect(parseQuoteQuantityMicros("0.125", "single_film_pouch")).toBe(
      125_000,
    );
    expect(
      failOf(() => parseQuoteQuantityMicros("1.5", "laminated_pouch")),
    ).toBe("invalid_quantity");
    expect(failOf(() => parseQuoteMoqMicros("1.5", "laminated_pouch"))).toBe(
      "invalid_moq",
    );
    expect(parseQuoteMoqMicros("5000", "laminated_pouch")).toBe(5_000_000_000);
  });

  it("requires color count >= 1 on rotogravure when cylinder does not yet exist", () => {
    expect(parseColorCount("rotogravure", false, 4)).toBe(4);
    expect(failOf(() => parseColorCount("rotogravure", false, 0))).toBe(
      "invalid_color_count",
    );
    expect(parseColorCount("rotogravure", true, null)).toBeNull();
    expect(parseColorCount("offset", null, null)).toBeNull();
  });

  it("validates unit price > 0 integer", () => {
    expect(parseQuoteUnitPrice(5_200)).toBe(5_200);
    expect(failOf(() => parseQuoteUnitPrice(0))).toBe("invalid_unit_price");
    expect(failOf(() => parseQuoteUnitPrice(null))).toBe("invalid_unit_price");
  });

  it("expires 15 calendar days after pricing in Asia/Ho_Chi_Minh", () => {
    const pricedAt = new Date("2026-11-01T03:00:00Z");
    const expiresAt = expiresAtFromPriced(pricedAt);
    expect(
      isQuotationExpired("priced", expiresAt, new Date("2026-11-16T16:59:59Z")),
    ).toBe(false);
    expect(
      isQuotationExpired("priced", expiresAt, new Date("2026-11-16T17:00:01Z")),
    ).toBe(true);
    expect(isQuotationExpired("priced", null, new Date("2027-01-01"))).toBe(
      false,
    );
    expect(
      isQuotationExpired(
        "converted",
        expiresAt,
        new Date("2026-12-01T00:00:00Z"),
      ),
    ).toBe(false);
  });

  it("rejects tui_ngcs from Xin giá groups", () => {
    expect(parseQuoteProductGroup("laminated_pouch")).toBe("laminated_pouch");
    expect(parseQuoteProductGroup("laminated_roll")).toBe("laminated_roll");
    expect(parseQuoteProductGroup("single_film_pouch")).toBe(
      "single_film_pouch",
    );
    expect(failOf(() => parseQuoteProductGroup("tui_ngcs"))).toBe(
      "mixed_product_group",
    );
  });
});

it("estimates the film width per pouch line and uses the specified web for rolls", () => {
  expect(quotationFilmWidthMm("laminated_pouch", { widthMm: 150 })).toBe(300);
  expect(
    quotationFilmWidthMm("laminated_pouch", {
      widthMm: 150,
      sideGussetMm: 25,
    }),
  ).toBe(350);
  expect(
    quotationFilmWidthMm("laminated_roll", {
      webWidthMm: 620,
      finishedWidthMm: 300,
    }),
  ).toBe(620);
  expect(quotationFilmWidthMm("laminated_pouch", {})).toBe(0);
});
