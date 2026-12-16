import { describe, expect, test } from "vitest";
import * as fc from "fast-check";

import {
  deliverableMicros,
  deliveryPaymentRefusal,
  deliveryQuantityRefusal,
  deliveryStateRefusal,
  deliveryWorkOrderRefusal,
  silkDeliveryRefusal,
  type DeliveryAction,
  type DeliveryLineQuantity,
  type DeliveryState,
} from "./delivery.ts";

const RUNS = 100;

function check(name: string, property: fc.IProperty<unknown>): void {
  test(name, () => {
    fc.assert(property, { numRuns: RUNS });
  });
}

const sourceArb = fc.constantFrom(
  "production",
  "stock",
  "purchase",
) as fc.Arbitrary<DeliveryLineQuantity["source"]>;

const lineArb: fc.Arbitrary<DeliveryLineQuantity> = fc.record({
  source: sourceArb,
  orderedMicros: fc.integer({ min: 0, max: 50_000_000 }),
  producedMicros: fc.integer({ min: 0, max: 50_000_000 }),
  deliveredMicros: fc.integer({ min: 0, max: 50_000_000 }),
  quantityMicros: fc.integer({ min: -5_000_000, max: 50_000_000 }),
});

describe("deliverableMicros invariants", () => {
  check(
    "deliverable output never goes negative",
    fc.property(lineArb, (line) => {
      expect(deliverableMicros(line)).toBeGreaterThanOrEqual(0);
    }),
  );

  check(
    "production deliverable is the undelivered remainder of what was made",
    fc.property(lineArb, (line) => {
      if (line.source !== "production") return;
      expect(deliverableMicros(line)).toBe(
        Math.max(0, line.producedMicros - line.deliveredMicros),
      );
      expect(deliverableMicros(line)).toBeLessThanOrEqual(line.producedMicros);
    }),
  );

  check(
    "stock and purchase lines deliver their order exactly once",
    fc.property(lineArb, (line) => {
      if (line.source === "production") return;
      expect(deliverableMicros(line)).toBe(
        line.deliveredMicros > 0 ? 0 : line.orderedMicros,
      );
    }),
  );

  test("a half-delivered production line leaves exactly the remainder", () => {
    const line: DeliveryLineQuantity = {
      source: "production",
      orderedMicros: 5_000_000,
      producedMicros: 5_000_000,
      deliveredMicros: 3_000_000,
      quantityMicros: 1,
    };
    expect(deliverableMicros(line)).toBe(2_000_000);
  });
});

describe("deliveryQuantityRefusal invariants", () => {
  check(
    "non-positive quantities are always refused",
    fc.property(lineArb, (line) => {
      if (line.quantityMicros <= 0) {
        expect(
          deliveryQuantityRefusal({
            ...line,
            quantityMicros: line.quantityMicros,
          }),
        ).toBe("invalid_quantity");
      }
    }),
  );

  check(
    "production accepts exactly one through the available remainder",
    fc.property(lineArb, (line) => {
      if (line.source !== "production" || line.quantityMicros <= 0) return;
      const available = deliverableMicros(line);
      expect(deliveryQuantityRefusal(line) === null).toBe(
        line.quantityMicros <= available,
      );
    }),
  );

  check(
    "stock and purchase accept exactly the available remainder",
    fc.property(lineArb, (line) => {
      if (line.source === "production" || line.quantityMicros <= 0) return;
      const available = deliverableMicros(line);
      expect(deliveryQuantityRefusal(line) === null).toBe(
        line.quantityMicros === available,
      );
    }),
  );

  test("a half-delivered production line takes one through the remainder", () => {
    const base: DeliveryLineQuantity = {
      source: "production",
      orderedMicros: 5_000_000,
      producedMicros: 5_000_000,
      deliveredMicros: 3_000_000,
      quantityMicros: 1,
    };
    for (const quantity of [1, 1_000_000, 2_000_000]) {
      expect(
        deliveryQuantityRefusal({ ...base, quantityMicros: quantity }),
      ).toBeNull();
    }
    for (const quantity of [0, 2_000_001]) {
      expect(
        deliveryQuantityRefusal({ ...base, quantityMicros: quantity }),
      ).toBe("invalid_quantity");
    }
  });
});

describe("deliveryStateRefusal invariants", () => {
  const stateArb = fc.constantFrom(
    "delivery_draft",
    "delivery_done",
    "cancel",
  ) as fc.Arbitrary<DeliveryState>;
  const actionArb = fc.constantFrom(
    "post",
    "cancel",
  ) as fc.Arbitrary<DeliveryAction>;
  const photoArb = fc.oneof(fc.constant(null), fc.string());

  check(
    "only drafts move, posts need a photo, cancels never do",
    fc.property(stateArb, actionArb, photoArb, (state, action, photoKey) => {
      const refusal = deliveryStateRefusal({ action, state, photoKey });
      if (state !== "delivery_draft") {
        expect(refusal).toBe("invalid_voucher_state");
        return;
      }
      if (action === "cancel") {
        expect(refusal).toBeNull();
        return;
      }
      expect(refusal === null).toBe((photoKey ?? "").trim() !== "");
      if (refusal !== null) expect(refusal).toBe("photo_required");
    }),
  );
});

describe("delivery gate invariants", () => {
  const modeArb = fc.constantFrom(
    "prepaid",
    "postpaid",
    "credit",
  ) as fc.Arbitrary<"prepaid" | "postpaid" | "credit">;

  check(
    "credit lines never wait on open work orders",
    fc.property(
      modeArb,
      fc.integer({ min: 0, max: 100 }),
      (paymentMode, openWorkOrders) => {
        const refusal = deliveryWorkOrderRefusal({
          paymentMode,
          openWorkOrders,
        });
        if (paymentMode === "credit") {
          expect(refusal).toBeNull();
        } else {
          expect(refusal === null).toBe(openWorkOrders === 0);
          if (refusal !== null) expect(refusal).toBe("invalid_voucher_state");
        }
      },
    ),
  );

  check(
    "credit lines never wait on payment, others deliver exactly when covered",
    fc.property(
      modeArb,
      fc.integer({ min: 0, max: 50_000_000 }),
      fc.integer({ min: 0, max: 50_000_000 }),
      (paymentMode, paidMicros, amountToCollectMicros) => {
        const refusal = deliveryPaymentRefusal({
          paymentMode,
          paidMicros,
          amountToCollectMicros,
        });
        if (paymentMode === "credit") {
          expect(refusal).toBeNull();
        } else {
          expect(refusal === null).toBe(paidMicros >= amountToCollectMicros);
          if (refusal !== null) expect(refusal).toBe("delivery_unpaid");
        }
      },
    ),
  );

  check(
    "silk delivery waits exactly while print output is outstanding",
    fc.property(
      fc.integer({ min: -1_000_000, max: 50_000_000 }),
      (outstandingMicros) => {
        const refusal = silkDeliveryRefusal(outstandingMicros);
        expect(refusal === null).toBe(outstandingMicros <= 0);
        if (refusal !== null) expect(refusal).toBe("silk_job_pending");
      },
    ),
  );
});
