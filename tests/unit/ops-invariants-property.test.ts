import { describe, expect, test } from "vitest";
import * as fc from "fast-check";

import {
  deliveryLineFacts,
  deliveryLineRefusal,
  deliverySource,
  orderSummary,
  settledQuantityMicros,
  type OrderLineView,
} from "../../src/modules/sales/public.ts";
import {
  lineAmount,
  printOutstandingMicros,
  purchaseLineBasis,
  withVatRate,
} from "../../src/modules/supply/public.ts";

const RUNS = 100;

function check(name: string, property: fc.IProperty<unknown>): void {
  test(name, () => {
    fc.assert(property, { numRuns: RUNS });
  });
}

const productGroupArb = fc.constantFrom(
  "laminated_pouch",
  "laminated_roll",
  "single_film_pouch",
  "tui_ngcs",
);
const printTypeArb = fc.constantFrom(
  "no_print",
  "silk_screen",
  "rotogravure",
  "offset",
);
const routeArb = fc.constantFrom(null, "in_house", "combine", "trading");

describe("public delivery source invariants", () => {
  check(
    "silk and film rolls produce, pouches follow the route, the rest stocks",
    fc.property(
      productGroupArb,
      printTypeArb,
      routeArb,
      (productGroup, printType, route) => {
        const source = deliverySource({ productGroup, printType, route });
        if (printType === "silk_screen" || productGroup === "laminated_roll") {
          expect(source).toBe("production");
        } else if (productGroup === "laminated_pouch") {
          expect(source).toBe(
            route === "in_house" || route === null ? "production" : "purchase",
          );
        } else {
          expect(source).toBe("stock");
        }
      },
    ),
  );
});

const deliveryInputArb = fc.record({
  productGroup: productGroupArb,
  printType: printTypeArb,
  route: routeArb,
  orderedMicros: fc.integer({ min: 0, max: 50_000_000 }),
  quantityMicros: fc.integer({ min: 0, max: 50_000_000 }),
  deliveredMicros: fc.integer({ min: 0, max: 50_000_000 }),
  producedMicros: fc.integer({ min: 0, max: 50_000_000 }),
  silkReturnedGoodMicros: fc.integer({ min: 0, max: 50_000_000 }),
});

describe("public delivery line invariants", () => {
  check(
    "line facts carry the routed source and the matching produced output",
    fc.property(deliveryInputArb, (input) => {
      const facts = deliveryLineFacts(input);
      expect(facts.source).toBe(
        deliverySource({
          productGroup: input.productGroup,
          printType: input.printType,
          route: input.route,
        }),
      );
      expect(facts.orderedMicros).toBe(input.orderedMicros);
      expect(facts.deliveredMicros).toBe(input.deliveredMicros);
      expect(facts.quantityMicros).toBe(input.quantityMicros);
      if (facts.source === "production") {
        expect(facts.producedMicros).toBe(
          input.printType === "silk_screen"
            ? input.silkReturnedGoodMicros
            : input.producedMicros,
        );
      } else {
        expect(facts.producedMicros).toBe(0);
      }
    }),
  );

  check(
    "line refusal opens exactly for the available remainder through the public surface",
    fc.property(
      deliveryInputArb,
      fc.integer({ min: -5_000_000, max: 50_000_000 }),
      (input, quantityMicros) => {
        const facts = deliveryLineFacts(input);
        const refusal = deliveryLineRefusal(facts, quantityMicros);
        if (quantityMicros <= 0) {
          expect(refusal).toBe("invalid_quantity");
          return;
        }
        if (facts.source === "production") {
          const available = Math.max(
            0,
            facts.producedMicros - facts.deliveredMicros,
          );
          expect(refusal === null).toBe(quantityMicros <= available);
        } else {
          const available = facts.deliveredMicros > 0 ? 0 : facts.orderedMicros;
          expect(refusal === null).toBe(quantityMicros === available);
        }
      },
    ),
  );
});

describe("public settlement invariants", () => {
  check(
    "settled output follows open work, then production, then the order",
    fc.property(
      fc.integer({ min: 0, max: 50_000_000 }),
      fc.integer({ min: 0, max: 50_000_000 }),
      fc.integer({ min: 0, max: 10 }),
      (orderedMicros, producedMicros, openWorkOrders) => {
        const settled = settledQuantityMicros(
          orderedMicros,
          producedMicros,
          openWorkOrders,
        );
        if (openWorkOrders > 0) {
          expect(settled).toBe(orderedMicros);
        } else if (producedMicros > 0) {
          expect(settled).toBe(producedMicros);
        } else {
          expect(settled).toBe(orderedMicros);
        }
      },
    ),
  );

  check(
    "order summaries name the brand first and count the extra lines",
    fc.property(
      fc.oneof(fc.constant(null), fc.string({ maxLength: 24 })),
      fc.boolean(),
      fc.array(fc.string({ minLength: 1, maxLength: 24 }), {
        minLength: 0,
        maxLength: 4,
      }),
      (brand, needsBrand, names) => {
        const lines: OrderLineView[] = names.map((productName, index) => ({
          id: `line-${index}`,
          productId: `product-${index}`,
          productCode: `P-${index}`,
          productName,
          productFullName: null,
          productGroup: "laminated_pouch",
          printType: "no_print",
          route: null,
          quantity: 1,
          quantityMicros: 1_000_000,
          unitPrice: 1000,
          lineAmount: 1000,
          deliveryDate: null,
          designFileKey: null,
          bomVersion: null,
          ledger: {
            ordered: 1,
            received: 0,
            produced: 0,
            delivered: 0,
            settled: 1,
            remaining: 1,
            openWorkOrders: 0,
          },
          lineFull: false,
        }));
        const summary = orderSummary({ brand, needsBrand, lines });
        const cleanBrand = (brand ?? "").trim();
        if (needsBrand || cleanBrand !== "") {
          expect(summary).toBe(cleanBrand || "—");
          return;
        }
        const primary = lines[0]?.productName ?? "";
        if (primary === "") {
          expect(summary).toBe("—");
        } else if (lines.length > 1) {
          expect(summary).toBe(`${primary} (+${lines.length - 1})`);
        } else {
          expect(summary).toBe(primary);
        }
      },
    ),
  );
});

describe("public supply invariants", () => {
  check(
    "outstanding print output is exactly sent minus returns minus write-offs",
    fc.property(
      fc.record({
        sentMicros: fc.integer({ min: 0, max: 50_000_000 }),
        returnedMicros: fc.integer({ min: 0, max: 50_000_000 }),
        damagedMicros: fc.integer({ min: 0, max: 50_000_000 }),
      }),
      (line) => {
        expect(printOutstandingMicros(line)).toBe(
          line.sentMicros - line.returnedMicros - line.damagedMicros,
        );
      },
    ),
  );

  check(
    "purchase bases vanish on cancel and cover the order otherwise",
    fc.property(
      fc.constantFrom("ordered", "partial_receipt", "received", "cancel"),
      fc.record({
        orderedMicros: fc.integer({ min: 0, max: 50_000_000 }),
        netReceivedMicros: fc.integer({ min: 0, max: 50_000_000 }),
      }),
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
    "vat-inclusive bases conserve every purchase line through the public surface",
    fc.property(
      fc.constantFrom("ordered", "partial_receipt", "received", "cancel"),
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
        const exVat = lines.reduce(
          (sum, line) =>
            sum + lineAmount(purchaseLineBasis(state, line), line.unitPrice),
          0,
        );
        const total = withVatRate(exVat, vatRate);
        expect(Number.isInteger(total)).toBe(true);
        expect(total).toBeGreaterThanOrEqual(exVat);
        expect(total).toBe(Math.round((exVat * (100 + vatRate)) / 100));
      },
    ),
  );
});
