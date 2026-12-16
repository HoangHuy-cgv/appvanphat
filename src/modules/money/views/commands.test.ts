import { describe, expect, it } from "vitest";

import {
  commandFromDraft,
  routeAfter,
  type ComposeContext,
  type MoneyCommand,
} from "./commands.ts";
import type { MoneyRoute } from "./lens.ts";

const ctx: ComposeContext = {
  parties: [
    { id: "c1", code: "DT-1", name: "An", stands: ["customer"] },
    { id: "s1", code: "DT-2", name: "NCC", stands: ["supplier"] },
  ],
  people: [{ id: "e1", name: "Lan" }],
  orders: [
    {
      id: "o1",
      createdAt: "2026-10-01T00:00:00.000Z",
      summary: "Tui An",
      partnerId: "c1",
      receivable: 50,
    },
  ],
  receipts: [
    {
      id: "v1",
      createdAt: "2026-10-01T00:00:00.000Z",
      account: "cash",
      partnerId: "c1",
      unallocatedAmount: 40,
    },
  ],
};

const fields = {
  account: "cash" as const,
  unit: "van_phat" as const,
  amount: "100",
  note: "",
};

describe("commandFromDraft", () => {
  it("builds receipts across all six categories and refuses an allocation past the amount", () => {
    const ok = commandFromDraft(
      {
        document: "receive",
        category: "customer_receipt",
        fields: { ...fields, amount: "80" },
        partnerId: "c1",
        employeeId: null,
        allocations: [],
      },
      ctx,
    );
    expect(ok).toEqual({
      ok: true,
      command: {
        kind: "create-receipt",
        category: "customer_receipt",
        partnerId: "c1",
        employeeId: null,
        account: "cash",
        unit: "van_phat",
        amount: 80,
        note: null,
        allocations: [],
      },
    });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "scrap_sale",
          fields: { ...fields, amount: "80" },
          partnerId: null,
          employeeId: null,
          allocations: [],
        },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: {
        kind: "create-receipt",
        category: "scrap_sale",
        partnerId: null,
      },
    });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "advance_return",
          fields: { ...fields, amount: "80" },
          partnerId: null,
          employeeId: "e1",
          allocations: [],
        },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: {
        kind: "create-receipt",
        category: "advance_return",
        employeeId: "e1",
      },
    });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "bank_interest",
          fields: { ...fields, amount: "80" },
          partnerId: null,
          employeeId: null,
          allocations: [],
        },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: {
        kind: "create-receipt",
        category: "bank_interest",
        partnerId: null,
        employeeId: null,
      },
    });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "supplier_refund",
          fields: { ...fields, amount: "80" },
          partnerId: "s1",
          employeeId: null,
          allocations: [],
        },
        ctx,
      ),
    ).toEqual({
      ok: true,
      command: {
        kind: "create-receipt",
        category: "supplier_refund",
        partnerId: "s1",
        employeeId: null,
        account: "cash",
        unit: "van_phat",
        amount: 80,
        note: null,
        allocations: [],
      },
    });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "other",
          fields: { ...fields, amount: "80" },
          partnerId: "s1",
          employeeId: null,
          allocations: [],
        },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: { kind: "create-receipt", category: "other", partnerId: "s1" },
    });
    const over = commandFromDraft(
      {
        document: "receive",
        category: "customer_receipt",
        fields,
        partnerId: "c1",
        employeeId: null,
        allocations: [{ orderId: "o1", amount: "150" }],
      },
      ctx,
    );
    expect(over).toEqual({ ok: false });
  });

  it("refuses supplier_refund when partner is missing, customer-only, or carries allocations or an employee", () => {
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "supplier_refund",
          fields,
          partnerId: null,
          employeeId: null,
          allocations: [],
        },
        ctx,
      ),
    ).toEqual({ ok: false });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "supplier_refund",
          fields,
          partnerId: "c1",
          employeeId: null,
          allocations: [],
        },
        ctx,
      ),
    ).toEqual({ ok: false });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "supplier_refund",
          fields,
          partnerId: "s1",
          employeeId: null,
          allocations: [{ orderId: "o1", amount: "10" }],
        },
        ctx,
      ),
    ).toEqual({ ok: false });
    expect(
      commandFromDraft(
        {
          document: "receive",
          category: "supplier_refund",
          fields,
          partnerId: "s1",
          employeeId: "e1",
          allocations: [],
        },
        ctx,
      ),
    ).toEqual({ ok: false });
  });

  it("refuses a refund past the receipt and a transfer between one account", () => {
    expect(
      commandFromDraft(
        { document: "refund", fields, partnerId: "c1", voucherId: "missing" },
        ctx,
      ),
    ).toEqual({ ok: false });
    expect(
      commandFromDraft(
        {
          document: "transfer",
          fromAccount: "cash",
          toAccount: "cash",
          unit: "van_phat",
          amount: "10",
          note: "",
        },
        ctx,
      ),
    ).toEqual({ ok: false });
  });
});

describe("routeAfter", () => {
  const receive: MoneyRoute = {
    surface: "cashbook",
    kind: "receive",
    state: "draft",
    focus: { mode: "shut" },
  };

  it("validates counterparty rules for payment categories including staff_advance", () => {
    expect(
      commandFromDraft(
        { document: "pay", category: "tax_payment", fields, partnerId: "s1" },
        ctx,
      ),
    ).toEqual({ ok: false });
    expect(
      commandFromDraft(
        {
          document: "pay",
          category: "staff_advance",
          fields,
          employeeId: "e1",
        },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: {
        kind: "create-payment",
        category: "staff_advance",
        partnerId: null,
        employeeId: "e1",
      },
    });
    expect(
      commandFromDraft(
        {
          document: "pay",
          category: "staff_advance",
          fields,
          employeeId: null,
        },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: {
        kind: "create-payment",
        category: "staff_advance",
        partnerId: null,
        employeeId: null,
      },
    });
    expect(
      commandFromDraft(
        {
          document: "pay",
          category: "raw_material_purchase",
          fields,
          partnerId: "s1",
        },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: {
        kind: "create-payment",
        category: "raw_material_purchase",
        partnerId: "s1",
      },
    });
    expect(
      commandFromDraft(
        { document: "pay", category: "tax_payment", fields, partnerId: null },
        ctx,
      ),
    ).toMatchObject({
      ok: true,
      command: { category: "tax_payment", partnerId: null, employeeId: null },
    });
  });

  it("opens the new voucher on cashbook with the state filter cleared", () => {
    const command: MoneyCommand = {
      kind: "create-receipt",
      category: "customer_receipt",
      partnerId: "c1",
      employeeId: null,
      account: "cash",
      unit: "van_phat",
      amount: 80,
      note: null,
      allocations: [],
    };
    expect(
      routeAfter(receive, command, {
        document: "voucher",
        id: "v9",
        code: "PT-9",
        kind: "receive",
        state: "posted",
      }),
    ).toEqual({
      surface: "cashbook",
      kind: "all",
      state: "all",
      focus: { mode: "view", voucherId: "v9" },
    });
  });

  it("keeps the current filter when posting and shows a transfer code on cashbook", () => {
    expect(
      routeAfter(
        receive,
        { kind: "post", voucherId: "v9" },
        {
          document: "voucher",
          id: "v9",
          code: "PT-9",
          kind: "receive",
          state: "posted",
        },
      ),
    ).toEqual({ ...receive, focus: { mode: "view", voucherId: "v9" } });
    expect(
      routeAfter(
        { surface: "accounts", focus: { mode: "shut" } },
        {
          kind: "create-transfer",
          fromAccount: "cash",
          toAccount: "acb",
          unit: "van_phat",
          amount: 10,
          note: null,
        },
        { document: "transfer", code: "TR-1" },
      ),
    ).toEqual({
      surface: "cashbook",
      kind: "all",
      state: "all",
      focus: { mode: "moved", code: "TR-1" },
    });
  });
});
