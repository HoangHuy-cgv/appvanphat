import { describe, expect, it } from "vitest";
import { formatDocumentDate, formatSmartDate } from "./date.ts";

describe("formatSmartDate and formatDocumentDate", () => {
  const now = new Date("2026-11-19T00:00:00.000Z");

  it("renders a current-year date as dd/MM on screen and dd/MM/yyyy on paper", () => {
    expect(formatSmartDate("2026-11-18T00:00:00.000Z", now)).toBe("18/11");
    expect(formatDocumentDate("2026-11-18T00:00:00.000Z")).toBe("18/11/2026");
  });

  it("renders a previous-year date as dd/MM/yyyy in both forms", () => {
    expect(formatSmartDate("2025-11-18T00:00:00.000Z", now)).toBe("18/11/2025");
    expect(formatDocumentDate("2025-11-18T00:00:00.000Z")).toBe("18/11/2025");
  });

  it("uses the ICT calendar year at the New Year boundary, not UTC", () => {
    const newYearIct = new Date("2025-12-31T17:00:00.000Z");
    expect(formatSmartDate("2025-12-31T16:59:59.000Z", newYearIct)).toBe(
      "31/12/2025",
    );
    expect(formatDocumentDate("2025-12-31T16:59:59.000Z")).toBe("31/12/2025");
    expect(formatSmartDate("2025-12-31T17:00:00.000Z", newYearIct)).toBe(
      "01/01",
    );
    expect(formatDocumentDate("2025-12-31T17:00:00.000Z")).toBe("01/01/2026");

    const eveIct = new Date("2025-12-31T16:30:00.000Z");
    expect(formatSmartDate("2025-12-31T17:00:00.000Z", eveIct)).toBe(
      "01/01/2026",
    );
    expect(formatDocumentDate("2025-12-31T17:00:00.000Z")).toBe("01/01/2026");
  });

  it("returns the original string when the instant is invalid", () => {
    expect(formatSmartDate("not-a-date", now)).toBe("not-a-date");
    expect(formatDocumentDate("not-a-date")).toBe("not-a-date");
  });
});
