import { describe, expect, test } from "vitest";
import * as fc from "fast-check";

import {
  lineAmount,
  parseMicros,
  printJobAmount,
  printJobStateAfterReturns,
  printOutstandingMicros,
  purchaseLineBasis,
  purchaseOrderAmount,
  purchaseOrderState,
  toQuantity,
  withVatRate,
  type PurchaseOrderState,
  type StockUnit,
} from "./supply.ts";
import { SupplyError } from "./supply.ts";

const RUNS = 100;
const MICROS = 1_000_000;

function check(name: string, property: fc.IProperty<unknown>): void {
  test(name, () => {
    fc.assert(property, { numRuns: RUNS });
  });
}

function errorCodeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
  return "no_throw";
}

const decimalUnitArb = fc.constantFrom(
  "meter",
  "kg",
) as fc.Arbitrary<StockUnit>;
const wholeUnitArb = fc.constantFrom(
  "piece",
  "roll",
) as fc.Arbitrary<StockUnit>;
const stockUnitArb = fc.constantFrom(
  "meter",
  "kg",
  "piece",
  "roll",
) as fc.Arbitrary<StockUnit>;
const microsArb = fc.integer({ min: 0, max: 999_999_999_999 });

describe("parseMicros and toQuantity invariants", () => {
  check(
    "decimal units round-trip every positive micro through the displayed quantity",
    fc.property(
      fc.integer({ min: 1, max: 999_999_999_999 }),
      decimalUnitArb,
      (micros, unit) => {
        expect(parseMicros(toQuantity(micros), unit)).toBe(micros);
        expect(errorCodeOf(() => parseMicros(toQuantity(0), unit))).toBe(
          "invalid_quantity",
        );
        expect(parseMicros(toQuantity(0), unit, true)).toBe(0);
      },
    ),
  );

  check(
    "whole units accept exactly the positive micros divisible by the scale",
    fc.property(microsArb, wholeUnitArb, (micros, unit) => {
      const text = toQuantity(micros).toFixed(6);
      if (micros > 0 && micros % MICROS === 0) {
        expect(parseMicros(text, unit)).toBe(micros);
      } else {
        expect(errorCodeOf(() => parseMicros(text, unit))).toBe(
          "invalid_quantity",
        );
      }
    }),
  );

  check(
    "quantities beyond six decimals are refused on decimal units",
    fc.property(
      fc.integer({ min: 0, max: 1_000_000 }),
      fc.integer({ min: 1, max: 999_999 }),
      decimalUnitArb,
      (whole, fraction, unit) => {
        const text = `${whole}.${String(fraction).padStart(6, "0")}5`;
        expect(errorCodeOf(() => parseMicros(text, unit))).toBe(
          "invalid_quantity",
        );
      },
    ),
  );

  check(
    "negative, zero, and non-finite quantities are refused without allowZero",
    fc.property(stockUnitArb, (unit) => {
      for (const value of [0, -1, -0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(errorCodeOf(() => parseMicros(value, unit))).toBe(
          "invalid_quantity",
        );
      }
      expect(errorCodeOf(() => parseMicros(0, unit, true))).toBe("no_throw");
    }),
  );

  test("parseMicros rejects with a SupplyError carrying invalid_quantity", () => {
    try {
      parseMicros(-3, "meter");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(SupplyError);
      expect((error as SupplyError).code).toBe("invalid_quantity");
    }
  });
});

const amountMicrosArb = fc.integer({ min: 0, max: 1_000_000_000 });
const priceArb = fc.integer({ min: 0, max: 1_000_000 });

describe("lineAmount and withVatRate invariants", () => {
  check(
    "line amounts stay within half a dong of the exact micros times price",
    fc.property(amountMicrosArb, priceArb, (micros, unitPrice) => {
      const amount = lineAmount(micros, unitPrice);
      expect(Number.isInteger(amount)).toBe(true);
      expect(amount).toBeGreaterThanOrEqual(0);
      expect(
        Math.abs(amount - (micros * unitPrice) / MICROS),
      ).toBeLessThanOrEqual(0.5);
    }),
  );

  check(
    "vat adds the exact rounded rate on top of the ex-VAT base",
    fc.property(
      fc.integer({ min: 0, max: 1_000_000_000 }),
      fc.integer({ min: 0, max: 100 }),
      (exVat, vatRate) => {
        const total = withVatRate(exVat, vatRate);
        expect(Number.isInteger(total)).toBe(true);
        expect(total).toBeGreaterThanOrEqual(exVat);
        expect(total).toBe(Math.round((exVat * (100 + vatRate)) / 100));
      },
    ),
  );

  check(
    "vat totals grow with both the base and the rate",
    fc.property(
      fc.integer({ min: 0, max: 1_000_000_000 }),
      fc.integer({ min: 0, max: 1_000_000_000 }),
      fc.integer({ min: 0, max: 100 }),
      (first, second, vatRate) => {
        if (first <= second) {
          expect(withVatRate(first, vatRate)).toBeLessThanOrEqual(
            withVatRate(second, vatRate),
          );
        }
      },
    ),
  );
});

type Progress = { orderedMicros: number; netReceivedMicros: number };
const progressArb: fc.Arbitrary<Progress> = fc.record({
  orderedMicros: fc.integer({ min: 0, max: 50_000_000 }),
  netReceivedMicros: fc.integer({ min: 0, max: 50_000_000 }),
});

const flagsArb = fc.record({ closed: fc.boolean(), cancelled: fc.boolean() });

describe("purchase order state invariants", () => {
  check(
    "order state follows cancel, close, full receipt, then partial receipt",
    fc.property(
      flagsArb,
      fc.array(progressArb, { minLength: 1, maxLength: 6 }),
      (flags, lines) => {
        const state = purchaseOrderState(flags, lines);
        if (flags.cancelled) {
          expect(state).toBe("cancel");
          return;
        }
        if (flags.closed) {
          expect(state).toBe("received");
          return;
        }
        const received = lines.every(
          (line) => line.netReceivedMicros >= line.orderedMicros,
        );
        if (received) {
          expect(state).toBe("received");
          return;
        }
        expect(state).toBe(
          lines.some((line) => line.netReceivedMicros > 0)
            ? "partial_receipt"
            : "ordered",
        );
      },
    ),
  );

  check(
    "line basis is void when cancelled and covers the order otherwise",
    fc.property(
      fc.constantFrom(
        "ordered",
        "partial_receipt",
        "received",
        "cancel",
      ) as fc.Arbitrary<PurchaseOrderState>,
      progressArb,
      (state, line) => {
        expect(purchaseLineBasis(state, line)).toBe(
          state === "cancel"
            ? 0
            : state === "received"
              ? line.netReceivedMicros
              : Math.max(line.orderedMicros, line.netReceivedMicros),
        );
      },
    ),
  );

  check(
    "order amount is the VAT-inclusive sum of its line bases",
    fc.property(
      fc.constantFrom(
        "ordered",
        "partial_receipt",
        "received",
        "cancel",
      ) as fc.Arbitrary<PurchaseOrderState>,
      fc.integer({ min: 0, max: 100 }),
      fc.array(
        fc.record({
          orderedMicros: fc.integer({ min: 0, max: 10_000_000 }),
          netReceivedMicros: fc.integer({ min: 0, max: 10_000_000 }),
          unitPrice: fc.integer({ min: 1, max: 1_000_000 }),
        }),
        { minLength: 1, maxLength: 5 },
      ),
      (state, vatRate, lines) => {
        const amount = purchaseOrderAmount(state, vatRate, lines);
        const expected = withVatRate(
          lines.reduce(
            (sum, line) =>
              sum + lineAmount(purchaseLineBasis(state, line), line.unitPrice),
            0,
          ),
          vatRate,
        );
        expect(amount).toBe(expected);
        expect(Number.isInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThanOrEqual(0);
      },
    ),
  );
});

type PrintProgress = {
  sentMicros: number;
  returnedMicros: number;
  damagedMicros: number;
};

const validPrintLineArb: fc.Arbitrary<PrintProgress> = fc
  .record({
    sentMicros: fc.integer({ min: 0, max: 50_000_000 }),
    returnedShare: fc.integer({ min: 0, max: 50_000_000 }),
    damagedShare: fc.integer({ min: 0, max: 50_000_000 }),
  })
  .map((line) => {
    const returnedMicros = Math.min(line.sentMicros, line.returnedShare);
    const damagedMicros = Math.min(
      line.sentMicros - returnedMicros,
      line.damagedShare,
    );
    return {
      sentMicros: line.sentMicros,
      returnedMicros,
      damagedMicros,
    };
  });

const anyPrintLineArb: fc.Arbitrary<PrintProgress> = fc.record({
  sentMicros: fc.integer({ min: 0, max: 50_000_000 }),
  returnedMicros: fc.integer({ min: 0, max: 50_000_000 }),
  damagedMicros: fc.integer({ min: 0, max: 50_000_000 }),
});

describe("print job invariants", () => {
  check(
    "jobs close exactly when returns and write-offs cover every sent line",
    fc.property(
      fc.array(anyPrintLineArb, { minLength: 1, maxLength: 6 }),
      (lines) => {
        const state = printJobStateAfterReturns(lines);
        const done = lines.every(
          (line) => line.returnedMicros + line.damagedMicros >= line.sentMicros,
        );
        if (done) {
          expect(state).toBe("closed");
          return;
        }
        expect(state).toBe(
          lines.some((line) => line.returnedMicros + line.damagedMicros > 0)
            ? "partial"
            : "sent",
        );
      },
    ),
  );

  check(
    "outstanding output is exactly sent minus returns minus write-offs",
    fc.property(anyPrintLineArb, (line) => {
      expect(printOutstandingMicros(line)).toBe(
        line.sentMicros - line.returnedMicros - line.damagedMicros,
      );
    }),
  );

  check(
    "valid lines never leave a negative outstanding balance",
    fc.property(validPrintLineArb, (line) => {
      const outstanding = printOutstandingMicros(line);
      expect(outstanding).toBeGreaterThanOrEqual(0);
      expect(outstanding).toBeLessThanOrEqual(line.sentMicros);
    }),
  );

  check(
    "job amount sums returned output and vanishes on cancel",
    fc.property(
      fc.constantFrom(
        "job_draft",
        "sent",
        "partial",
        "closed",
        "cancel",
      ) as fc.Arbitrary<"job_draft" | "sent" | "partial" | "closed" | "cancel">,
      fc.array(
        fc.record({
          sentMicros: fc.integer({ min: 0, max: 10_000_000 }),
          returnedMicros: fc.integer({ min: 0, max: 10_000_000 }),
          damagedMicros: fc.integer({ min: 0, max: 10_000_000 }),
          unitPrice: fc.oneof(fc.constant(null), priceArb),
        }),
        { minLength: 1, maxLength: 5 },
      ),
      (state, lines) => {
        const amount = printJobAmount(state, lines);
        expect(Number.isInteger(amount)).toBe(true);
        expect(amount).toBeGreaterThanOrEqual(0);
        if (state === "cancel") {
          expect(amount).toBe(0);
          return;
        }
        expect(amount).toBe(
          lines.reduce(
            (sum, line) =>
              sum + lineAmount(line.returnedMicros, line.unitPrice ?? 0),
            0,
          ),
        );
      },
    ),
  );
});
