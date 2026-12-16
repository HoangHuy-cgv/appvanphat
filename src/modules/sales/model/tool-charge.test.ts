import { describe, expect, it } from "vitest";

import {
  approvedChargeBase,
  chargeOrderRefusal,
  chargeStateRefusal,
  chargeTotals,
  parseChargeAmount,
  selfApprovalRefusal,
  type ToolChargeView,
} from "./tool-charge.ts";

function charge(overrides: Partial<ToolChargeView> = {}): ToolChargeView {
  return {
    id: "charge-1",
    code: "TC-2611-001",
    orderId: "order-1",
    printToolId: "tool-1",
    printToolCode: "TR-1",
    printToolProduct: "Túi A",
    amount: 1_000_000,
    vatRate: 8,
    vatAmount: 80_000,
    total: 1_080_000,
    state: "draft",
    chargeMonth: "2026-11",
    note: null,
    createdBy: "accountant-1",
    approvedBy: null,
    approvedAt: null,
    createdAt: "2026-11-15T00:00:00.000Z",
    updatedAt: "2026-11-15T00:00:00.000Z",
    ...overrides,
  };
}

describe("post-sale tool charge model", () => {
  it("computes 8% VAT once on the pre-VAT amount and rounds to the dong", () => {
    expect(chargeTotals(1_000_000)).toEqual({
      vatRate: 8,
      vatAmount: 80_000,
      total: 1_080_000,
    });
    expect(chargeTotals(12_345)).toEqual({
      vatRate: 8,
      vatAmount: 988,
      total: 13_333,
    });
  });

  it("refuses a draft, cancelled, or completed order and accepts an open sale order", () => {
    expect(chargeOrderRefusal({ state: "draft", completed: false })).toBe(
      "invalid_order_state",
    );
    expect(chargeOrderRefusal({ state: "cancel", completed: false })).toBe(
      "invalid_order_state",
    );
    expect(chargeOrderRefusal({ state: "sale", completed: true })).toBe(
      "invalid_order_state",
    );
    expect(chargeOrderRefusal({ state: "sale", completed: false })).toBeNull();
  });

  it("refuses the creator approving their own draft", () => {
    expect(selfApprovalRefusal("accountant-1", "accountant-1")).toBe(
      "self_approval",
    );
    expect(selfApprovalRefusal("accountant-1", "director-1")).toBeNull();
    expect(selfApprovalRefusal("director-1", "accountant-1")).toBeNull();
  });

  it("allows update, cancel, and approve only while the charge is a draft", () => {
    expect(chargeStateRefusal("draft", "update")).toBeNull();
    expect(chargeStateRefusal("draft", "cancel")).toBeNull();
    expect(chargeStateRefusal("draft", "approve")).toBeNull();
    for (const state of ["approved", "cancel"] as const) {
      expect(chargeStateRefusal(state, "update")).toBe(
        "invalid_tool_charge_state",
      );
      expect(chargeStateRefusal(state, "cancel")).toBe(
        "invalid_tool_charge_state",
      );
      expect(chargeStateRefusal(state, "approve")).toBe(
        "invalid_tool_charge_state",
      );
    }
  });

  it("sums only approved charges as the pre-VAT order base", () => {
    expect(
      approvedChargeBase([
        charge({ id: "a", state: "approved", amount: 1_000_000 }),
        charge({ id: "b", state: "draft", amount: 500_000 }),
        charge({ id: "c", state: "cancel", amount: 700_000 }),
        charge({ id: "d", state: "approved", amount: 250_000 }),
      ]),
    ).toBe(1_250_000);
  });

  it("accepts a whole positive amount and refuses zero, negatives, and fractions", () => {
    expect(parseChargeAmount(1)).toBe(1);
    expect(parseChargeAmount("250000")).toBe(250_000);
    expect(() => parseChargeAmount(0)).toThrow("invalid_tool_charge");
    expect(() => parseChargeAmount(-5)).toThrow("invalid_tool_charge");
    expect(() => parseChargeAmount(1.5)).toThrow("invalid_tool_charge");
  });
});
