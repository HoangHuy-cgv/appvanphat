import { describe, expect, test } from "vitest";
import * as fc from "fast-check";

import {
  assertAllocationsWithinAmount,
  computeUnallocatedAmount,
  filmSaleTotals,
  parseVoucherAmount,
} from "../../src/modules/cash/public.ts";
import type { CatalogPartner } from "../../src/modules/catalog/public.ts";
import {
  groupReceivables,
  parseFilmSaleAllocations,
  parseOrderAllocations,
  parseSupplierAllocations,
  summarizeBlowing,
} from "../../src/modules/money/public.ts";
import {
  allowsDecimalQuantity,
  canDeliver,
  formatMicrosQuantity,
  gate1Refusal,
  gate2Refusal,
  isCompleted,
  isLineFull,
  lineGoodsFromMicros,
  lineLedger,
  linesGoodsTotal,
  orderTotal,
  parseQuantityMicros,
  QUANTITY_MICROS_SCALE,
  requiredDeposit,
  settlementTotal,
  toolTotal,
  withVat,
  type OrderView,
  type ProductGroup,
} from "../../src/modules/sales/public.ts";
import {
  capitalizeWords,
  customPayments,
  fmtVND,
  numberToVietnameseWords,
  readyMadePayments,
} from "../../src/modules/platform/public.ts";

const RUNS = 100;

function errorCodeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
  return "no_throw";
}

function check(name: string, property: fc.IProperty<unknown>): void {
  test(name, () => {
    fc.assert(property, { numRuns: RUNS });
  });
}

const amountArb = fc.integer({ min: 1, max: 1_000_000_000 });
const microsArb = fc.integer({ min: 1, max: 999_999_999_999 });
const unitPriceArb = fc.integer({ min: 1, max: 1_000_000 });

describe("sales micros quantity invariants", () => {
  check(
    "formatted micros parse back to the same micros for decimal groups",
    fc.property(microsArb, (micros) => {
      const text = formatMicrosQuantity(micros);
      expect(parseQuantityMicros(text, "laminated_roll")).toBe(micros);
    }),
  );

  check(
    "whole-piece groups accept exactly the micros divisible by the scale",
    fc.property(microsArb, (micros) => {
      const text = formatMicrosQuantity(micros);
      if (micros % QUANTITY_MICROS_SCALE === 0) {
        expect(parseQuantityMicros(text, "laminated_pouch")).toBe(micros);
      } else {
        expect(
          errorCodeOf(() => parseQuantityMicros(text, "laminated_pouch")),
        ).toBe("invalid_quantity");
      }
      expect(allowsDecimalQuantity("laminated_roll")).toBe(true);
      expect(allowsDecimalQuantity("laminated_pouch")).toBe(false);
    }),
  );

  check(
    "line goods stay within half a dong of the exact quantity times price",
    fc.property(microsArb, unitPriceArb, (micros, price) => {
      const goods = lineGoodsFromMicros(micros, price);
      expect(Number.isInteger(goods)).toBe(true);
      expect(goods).toBeGreaterThanOrEqual(0);
      expect(
        Math.abs(goods - (micros * price) / QUANTITY_MICROS_SCALE),
      ).toBeLessThanOrEqual(0.5);
    }),
  );

  check(
    "order goods equal the sum of their line goods",
    fc.property(
      fc.array(
        fc.record({
          quantityMicros: fc.integer({ min: 1, max: 1_000_000_000 }),
          unitPrice: fc.integer({ min: 1, max: 1_000_000 }),
        }),
        { minLength: 1, maxLength: 8 },
      ),
      (lines) => {
        const linesWithQuantity = lines.map((line) => ({
          quantity: line.quantityMicros / QUANTITY_MICROS_SCALE,
          quantityMicros: line.quantityMicros,
          unitPrice: line.unitPrice,
        }));
        const expected = linesWithQuantity.reduce(
          (sum, line) =>
            sum + lineGoodsFromMicros(line.quantityMicros, line.unitPrice),
          0,
        );
        expect(linesGoodsTotal(linesWithQuantity)).toBe(expected);
      },
    ),
  );
});

describe("sales VAT and total invariants", () => {
  check(
    "VAT adds a non-negative integer rounding of eight percent",
    fc.property(amountArb, (exVat) => {
      const vat = withVat(exVat) - exVat;
      expect(Number.isInteger(withVat(exVat))).toBe(true);
      expect(withVat(exVat)).toBeGreaterThanOrEqual(exVat);
      expect(Math.abs(vat - exVat * 0.08)).toBeLessThanOrEqual(1);
      expect(withVat(0)).toBe(0);
    }),
  );

  check(
    "VAT is monotone in the ex-VAT base",
    fc.property(amountArb, amountArb, (left, right) => {
      if (left <= right)
        expect(withVat(left)).toBeLessThanOrEqual(withVat(right));
    }),
  );

  check(
    "settlement total anchors to order total over the same goods and tool",
    fc.property(
      fc.array(
        fc.record({
          quantityMicros: fc.integer({ min: 1, max: 1_000_000_000 }),
          unitPrice: fc.integer({ min: 1, max: 1_000_000 }),
        }),
        { minLength: 1, maxLength: 6 },
      ),
      fc.integer({ min: 0, max: 100_000_000 }),
      (lines, tool) => {
        const priced = lines.map((line) => ({
          quantity: line.quantityMicros / QUANTITY_MICROS_SCALE,
          quantityMicros: line.quantityMicros,
          unitPrice: line.unitPrice,
        }));
        expect(settlementTotal(priced, tool)).toBe(
          orderTotal(linesGoodsTotal(priced), tool),
        );
        expect(orderTotal(linesGoodsTotal(priced), tool)).toBe(
          withVat(linesGoodsTotal(priced) + tool),
        );
      },
    ),
  );

  check(
    "tool total is the cylinder product plus the plate fee",
    fc.property(
      fc.integer({ min: 0, max: 100 }),
      fc.integer({ min: 0, max: 10_000_000 }),
      fc.integer({ min: 0, max: 10_000_000 }),
      (quantity, unitPrice, plateFee) => {
        expect(
          toolTotal({
            cylinderQuantity: quantity,
            cylinderUnitPrice: unitPrice,
            plateFee,
          }),
        ).toBe(quantity * unitPrice + plateFee);
      },
    ),
  );
});

const printTypeArb = fc.constantFrom(
  "no_print",
  "silk_screen",
  "rotogravure",
  "offset",
) as fc.Arbitrary<"no_print" | "silk_screen" | "rotogravure" | "offset">;

describe("deposit and gate invariants", () => {
  check(
    "deposit is null exactly when print type is null and covers the cylinder for rotogravure",
    fc.property(
      printTypeArb,
      fc.integer({ min: 0, max: 500_000_000 }),
      fc.integer({ min: 0, max: 50_000_000 }),
      (printType, goods, tool) => {
        expect(requiredDeposit(null, goods, tool)).toBeNull();
        const deposit = requiredDeposit(printType, goods, tool);
        expect(deposit).not.toBeNull();
        expect(Number.isInteger(deposit)).toBe(true);
        expect(deposit as number).toBeGreaterThanOrEqual(0);
        if (printType === "rotogravure" && tool > 0) {
          expect(deposit as number).toBeGreaterThanOrEqual(withVat(tool));
        } else {
          expect(deposit as number).toBeLessThanOrEqual(withVat(goods + tool));
        }
      },
    ),
  );

  check(
    "gate one opens exactly when the prepaid deposit is covered",
    fc.property(
      printTypeArb,
      fc.integer({ min: 0, max: 500_000_000 }),
      fc.integer({ min: 0, max: 50_000_000 }),
      fc.integer({ min: 0, max: 600_000_000 }),
      (printType, goods, tool, paid) => {
        const prepaid = gate1Refusal("prepaid", printType, goods, tool, paid);
        const deposit = requiredDeposit(printType, goods, tool);
        expect(gate1Refusal("postpaid", printType, goods, tool, 0)).toBeNull();
        expect(gate1Refusal("credit", printType, goods, tool, 0)).toBeNull();
        if (deposit === null) {
          expect(prepaid).toBeNull();
          return;
        }
        if (paid >= deposit) {
          expect(prepaid).toBeNull();
        } else {
          expect(prepaid).not.toBeNull();
        }
        if (prepaid === "print_tool_unpaid") {
          expect(printType).toBe("rotogravure");
          expect(paid).toBeLessThan(withVat(tool));
        }
      },
    ),
  );

  check(
    "gate two opens exactly when a non-credit receivable is zero",
    fc.property(
      fc.constantFrom("prepaid", "postpaid", "credit") as fc.Arbitrary<
        "prepaid" | "postpaid" | "credit"
      >,
      fc.integer({ min: 0, max: 500_000_000 }),
      (mode, receivable) => {
        const refusal = gate2Refusal(mode, receivable);
        if (mode === "credit") {
          expect(refusal).toBeNull();
        } else {
          expect(refusal === null).toBe(receivable === 0);
        }
      },
    ),
  );

  check(
    "delivery is allowed exactly for credit or fully paid orders",
    fc.property(
      fc.constantFrom("prepaid", "postpaid", "credit") as fc.Arbitrary<
        "prepaid" | "postpaid" | "credit"
      >,
      fc.integer({ min: 0, max: 500_000_000 }),
      fc.integer({ min: 0, max: 500_000_000 }),
      (mode, paid, total) => {
        const result = canDeliver({
          paymentMode: mode,
          paidMicros: paid,
          totalMicros: total,
        });
        expect(result.ok).toBe(mode === "credit" || paid >= total);
        if (!result.ok)
          expect(result).toEqual({ ok: false, code: "delivery_unpaid" });
      },
    ),
  );
});

describe("line ledger invariants", () => {
  const quantitiesArb = fc.array(fc.integer({ min: 0, max: 100_000 }), {
    maxLength: 5,
  });
  check(
    "remaining never goes negative and a full line holds nothing back",
    fc.property(
      fc.integer({ min: 1, max: 100_000 }),
      quantitiesArb,
      quantitiesArb,
      quantitiesArb,
      (ordered, received, produced, delivered) => {
        const ledger = lineLedger(ordered, { received, produced, delivered });
        expect(ledger.ordered).toBe(ordered);
        expect(ledger.received).toBe(
          received.reduce((sum, value) => sum + value, 0),
        );
        expect(ledger.settled).toBeGreaterThanOrEqual(0);
        expect(ledger.remaining).toBeGreaterThanOrEqual(0);
        expect(ledger.remaining).toBeLessThanOrEqual(ledger.settled);
        expect(isLineFull(ledger)).toBe(ledger.delivered >= ledger.settled);
        if (ledger.delivered >= ledger.settled) {
          expect(ledger.remaining).toBe(0);
        }
        expect(isCompleted(ledger.delivered >= ledger.settled, 0)).toBe(
          ledger.delivered >= ledger.settled,
        );
      },
    ),
  );
});

describe("voucher amount and allocation invariants", () => {
  check(
    "voucher amounts are positive integers",
    fc.property(
      fc.oneof(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        fc.constantFrom(0, -1, -500, 1.5, Number.NaN, Number.POSITIVE_INFINITY),
        fc.constantFrom(null, undefined, "100", "", {}),
      ),
      (value) => {
        const numeric: unknown =
          typeof value === "string" ? Number(value) : value;
        if (
          typeof numeric === "number" &&
          Number.isInteger(numeric) &&
          numeric > 0
        ) {
          expect(parseVoucherAmount(value)).toBe(numeric);
        } else {
          expect(errorCodeOf(() => parseVoucherAmount(value))).toBe(
            "invalid_voucher_amount",
          );
        }
      },
    ),
  );

  check(
    "unallocated funds conserve the voucher amount",
    fc.property(
      fc.integer({ min: 1, max: 1_000_000_000 }),
      fc.integer({ min: 0, max: 1_000_000_000 }),
      fc.integer({ min: 0, max: 1_000_000_000 }),
      (amount, allocated, refunded) => {
        const unallocated = computeUnallocatedAmount(
          amount,
          allocated,
          refunded,
        );
        expect(unallocated).toBeGreaterThanOrEqual(0);
        expect(unallocated).toBeLessThanOrEqual(amount);
        expect(unallocated).toBe(
          amount - Math.min(amount, allocated + refunded),
        );
      },
    ),
  );

  check(
    "allocation lines fit within the voucher amount",
    fc.property(
      fc.integer({ min: 1, max: 10_000_000 }),
      fc.array(fc.integer({ min: 1, max: 5_000_000 }), {
        minLength: 1,
        maxLength: 6,
      }),
      (amount, allocatedAmounts) => {
        const lines = allocatedAmounts.map((allocatedAmount) => ({
          allocatedAmount,
        }));
        const sum = allocatedAmounts.reduce((total, value) => total + value, 0);
        if (sum <= amount) {
          expect(assertAllocationsWithinAmount(amount, lines)).toBe(sum);
        } else {
          expect(
            errorCodeOf(() => assertAllocationsWithinAmount(amount, lines)),
          ).toBe("allocation_exceeds_amount");
        }
      },
    ),
  );

  const allocationLinesArb = fc.array(
    fc.record({
      referenceId: fc
        .string({ minLength: 1, maxLength: 12 })
        .filter((text) => text.trim() !== ""),
      allocatedAmount: fc.integer({ min: 1, max: 5_000_000 }),
    }),
    { minLength: 1, maxLength: 5 },
  );

  check(
    "parsed sales order allocations keep positive integer amounts",
    fc.property(allocationLinesArb, (entries) => {
      const raw = {
        allocations: entries.map((entry) => ({
          referenceType: "sales_order",
          referenceId: entry.referenceId,
          allocatedAmount: entry.allocatedAmount,
        })),
      };
      const parsed = parseOrderAllocations(raw, 0);
      expect(parsed.map((line) => line.allocatedAmount)).toEqual(
        entries.map((entry) => entry.allocatedAmount),
      );
      for (const line of parsed) {
        expect(line.referenceType).toBe("sales_order");
        expect(Number.isInteger(line.allocatedAmount)).toBe(true);
        expect(line.allocatedAmount).toBeGreaterThan(0);
      }
    }),
  );

  check(
    "parsed film sale allocations keep positive integer amounts",
    fc.property(allocationLinesArb, (entries) => {
      const raw = {
        allocations: entries.map((entry) => ({
          referenceType: "film_sale",
          referenceId: entry.referenceId,
          allocatedAmount: entry.allocatedAmount,
        })),
      };
      const parsed = parseFilmSaleAllocations(raw);
      expect(parsed.map((line) => line.allocatedAmount)).toEqual(
        entries.map((entry) => entry.allocatedAmount),
      );
    }),
  );

  check(
    "parsed supplier allocations keep positive integer amounts",
    fc.property(
      fc.array(
        fc.record({
          referenceType: fc.constantFrom("purchase_order", "print_job"),
          referenceId: fc
            .string({ minLength: 1, maxLength: 12 })
            .filter((text) => text.trim() !== ""),
          allocatedAmount: fc.integer({ min: 1, max: 5_000_000 }),
        }),
        { minLength: 1, maxLength: 5 },
      ),
      (entries) => {
        const parsed = parseSupplierAllocations({ allocations: entries });
        expect(parsed.map((line) => line.allocatedAmount)).toEqual(
          entries.map((entry) => entry.allocatedAmount),
        );
      },
    ),
  );
});

describe("film sale total invariants", () => {
  check(
    "film totals add subtotal and eight percent VAT",
    fc.property(
      fc.integer({ min: 1, max: 1_000_000_000 }),
      fc.integer({ min: 1, max: 1_000_000 }),
      (quantityMicros, unitPrice) => {
        const totals = filmSaleTotals(quantityMicros, unitPrice);
        expect(totals.subtotal).toBeGreaterThanOrEqual(0);
        expect(
          Math.abs(
            totals.subtotal -
              (quantityMicros * unitPrice) / QUANTITY_MICROS_SCALE,
          ),
        ).toBeLessThanOrEqual(0.5);
        expect(totals.vatAmount).toBe(Math.round((totals.subtotal * 8) / 100));
        expect(totals.total).toBe(totals.subtotal + totals.vatAmount);
      },
    ),
  );
});

describe("blowing month close invariants", () => {
  const monthArb = fc.constantFrom("2026-09", "2026-10", "2026-11");
  const saleArb = fc.record({
    state: fc.constantFrom("posted", "cancel") as fc.Arbitrary<
      "posted" | "cancel"
    >,
    subtotal: fc.integer({ min: 1, max: 100_000_000 }),
    month: monthArb,
  });
  const voucherArb = fc.record({
    kind: fc.constantFrom("receive", "pay") as fc.Arbitrary<"receive" | "pay">,
    amount: fc.integer({ min: 1, max: 100_000_000 }),
    settlementMonth: fc.option(monthArb, { nil: null }),
    month: monthArb,
  });

  check(
    "fund conserves receives minus pays and months balance revenue minus cost",
    fc.property(
      fc.array(saleArb, { maxLength: 10 }),
      fc.array(voucherArb, { maxLength: 10 }),
      (sales, vouchers) => {
        const summary = summarizeBlowing(sales, vouchers);
        const expectedFund = vouchers.reduce(
          (fund, voucher) =>
            fund +
            (voucher.kind === "receive" ? voucher.amount : -voucher.amount),
          0,
        );
        expect(summary.fund).toBe(expectedFund);

        const revenueByMonth = new Map<string, number>();
        for (const sale of sales) {
          if (sale.state !== "posted") continue;
          revenueByMonth.set(
            sale.month,
            (revenueByMonth.get(sale.month) ?? 0) + sale.subtotal,
          );
        }
        const expenseByMonth = new Map<string, number>();
        for (const voucher of vouchers) {
          if (voucher.kind !== "pay" || voucher.settlementMonth !== null)
            continue;
          expenseByMonth.set(
            voucher.month,
            (expenseByMonth.get(voucher.month) ?? 0) + voucher.amount,
          );
        }
        const months = summary.months.map((entry) => entry.month);
        expect([...months].sort().reverse()).toEqual(months);
        for (const entry of summary.months) {
          expect(entry.revenue).toBe(revenueByMonth.get(entry.month) ?? 0);
          expect(entry.expense).toBe(expenseByMonth.get(entry.month) ?? 0);
          expect(entry.result).toBe(entry.revenue - entry.expense);
        }
        const postedRevenue = [...revenueByMonth.values()].reduce(
          (sum, value) => sum + value,
          0,
        );
        expect(
          summary.months.reduce((sum, entry) => sum + entry.revenue, 0),
        ).toBe(postedRevenue);
      },
    ),
  );
});

describe("receivable board invariants", () => {
  const partnerArb = fc.record({
    id: fc.string({ minLength: 1, maxLength: 8 }),
    paymentMode: fc.constantFrom(
      "prepaid",
      "postpaid",
      "credit",
    ) as fc.Arbitrary<"prepaid" | "postpaid" | "credit">,
  });

  function fakePartner(record: {
    id: string;
    paymentMode: "prepaid" | "postpaid" | "credit";
  }): CatalogPartner {
    return {
      id: record.id,
      code: `P-${record.id}`,
      name: `Partner ${record.id}`,
      fullName: null,
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
      paymentMode: record.paymentMode,
      salespersonId: null,
      brands: [],
      isCustomer: true,
      isSupplier: false,
      supplierKind: null,
      active: true,
    };
  }

  function fakeOrder(record: {
    id: string;
    customerId: string;
    state: "draft" | "sale" | "cancel";
    amountToCollect: number;
    orderReceivable: number;
    createdAt: string;
  }): OrderView {
    return {
      id: record.id,
      code: `DH-${record.id}`,
      quotationId: null,
      quotationCode: null,
      customer: {
        id: record.customerId,
        code: `P-${record.customerId}`,
        name: `Partner ${record.customerId}`,
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      salesperson: null,
      brand: null,
      paymentMode: "prepaid",
      vatRate: 8,
      productGroup: "laminated_pouch" as ProductGroup,
      printType: "no_print",
      route: "in_house",
      orderType: null,
      designFileKey: null,
      state: record.state,
      createdAt: record.createdAt,
      updatedAt: record.createdAt,
      hasLiveChildren: false,
      invoiced: false,
      invoiceNumber: null,
      note: null,
      hasPendingPlateFee: false,
      tool: { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 0 },
      lines: [],
      goods: record.amountToCollect,
      toolAmount: 0,
      toolCharges: [],
      toolChargeAmount: 0,
      orderTotal: record.amountToCollect,
      settlementTotal: record.amountToCollect,
      amountToCollect: record.amountToCollect,
      orderPaid: record.amountToCollect - record.orderReceivable,
      orderReceivable: record.orderReceivable,
      refundDue: 0,
      requiredDeposit: null,
      missingPrice: false,
      singleRoute: true,
      needsBrand: false,
      printed: false,
      full: false,
      completed: false,
    };
  }

  check(
    "board total conserves every included order receivable",
    fc.property(
      fc.array(partnerArb, { maxLength: 4 }),
      fc.array(
        fc.record({
          state: fc.constantFrom("draft", "sale", "cancel") as fc.Arbitrary<
            "draft" | "sale" | "cancel"
          >,
          amountToCollect: fc.integer({ min: 0, max: 10_000_000 }),
          orderReceivable: fc.integer({ min: 0, max: 10_000_000 }),
          createdAt: fc.constantFrom(
            "2026-10-01T00:00:00.000Z",
            "2026-10-02T00:00:00.000Z",
            "2026-11-01T00:00:00.000Z",
          ),
        }),
        { maxLength: 10 },
      ),
      (partnerRecords, orderRecords) => {
        const partners = partnerRecords.map(fakePartner);
        const orders = orderRecords.map((record, index) => {
          const pool =
            partners.length > 0
              ? partners
              : [fakePartner({ id: "solo", paymentMode: "prepaid" })];
          const owner = pool[index % pool.length] as CatalogPartner;
          return fakeOrder({
            id: `o-${index}`,
            customerId: owner.id,
            state: record.state,
            amountToCollect: record.amountToCollect,
            orderReceivable: record.orderReceivable,
            createdAt: record.createdAt,
          });
        });
        const board = groupReceivables(
          orders,
          partners,
          new Date("2026-12-01T00:00:00.000Z"),
        );
        const included = orders.filter(
          (order) => order.state === "sale" && order.orderReceivable > 0,
        );
        expect(board.total).toBe(
          included.reduce((sum, order) => sum + order.orderReceivable, 0),
        );
        expect(board.total).toBe(
          board.partners.reduce((sum, partner) => sum + partner.receivable, 0),
        );
        for (const partner of board.partners) {
          expect(partner.receivable).toBe(
            partner.totalBilled - partner.totalPaid,
          );
          const createdAts = partner.orders.map((order) => order.createdAt);
          expect([...createdAts].sort()).toEqual(createdAts);
        }
        const totals = board.partners.map((partner) => partner.receivable);
        expect([...totals].sort((left, right) => right - left)).toEqual(totals);
      },
    ),
  );
});

describe("print payment schedule invariants", () => {
  check(
    "ready-made schedule names two tranches around half the VAT-inclusive goods",
    fc.property(fc.integer({ min: 0, max: 500_000_000 }), (subtotal) => {
      const payments = readyMadePayments(subtotal, 8);
      expect(payments).toHaveLength(2);
      const half = fmtVND(Math.round(subtotal * 1.08) / 2);
      expect(payments[0]?.detail).toContain(half);
      expect(payments[1]?.detail).toContain(half);
    }),
  );

  check(
    "custom schedule mentions the shaft tranche only when a shaft exists",
    fc.property(
      fc.integer({ min: 0, max: 500_000_000 }),
      fc.integer({ min: 0, max: 50_000_000 }),
      (bagSubtotal, shaftSubtotal) => {
        const payments = customPayments(bagSubtotal, shaftSubtotal, 8);
        expect(payments).toHaveLength(2);
        const halfBag = fmtVND(Math.round(bagSubtotal * 1.08) / 2);
        expect(payments[1]?.detail).toContain(halfBag);
        if (shaftSubtotal > 0) {
          expect(payments[0]?.detail).toContain("100% tiền trục");
          expect(payments[0]?.detail).toContain(
            fmtVND(Math.round(shaftSubtotal * 1.08)),
          );
        } else {
          expect(payments[0]?.detail).not.toContain("100% tiền trục");
        }
      },
    ),
  );

  check(
    "amounts in words are deterministic and capitalized",
    fc.property(fc.integer({ min: 0, max: 99_999_999_999 }), (amount) => {
      const words = numberToVietnameseWords(amount);
      expect(numberToVietnameseWords(amount)).toBe(words);
      expect(words.length).toBeGreaterThan(0);
      const capitalized = capitalizeWords(amount);
      expect(capitalized.slice(1)).toBe(words.slice(1));
      expect(capitalized.charAt(0)).toBe(words.charAt(0).toUpperCase());
      if (amount === 0) expect(words).toBe("không");
    }),
  );
});
