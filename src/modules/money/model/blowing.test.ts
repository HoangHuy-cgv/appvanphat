import { describe, expect, it } from "vitest";

import { summarizeBlowing } from "./blowing.ts";

describe("blowing monthly summary", () => {
  it("uses posted pre-VAT sales and non-settlement payments while keeping the cash fund separate", () => {
    const summary = summarizeBlowing(
      [
        { state: "posted", subtotal: 1_000_000, month: "2026-09" },
        { state: "posted", subtotal: 500_000, month: "2026-09" },
        { state: "cancel", subtotal: 999_999, month: "2026-09" },
        { state: "posted", subtotal: 200_000, month: "2026-10" },
      ],
      [
        {
          kind: "pay",
          amount: 200_000,
          settlementMonth: null,
          month: "2026-09",
        },
        {
          kind: "pay",
          amount: 100_000,
          settlementMonth: null,
          month: "2026-09",
        },
        {
          kind: "pay",
          amount: 50_000,
          settlementMonth: null,
          month: "2026-09",
        },
        {
          kind: "pay",
          amount: 300_000,
          settlementMonth: null,
          month: "2026-09",
        },
        {
          kind: "pay",
          amount: 425_000,
          settlementMonth: "2026-09",
          month: "2026-10",
        },
        {
          kind: "receive",
          amount: 1_080_000,
          settlementMonth: null,
          month: "2026-09",
        },
      ],
    );
    expect(summary.fund).toBe(5_000);
    expect(summary.months).toEqual([
      { month: "2026-10", revenue: 200_000, expense: 0, result: 200_000 },
      {
        month: "2026-09",
        revenue: 1_500_000,
        expense: 650_000,
        result: 850_000,
      },
    ]);
  });

  it("does not create a summary month from a cancelled sale", () => {
    expect(
      summarizeBlowing(
        [{ state: "cancel", subtotal: 999_999, month: "2026-09" }],
        [],
      ).months,
    ).toEqual([]);
  });

  it("keeps a zero-document month closable", () => {
    expect(summarizeBlowing([], [])).toEqual({ fund: 0, months: [] });
  });
});
