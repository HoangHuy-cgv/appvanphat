import { describe, expect, it } from "vitest";

import {
  ACCOUNTS,
  MONEY_ERROR_CODES,
  type LedgerRow,
  type MoneyBoard,
} from "../../cash/public.ts";
import {
  ACCOUNT_CHOICES,
  categoryLabel,
  categoryWithAccount,
  ledgerGrid,
  ledgerSubject,
  moneyErrorLabel,
  moneyKpiDisplayValues,
} from "./labels.ts";

describe("money error labels", () => {
  it("translates every money code and the shared guard codes", () => {
    for (const code of [
      ...MONEY_ERROR_CODES,
      "no_permission",
      "unauthorized",
    ]) {
      const label = moneyErrorLabel(code);
      expect(label.trim()).not.toBe("");
      expect(label).not.toBe(code);
    }
  });

  it("returns a Vietnamese fallback for a code nobody translated", () => {
    expect(moneyErrorLabel("some_future_code")).not.toBe("some_future_code");
    expect(moneyErrorLabel("some_future_code")).toMatch(/lỗi/i);
  });
});

describe("money labels", () => {
  it("labels the ambiguous other category by voucher kind", () => {
    expect(categoryLabel("other", "receive")).toBe("Thu khác");
    expect(categoryLabel("other", "pay")).toBe("Chi khác");
    expect(categoryLabel("other")).toBe("Khác");
    expect(categoryWithAccount("customer_receipt", "receive")).toBe(
      "131 · Thu khách",
    );
    expect(categoryWithAccount("supplier_payment", "pay")).toBe(
      "331 · Trả tiền NCC",
    );
    expect(categoryWithAccount("other", "receive")).toBe("711 · Thu khác");
    expect(categoryWithAccount("other", "pay")).toBe("811 · Chi khác");
  });

  it("keeps the account choices in the shared display order", () => {
    expect([...ACCOUNT_CHOICES]).toEqual([...ACCOUNTS]);
    expect([...ACCOUNT_CHOICES]).toEqual(["sacom", "acb", "vietcom", "cash"]);
  });

  it("resolves ledgerSubject prioritizing employeeName, partnerName, then note", () => {
    const base: LedgerRow = {
      id: "v1",
      code: "PT-1",
      kind: "receive",
      category: "advance_return",
      state: "posted",
      unit: "van_phat",
      account: "cash",
      amount: 100,
      allocatedAmount: 0,
      unallocatedAmount: 0,
      partnerId: null,
      partnerName: null,
      employeeId: "e1",
      employeeName: "Lan",
      note: "Hoàn ứng công tác",
      createdBy: "e1",
      createdAt: "2026-11-18T00:00:00Z",
      updatedAt: "2026-11-18T00:00:00Z",
    };
    expect(ledgerSubject(base)).toBe("Lan");
    expect(
      ledgerSubject({ ...base, employeeName: null, partnerName: "An Nhiên" }),
    ).toBe("An Nhiên");
    expect(
      ledgerSubject({ ...base, employeeName: null, partnerName: null }),
    ).toBe("Hoàn ứng công tác");
  });

  it("includes unallocated_amount in ledgerGrid only for customer_receipt", () => {
    const base: LedgerRow = {
      id: "v1",
      code: "PT-1",
      kind: "receive",
      category: "customer_receipt",
      state: "posted",
      unit: "van_phat",
      account: "cash",
      amount: 500_000,
      allocatedAmount: 0,
      unallocatedAmount: 500_000,
      partnerId: "p1",
      partnerName: "An Nhiên",
      employeeId: null,
      employeeName: null,
      note: null,
      createdBy: "e1",
      createdAt: "2026-11-18T00:00:00Z",
      updatedAt: "2026-11-18T00:00:00Z",
    };
    expect(ledgerGrid(base)).toContainEqual({
      label: "Còn chưa phân bổ",
      value: "500.000 đ",
    });
    expect(
      ledgerGrid({ ...base, category: "supplier_refund" }).map(
        (field) => field.label,
      ),
    ).not.toContain("Còn chưa phân bổ");
    expect(
      ledgerGrid({ ...base, kind: "pay", category: "supplier_payment" }).map(
        (field) => field.label,
      ),
    ).not.toContain("Còn chưa phân bổ");
  });
});

function kpiVoucher(overrides: Partial<LedgerRow>): LedgerRow {
  return {
    id: "v1",
    code: "PT-1",
    kind: "receive",
    category: "customer_receipt",
    partnerId: null,
    partnerName: null,
    employeeId: null,
    employeeName: null,
    account: "sacom",
    unit: "van_phat",
    amount: 0,
    allocatedAmount: 0,
    unallocatedAmount: 0,
    state: "posted",
    note: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    createdBy: "director",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function kpiBoard(overrides: Partial<MoneyBoard> = {}): MoneyBoard {
  return {
    receivables: { total: 0, partners: [] },
    payables: { total: 0, partners: [] },
    blowingReceivables: { total: 0, partners: [] },
    blowingPayables: { total: 0, partners: [] },
    blowingInternalDebts: { total: 0, sellers: [] },
    accounts: { total: 0, items: [] },
    vouchers: [],
    blowing: { fund: 0, months: [], rows: [], sales: [] },
    ...overrides,
  };
}

describe("money KPI display values", () => {
  it("separates Sổ quỹ thu-chi flow from the Tài khoản balance", () => {
    const values = moneyKpiDisplayValues(
      kpiBoard({
        vouchers: [
          kpiVoucher({ id: "r1", kind: "receive", amount: 3_000_000 }),
          kpiVoucher({
            id: "p1",
            code: "PC-1",
            kind: "pay",
            category: "operations",
            amount: 250_000,
          }),
        ],
        accounts: { total: 4_750_000, items: [] },
      }),
    );
    expect(values.cashbook).toBe("2.750.000 đ");
    expect(values.accounts).toBe("4.750.000 đ");
  });

  it("counts only posted vouchers in the cashbook flow", () => {
    const values = moneyKpiDisplayValues(
      kpiBoard({
        vouchers: [
          kpiVoucher({ id: "r1", kind: "receive", amount: 1_000_000 }),
          kpiVoucher({
            id: "d1",
            kind: "receive",
            amount: 900_000,
            state: "draft",
          }),
          kpiVoucher({
            id: "u1",
            code: "PC-1",
            kind: "pay",
            category: "operations",
            amount: 400_000,
            state: "unapproved",
          }),
          kpiVoucher({
            id: "c1",
            kind: "receive",
            amount: 700_000,
            state: "cancel",
          }),
        ],
      }),
    );
    expect(values.cashbook).toBe("1.000.000 đ");
  });

  it("shows Còn phải trả as 0 đ when empty, never an em dash", () => {
    const values = moneyKpiDisplayValues(kpiBoard());
    expect(values.payable).toBe("0 đ");
    expect(values.payable).not.toBe("—");
    expect(values.cashbook).toBe("0 đ");
    expect(values.accounts).toBe("0 đ");
  });

  it("keeps receivable and payable totals as formatted đồng", () => {
    const values = moneyKpiDisplayValues(
      kpiBoard({
        receivables: { total: 1_500_000, partners: [] },
        payables: { total: 600_000, partners: [] },
      }),
    );
    expect(values.receivable).toBe("1.500.000 đ");
    expect(values.payable).toBe("600.000 đ");
  });
});
