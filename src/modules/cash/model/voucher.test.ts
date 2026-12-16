import { describe, expect, it } from "vitest";

import {
  ACCOUNTS,
  MoneyError,
  PAY_CATEGORIES,
  PAYMENT_CATEGORY_SPECS,
  RECEIPT_CATEGORY_SPECS,
  VOUCHER_CATEGORIES,
  assertAllocationsWithinAmount,
  categoryAccountCode,
  categorySpec,
  parseCategoryOf,
  computeUnallocatedAmount,
  initialVoucherState,
  parseAccount,
  parseVoucherAmount,
} from "./voucher.ts";
import { parseOwner } from "./blowing-payout.ts";

describe("money voucher model", () => {
  it("rejects zero or negative voucher amounts", () => {
    expect(() => parseVoucherAmount(0)).toThrow(MoneyError);
    expect(() => parseVoucherAmount(-100)).toThrow(MoneyError);
    expect(() => parseVoucherAmount(12.5)).toThrow(MoneyError);
    expect(parseVoucherAmount("500000")).toBe(500_000);
  });

  it("enforces allocation sums <= voucher amount", () => {
    expect(
      assertAllocationsWithinAmount(1_000_000, [
        { allocatedAmount: 600_000 },
        { allocatedAmount: 400_000 },
      ]),
    ).toBe(1_000_000);
    expect(() =>
      assertAllocationsWithinAmount(1_000_000, [
        { allocatedAmount: 600_000 },
        { allocatedAmount: 500_000 },
      ]),
    ).toThrow(MoneyError);
    expect(() =>
      assertAllocationsWithinAmount(1_000_000, [
        { allocatedAmount: 600_000 },
        { allocatedAmount: 500_000 },
      ]),
    ).toThrow("exceeds voucher amount");
  });

  it("subtracts allocated lines and posted refund lines from unallocated advance", () => {
    expect(computeUnallocatedAmount(2_000_000, 1_200_000, 300_000)).toBe(
      500_000,
    );
    expect(computeUnallocatedAmount(500_000, 500_000, 0)).toBe(0);
  });

  it("routes initial voucher state cleanly by creator role, kind, and category", () => {
    expect(initialVoucherState("sales", "customer_receipt", "receive")).toBe(
      "draft",
    );
    expect(
      initialVoucherState("accountant", "customer_receipt", "receive"),
    ).toBe("posted");
    expect(initialVoucherState("accountant", "customer_refund", "pay")).toBe(
      "draft",
    );
    expect(initialVoucherState("director", "customer_refund", "pay")).toBe(
      "posted",
    );
    expect(initialVoucherState("accountant", "operations", "pay")).toBe(
      "unapproved",
    );
    expect(initialVoucherState("director", "operations", "pay")).toBe("posted");
    expect(initialVoucherState("sales", "operations", "pay")).toBe("draft");
  });

  it("validates supported bank/cash accounts", () => {
    expect([...ACCOUNTS]).toEqual(["sacom", "acb", "vietcom", "cash"]);
    expect(parseAccount("sacom")).toBe("sacom");
    expect(parseAccount("cash")).toBe("cash");
    expect(() => parseAccount("momo")).toThrow(MoneyError);
  });
  it("keeps the 7 receipt and 14 payment categories with their reference accounts", () => {
    expect(
      RECEIPT_CATEGORY_SPECS.map((spec) => [
        spec.code,
        spec.accountCode,
        spec.party,
      ]),
    ).toEqual([
      ["customer_receipt", "131", "customer"],
      ["film_sale_receipt", "131", "customer"],
      ["scrap_sale", "711", "none"],
      ["advance_return", "141", "employee_optional"],
      ["bank_interest", "515", "none"],
      ["supplier_refund", "331", "supplier"],
      ["other", "711", "partner_optional"],
    ]);
    expect(
      PAYMENT_CATEGORY_SPECS.map((spec) => [
        spec.code,
        spec.accountCode,
        spec.party,
      ]),
    ).toEqual([
      ["supplier_payment", "331", "supplier"],
      ["customer_refund", "131", "customer"],
      ["salary", "334", "employee"],
      ["staff_advance", "141", "employee_optional"],
      ["raw_material_purchase", "152", "partner_optional"],
      ["tools_purchase", "153", "partner_optional"],
      ["machinery_purchase", "211", "partner_optional"],
      ["tax_payment", "333", "none"],
      ["social_insurance", "338", "none"],
      ["operations", "627", "partner_optional"],
      ["loan_interest", "635", "none"],
      ["logistics", "641", "partner_optional"],
      ["office_expense", "642", "partner_optional"],
      ["other", "811", "partner_optional"],
    ]);
    expect(VOUCHER_CATEGORIES).toHaveLength(20);
    expect(PAY_CATEGORIES).toHaveLength(13);
    expect(PAY_CATEGORIES).not.toContain("customer_refund");
  });

  it("reads the reference account by kind, so the two other codes differ", () => {
    expect(categoryAccountCode("receive", "other")).toBe("711");
    expect(categoryAccountCode("pay", "other")).toBe("811");
    expect(categoryAccountCode("receive", "bank_interest")).toBe("515");
    expect(() => categoryAccountCode("pay", "bank_interest")).toThrow(
      MoneyError,
    );
    expect(() => categorySpec("receive", "cash_transfer")).toThrow(MoneyError);
    expect(() => parseCategoryOf("pay", "cash_transfer")).toThrow(MoneyError);
    expect(() => parseCategoryOf("pay", "customer_refund", true)).toThrow(
      MoneyError,
    );
    expect(parseCategoryOf("receive", "advance_return", true)).toBe(
      "advance_return",
    );
  });
});

describe("blowing owner", () => {
  it("refuses an owner outside the two Blowing owners", () => {
    expect(() => parseOwner("khach")).toThrow(
      expect.objectContaining({ name: "MoneyError", code: "invalid_owner" }),
    );
    expect(parseOwner("van_phat")).toBe("van_phat");
  });
});
