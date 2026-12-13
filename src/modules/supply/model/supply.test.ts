import { describe, expect, it } from "vitest";

import {
  parseMicros,
  printJobAmount,
  printJobStateAfterReturns,
  purchaseOrderAmount,
  purchaseOrderState,
} from "./supply.ts";

const open = { closed: false, cancelled: false };

describe("purchase order state and amount", () => {
  it("derives state from net received quantity", () => {
    expect(
      purchaseOrderState(open, [{ orderedMicros: 10, netReceivedMicros: 0 }]),
    ).toBe("ordered");
    expect(
      purchaseOrderState(open, [{ orderedMicros: 10, netReceivedMicros: 4 }]),
    ).toBe("partial_receipt");
    expect(
      purchaseOrderState(open, [{ orderedMicros: 10, netReceivedMicros: 12 }]),
    ).toBe("received");
    expect(
      purchaseOrderState({ closed: true, cancelled: false }, [
        { orderedMicros: 10, netReceivedMicros: 4 },
      ]),
    ).toBe("received");
    expect(
      purchaseOrderState({ closed: false, cancelled: true }, [
        { orderedMicros: 10, netReceivedMicros: 0 },
      ]),
    ).toBe("cancel");
  });

  it("bills ordered quantity while open and net received once received", () => {
    const line = {
      orderedMicros: 1_000_000_000,
      netReceivedMicros: 400_000_000,
      unitPrice: 5000,
    };
    expect(purchaseOrderAmount("partial_receipt", 8, [line])).toBe(5_400_000);
    expect(purchaseOrderAmount("received", 8, [line])).toBe(2_160_000);
    expect(purchaseOrderAmount("cancel", 8, [line])).toBe(0);
  });

  it("keeps piece and roll quantities whole", () => {
    expect(parseMicros("2.5", "kg")).toBe(2_500_000);
    expect(() => parseMicros(2.5, "piece")).toThrow(
      "a whole-unit quantity must be an integer",
    );
    expect(() => parseMicros(0, "meter")).toThrow();
    expect(parseMicros(0, "meter", true)).toBe(0);
  });
});

describe("print job state and amount", () => {
  it("closes once every sent piece is returned or written off", () => {
    expect(
      printJobStateAfterReturns([
        { sentMicros: 10, returnedMicros: 0, damagedMicros: 0 },
      ]),
    ).toBe("sent");
    expect(
      printJobStateAfterReturns([
        { sentMicros: 10, returnedMicros: 5, damagedMicros: 1 },
      ]),
    ).toBe("partial");
    expect(
      printJobStateAfterReturns([
        { sentMicros: 10, returnedMicros: 9, damagedMicros: 1 },
      ]),
    ).toBe("closed");
  });

  it("bills returned quantity only", () => {
    const line = {
      sentMicros: 500_000_000,
      returnedMicros: 300_000_000,
      damagedMicros: 10_000_000,
      unitPrice: 1000,
    };
    expect(printJobAmount("partial", [line])).toBe(300_000);
    expect(printJobAmount("cancel", [line])).toBe(0);
  });
});
