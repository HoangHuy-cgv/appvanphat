import { describe, expect, test } from "vitest";
import * as fc from "fast-check";

import {
  applyLineChange,
  lineCounts,
  proratedRequirement,
  requiredMicros,
  stagePlan,
  stepPlan,
  unusedMicros,
  type LineOrderFacts,
  type WorkStep,
  type WorkOrderState,
} from "./production.ts";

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

const stepArb = fc.constantFrom(
  "laminate",
  "cut",
  "fit_spout",
  "fit_handle",
  "fit_tag",
) as fc.Arbitrary<WorkStep>;

const stepInputArb = fc.record({
  origin: fc.constantFrom("sales", "stock"),
  productGroup: fc.constantFrom(
    "laminated_pouch",
    "laminated_roll",
    "single_film_pouch",
    "tui_ngcs",
    "plain_bag",
  ),
  route: fc.constantFrom(null, "in_house", "outsourced"),
  closure: fc.constantFrom(null, "spout", "zip"),
  handleType: fc.constantFrom("fit_handle", "none"),
  hasTag: fc.boolean(),
});

describe("stepPlan invariants", () => {
  check(
    "plans are deterministic, unique, and ordered laminate cut accessories",
    fc.property(stepInputArb, (input) => {
      const code = errorCodeOf(() => stepPlan(input));
      if (code !== "no_throw") {
        expect(["missing_route", "no_work_steps"]).toContain(code);
        return;
      }
      const plan = stepPlan(input);
      expect(stepPlan(input)).toEqual(plan);
      expect(plan.length).toBeGreaterThan(0);
      expect(new Set(plan).size).toBe(plan.length);
      const order = ["laminate", "cut", "fit_spout", "fit_handle", "fit_tag"];
      const positions = plan.map((step) => order.indexOf(step));
      expect([...positions].sort((left, right) => left - right)).toEqual(
        positions,
      );
      expect(plan.includes("fit_spout")).toBe(input.closure === "spout");
      expect(plan.includes("fit_handle")).toBe(
        input.handleType === "fit_handle",
      );
      expect(plan.includes("fit_tag")).toBe(input.hasTag);
    }),
  );

  check(
    "silk pouches never run a work order and pouches need a route",
    fc.property(stepInputArb, (input) => {
      if (input.productGroup === "single_film_pouch") {
        expect(errorCodeOf(() => stepPlan(input))).toBe("no_work_steps");
      }
      if (
        input.origin === "sales" &&
        input.route === null &&
        input.productGroup === "laminated_pouch"
      ) {
        expect(errorCodeOf(() => stepPlan(input))).toBe("missing_route");
      }
    }),
  );

  check(
    "laminated rolls always laminate once they plan anything",
    fc.property(stepInputArb, (input) => {
      const code = errorCodeOf(() =>
        stepPlan({ ...input, productGroup: "laminated_roll" }),
      );
      if (code === "no_throw") {
        expect(
          stepPlan({ ...input, productGroup: "laminated_roll" }),
        ).toContain("laminate");
      } else {
        expect(code).toBe("no_work_steps");
      }
    }),
  );
});

describe("stagePlan invariants", () => {
  check(
    "stages follow laminate cut accessories with no duplicates",
    fc.property(fc.array(stepArb, { maxLength: 6 }), (steps) => {
      const plan = stagePlan(steps);
      const expected = [
        ...(steps.includes("laminate") ? (["laminate"] as const) : []),
        ...(steps.includes("cut") ? (["cut"] as const) : []),
        ...(steps.some(
          (step) =>
            step === "fit_spout" || step === "fit_handle" || step === "fit_tag",
        )
          ? (["accessories"] as const)
          : []),
      ];
      expect(plan).toEqual(expected);
      expect(new Set(plan).size).toBe(plan.length);
      expect(plan.includes("accessories")).toBe(
        steps.some(
          (step) =>
            step === "fit_spout" || step === "fit_handle" || step === "fit_tag",
        ),
      );
    }),
  );
});

const microsArb = fc.integer({ min: 0, max: 1_000_000_000 });

describe("material requirement invariants", () => {
  check(
    "required micros vanish without output and round within half a micro",
    fc.property(microsArb, microsArb, (bom, produced) => {
      expect(requiredMicros(bom, 0)).toBe(0);
      expect(requiredMicros(bom, -5)).toBe(0);
      const required = requiredMicros(bom, produced);
      expect(Number.isInteger(required)).toBe(true);
      expect(required).toBeGreaterThanOrEqual(0);
      expect(
        Math.abs(required - (bom * produced) / MICROS),
      ).toBeLessThanOrEqual(0.5);
    }),
  );

  check(
    "required micros grow with the production target",
    fc.property(microsArb, microsArb, microsArb, (bom, first, second) => {
      if (first <= second) {
        expect(requiredMicros(bom, first)).toBeLessThanOrEqual(
          requiredMicros(bom, second),
        );
      }
    }),
  );

  check(
    "prorated requirements vanish without output and round within half a micro",
    fc.property(microsArb, microsArb, microsArb, (plan, produced, ordered) => {
      expect(proratedRequirement(plan, 0, ordered)).toBe(0);
      expect(proratedRequirement(plan, produced, 0)).toBe(0);
      if (produced <= 0 || ordered <= 0) return;
      const prorated = proratedRequirement(plan, produced, ordered);
      expect(Number.isInteger(prorated)).toBe(true);
      expect(prorated).toBeGreaterThanOrEqual(0);
      expect(
        Math.abs(prorated - (plan * produced) / ordered),
      ).toBeLessThanOrEqual(0.5);
    }),
  );

  check(
    "unused micros are exactly the surplus above the requirement",
    fc.property(
      fc.integer({ min: -1_000_000, max: 2_000_000_000 }),
      fc.integer({ min: -1_000_000, max: 2_000_000_000 }),
      (issued, required) => {
        expect(unusedMicros(issued, required)).toBe(
          Math.max(0, issued - required),
        );
      },
    ),
  );
});

const orderArb = fc.record({
  state: fc.constantFrom(
    "draft",
    "ready",
    "in_progress",
    "done",
    "cancel",
  ) as fc.Arbitrary<WorkOrderState>,
  producedMicros: fc.integer({ min: 0, max: 10_000_000 }),
});

type Op = { tag: "open" } | { tag: "close" } | { tag: "output"; delta: number };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant({ tag: "open" } as Op),
  fc.constant({ tag: "close" } as Op),
  fc.record({
    tag: fc.constant("output" as const),
    delta: fc.integer({ min: -5_000_000, max: 5_000_000 }),
  }),
);

function isOpen(order: LineOrderFacts): boolean {
  return (
    order.state === "draft" ||
    order.state === "ready" ||
    order.state === "in_progress"
  );
}

describe("lineCounts differential invariants", () => {
  test("a reported order closed done matches a fresh recount", () => {
    const produced = 5_000_000;
    let counts = lineCounts([{ state: "ready", producedMicros: 0 }]);
    expect(counts).toEqual({ producedMicros: 0, openWorkOrders: 1 });

    counts = applyLineChange(counts, {
      kind: "output",
      deltaMicros: produced,
    });
    expect(counts).toEqual(
      lineCounts([{ state: "in_progress", producedMicros: produced }]),
    );

    counts = applyLineChange(counts, { kind: "close" });
    expect(counts).toEqual(
      lineCounts([{ state: "done", producedMicros: produced }]),
    );
    expect(counts).toEqual({ producedMicros: produced, openWorkOrders: 0 });
  });

  test("a draft order cancelled before any output matches a fresh recount", () => {
    let counts = lineCounts([{ state: "draft", producedMicros: 0 }]);
    counts = applyLineChange(counts, { kind: "close" });
    expect(counts).toEqual(
      lineCounts([{ state: "cancel", producedMicros: 0 }]),
    );
    expect(counts).toEqual({ producedMicros: 0, openWorkOrders: 0 });
  });

  check(
    "random valid transitions always match a recount from the live orders",
    fc.property(
      fc.array(orderArb, { maxLength: 6 }),
      fc.array(opArb, { maxLength: 10 }),
      (initial, ops) => {
        const orders: LineOrderFacts[] = initial.map((order) => ({ ...order }));
        let counts = lineCounts(orders);
        for (const op of ops) {
          if (op.tag === "open") {
            orders.push({ state: "draft", producedMicros: 0 });
            counts = applyLineChange(counts, { kind: "open" });
          } else if (op.tag === "close") {
            const target = orders.find(
              (order) => isOpen(order) && order.producedMicros === 0,
            );
            if (!target) continue;
            target.state = "done";
            counts = applyLineChange(counts, { kind: "close" });
          } else {
            const candidates = orders.filter(
              (order) => order.state !== "cancel",
            );
            const target =
              candidates.length === 0
                ? undefined
                : candidates[Math.abs(op.delta) % candidates.length];
            if (!target) {
              counts = applyLineChange(counts, {
                kind: "output",
                deltaMicros: 0,
              });
            } else {
              const clamped = Math.max(-target.producedMicros, op.delta);
              target.producedMicros += clamped;
              counts = applyLineChange(counts, {
                kind: "output",
                deltaMicros: clamped,
              });
            }
          }
          expect(counts).toEqual(lineCounts(orders));
          expect(counts.openWorkOrders).toBeGreaterThanOrEqual(0);
          expect(counts.producedMicros).toBeGreaterThanOrEqual(0);
        }
      },
    ),
  );

  check(
    "cancelled orders never contribute output or open work",
    fc.property(fc.array(orderArb, { maxLength: 8 }), (orders) => {
      const counts = lineCounts(orders);
      const live = orders.filter((order) => order.state !== "cancel");
      expect(counts.producedMicros).toBe(
        live.reduce((sum, order) => sum + order.producedMicros, 0),
      );
      expect(counts.openWorkOrders).toBe(live.filter(isOpen).length);
    }),
  );
});
