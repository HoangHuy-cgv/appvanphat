import { describe, expect, test } from "vitest";
import * as fc from "fast-check";

import {
  averageCost,
  closingValue,
  formatItemId,
  itemIdParts,
  periodWindow,
  resolveInventoryPeriod,
  sortStockRows,
  stockStatus,
  type InventoryPeriod,
} from "./inventory.ts";

const RUNS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const OFFSET_MS = 7 * 60 * 60 * 1000;

function check(name: string, property: fc.IProperty<unknown>): void {
  test(name, () => {
    fc.assert(property, { numRuns: RUNS });
  });
}

const atArb = fc
  .integer({ min: Date.UTC(2005, 0, 1), max: Date.UTC(2029, 11, 31) })
  .map((ms) => new Date(ms));

const periodArb = fc.constantFrom(
  "month",
  "week",
  "today",
  "all",
) as fc.Arbitrary<InventoryPeriod>;

describe("periodWindow invariants", () => {
  test("last month stays between Vietnam midnights across a year boundary", () => {
    const period = resolveInventoryPeriod(
      new URLSearchParams("period=last_month"),
    );
    expect(period).toBe("last_month");
    expect(periodWindow(period, new Date("2026-12-31T17:00:00Z"))).toEqual({
      from: new Date("2026-11-30T17:00:00Z"),
      to: new Date("2026-12-31T16:59:59.999Z"),
    });
  });

  check(
    "all keeps a null from and returns the instant itself",
    fc.property(atArb, (at) => {
      const window = periodWindow("all", at);
      expect(window.from).toBeNull();
      expect(window.to).toEqual(at);
    }),
  );

  check(
    "every non-all window closes at the instant and never starts after it",
    fc.property(periodArb, atArb, (period, at) => {
      const window = periodWindow(period, at);
      if (period === "all") {
        expect(window.from).toBeNull();
        return;
      }
      expect(window.from).not.toBeNull();
      expect((window.from as Date).getTime()).toBeLessThanOrEqual(at.getTime());
      expect(window.to).toEqual(at);
    }),
  );

  check(
    "today starts at local midnight less than a day back",
    fc.property(atArb, (at) => {
      const window = periodWindow("today", at);
      const from = window.from as Date;
      expect(from.getTime()).toBeLessThanOrEqual(at.getTime());
      expect(at.getTime() - from.getTime()).toBeLessThan(DAY_MS);
      expect((from.getTime() + OFFSET_MS) % DAY_MS).toBe(0);
    }),
  );

  check(
    "week starts on Monday local midnight less than seven days back",
    fc.property(atArb, (at) => {
      const window = periodWindow("week", at);
      const from = window.from as Date;
      expect(from.getTime()).toBeLessThanOrEqual(at.getTime());
      expect(at.getTime() - from.getTime()).toBeLessThan(WEEK_MS);
      expect((from.getTime() + OFFSET_MS) % DAY_MS).toBe(0);
      expect(new Date(from.getTime() + OFFSET_MS).getUTCDay()).toBe(1);
    }),
  );

  check(
    "month starts on the first day local midnight",
    fc.property(atArb, (at) => {
      const window = periodWindow("month", at);
      const from = window.from as Date;
      expect(from.getTime()).toBeLessThanOrEqual(at.getTime());
      expect((from.getTime() + OFFSET_MS) % DAY_MS).toBe(0);
      expect(new Date(from.getTime() + OFFSET_MS).getUTCDate()).toBe(1);
    }),
  );
});

const costArb = fc.integer({ min: 0, max: 1_000_000_000 });
const qtyArb = fc.integer({ min: 1, max: 1_000_000_000 });

describe("averageCost invariants", () => {
  check(
    "a non-positive quantity yields no average",
    fc.property(
      costArb,
      fc.integer({ min: -1_000_000, max: 0 }),
      (cost, quantity) => {
        expect(averageCost(cost, quantity)).toBeNull();
      },
    ),
  );

  check(
    "averages stay within half a dong per unit of the exact quotient",
    fc.property(costArb, qtyArb, (cost, quantity) => {
      const average = averageCost(cost, quantity) as number;
      expect(Number.isInteger(average)).toBe(true);
      expect(average).toBeGreaterThanOrEqual(0);
      expect(Math.abs(average * quantity - cost)).toBeLessThanOrEqual(
        quantity / 2,
      );
    }),
  );

  check(
    "averages fall as quantity grows for a fixed cost",
    fc.property(costArb, qtyArb, qtyArb, (cost, first, second) => {
      const low = Math.min(first, second);
      const high = Math.max(first, second);
      expect(averageCost(cost, high) as number).toBeLessThanOrEqual(
        averageCost(cost, low) as number,
      );
    }),
  );

  check(
    "averages rise with cost for a fixed quantity",
    fc.property(costArb, costArb, qtyArb, (first, second, quantity) => {
      if (first <= second) {
        expect(averageCost(first, quantity) as number).toBeLessThanOrEqual(
          averageCost(second, quantity) as number,
        );
      }
    }),
  );
});

describe("closingValue invariants", () => {
  check(
    "a missing unit price yields no closing value",
    fc.property(fc.integer({ min: 0, max: 1_000_000_000 }), (closing) => {
      expect(closingValue(closing, null, 1_000_000)).toBeNull();
    }),
  );

  check(
    "closing value is the exact rounded quantity times price",
    fc.property(
      fc.integer({ min: 0, max: 1_000_000_000 }),
      fc.integer({ min: 0, max: 1_000_000 }),
      fc.integer({ min: 1, max: 1_000_000 }),
      (closing, unitPrice, microsPerUnit) => {
        const value = closingValue(closing, unitPrice, microsPerUnit) as number;
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBe(Math.round((closing * unitPrice) / microsPerUnit));
        if (closing === 0 || unitPrice === 0) expect(value).toBe(0);
      },
    ),
  );

  check(
    "closing value grows with both quantity and unit price",
    fc.property(
      fc.integer({ min: 0, max: 1_000_000 }),
      fc.integer({ min: 0, max: 1_000_000 }),
      fc.integer({ min: 0, max: 1_000 }),
      fc.integer({ min: 1, max: 1_000_000 }),
      (first, second, unitPrice, microsPerUnit) => {
        if (first <= second) {
          expect(
            closingValue(first, unitPrice, microsPerUnit) as number,
          ).toBeLessThanOrEqual(
            closingValue(second, unitPrice, microsPerUnit) as number,
          );
        }
      },
    ),
  );
});

describe("stockStatus partition invariants", () => {
  const minArb = fc.option(fc.integer({ min: -1_000, max: 1_000_000 }), {
    nil: null,
  });

  check(
    "out of stock holds exactly for non-positive quantities",
    fc.property(
      fc.integer({ min: -1_000_000, max: 1_000_000 }),
      minArb,
      (quantity, min) => {
        expect(stockStatus(quantity, min) === "out_of_stock").toBe(
          quantity <= 0,
        );
      },
    ),
  );

  check(
    "positive stock splits into low versus in stock at the minimum",
    fc.property(
      fc.integer({ min: 1, max: 1_000_000 }),
      minArb,
      (quantity, min) => {
        const status = stockStatus(quantity, min);
        if (min === null) {
          expect(status).toBe("in_stock");
          return;
        }
        expect(status === "low_stock").toBe(quantity <= min);
        expect(status === "in_stock").toBe(quantity > min);
      },
    ),
  );
});

describe("item id and sort invariants", () => {
  const idArb = fc.stringMatching(/^[A-Za-z0-9_-]{1,12}$/);

  check(
    "formatted ids split back into their material and product parts",
    fc.property(idArb, idArb, (material, product) => {
      expect(itemIdParts(formatItemId(material, product))).toEqual([
        material,
        product,
      ]);
    }),
  );

  check(
    "missing sides format to the remaining side or an empty id",
    fc.property(idArb, (id) => {
      expect(formatItemId(id, null)).toBe(id);
      expect(itemIdParts(formatItemId(id, null))).toEqual([id]);
      expect(formatItemId(null, id)).toBe(id);
      expect(itemIdParts(formatItemId(null, id))).toEqual([id]);
      expect(formatItemId(null, null)).toBe("");
      expect(itemIdParts(formatItemId(null, null))).toEqual([]);
    }),
  );

  const rowsArb = fc.array(
    fc.record({
      name: fc.stringMatching(/^[A-Za-zÀ-ỹ0-9 ]{1,16}$/),
      closingQuantity: fc.integer({ min: -1_000, max: 1_000_000 }),
    }),
    { maxLength: 12 },
  );

  check(
    "sorted rows keep every row, in-stock first, names ordered inside tiers",
    fc.property(rowsArb, (rows) => {
      const before = rows.map((row) => ({ ...row }));
      const sorted = sortStockRows(rows);
      expect(rows).toEqual(before);
      expect(sortStockRows(sorted)).toEqual(sorted);
      expect(sorted).toHaveLength(rows.length);
      for (let index = 0; index + 1 < sorted.length; index += 1) {
        const left = sorted[index] as { name: string; closingQuantity: number };
        const right = sorted[index + 1] as {
          name: string;
          closingQuantity: number;
        };
        const leftTier = left.closingQuantity > 0 ? 0 : 1;
        const rightTier = right.closingQuantity > 0 ? 0 : 1;
        expect(leftTier).toBeLessThanOrEqual(rightTier);
        if (leftTier === rightTier) {
          expect(left.name.localeCompare(right.name, "vi")).toBeLessThanOrEqual(
            0,
          );
        }
      }
    }),
  );
});
