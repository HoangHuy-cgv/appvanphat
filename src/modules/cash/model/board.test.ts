import { describe, expect, it } from "vitest";

import type { FilmSaleView } from "./film-sale.ts";
import type { TransferView } from "./transfer.ts";
import {
  accountBoard,
  blowingActions,
  blowingMonthIds,
  filterLedger,
  inSpan,
  ledgerActions,
  narrowPartners,
  postedAmount,
  receivableLines,
  refundReceipts,
  sliceBlowing,
  type BlowingLine,
  type LedgerRow,
  type ReceivablePartner,
} from "./board.ts";

const NOW = new Date("2026-10-15T06:00:00Z");

function order(
  id: string,
  code: string,
  receivable = 100,
): ReceivablePartner["orders"][number] {
  return {
    id,
    code,
    createdAt: "2026-10-01T00:00:00.000Z",
    daysOwed: 0,
    state: "sale",
    summary: "Tui An",
    invoiced: false,
    invoiceNumber: null,
    delivered: false,
    amountToCollect: receivable,
    paid: 0,
    receivable,
  };
}

function partner(
  partnerId: string,
  name: string,
  orders: ReceivablePartner["orders"],
): ReceivablePartner {
  return {
    partnerId,
    code: partnerId,
    name,
    role: "customer",
    paymentMode: "prepaid",
    totalBilled: 100,
    totalPaid: 0,
    receivable: 100,
    orders,
  };
}

function voucher(
  patch: Partial<LedgerRow> & Pick<LedgerRow, "id" | "kind" | "state">,
): LedgerRow {
  return {
    code: patch.id,
    category: "customer_receipt",
    partnerId: "p1",
    partnerName: "An",
    employeeId: null,
    employeeName: null,
    account: "cash",
    unit: "van_phat",
    amount: 100,
    allocatedAmount: 0,
    unallocatedAmount: 100,
    note: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    createdBy: "e1",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...patch,
  };
}

function blowing(
  patch: Partial<BlowingLine> & Pick<BlowingLine, "id" | "month">,
): BlowingLine {
  return {
    code: patch.id,
    kind: "receive",
    category: "customer_receipt",
    account: "cash",
    unit: "blowing_machine",
    amount: 50,
    note: null,
    state: "posted",
    settlement: false,
    createdAt: "2026-10-01T00:00:00.000Z",
    ...patch,
  };
}

describe("receivable lines", () => {
  const partners = [
    partner("p1", "An", [order("o1", "DH-1"), order("o2", "DH-2")]),
    partner("p2", "Binh", [order("o3", "DH-3")]),
  ];

  it("lists partners and only the open partner's orders when the query is empty", () => {
    const lines = receivableLines(partners, "p1", "");
    expect(
      lines.map((line) =>
        line.level === "partner" ? line.partner.partnerId : line.order.id,
      ),
    ).toEqual(["p1", "o1", "o2", "p2"]);
  });

  it("shows an order the query hits without opening its partner", () => {
    const lines = receivableLines(partners, null, "dh-3");
    expect(
      lines.map((line) =>
        line.level === "partner" ? line.partner.name : line.order.code,
      ),
    ).toEqual(["Binh", "DH-3"]);
  });
});

describe("ledger filter", () => {
  const rows = [
    voucher({ id: "r1", kind: "receive", state: "draft", partnerName: "An" }),
    voucher({
      id: "r2",
      kind: "receive",
      state: "posted",
      partnerName: "Binh",
    }),
    voucher({
      id: "p1",
      kind: "pay",
      state: "draft",
      category: "salary",
      partnerName: null,
    }),
  ];

  it("keeps one kind and one state, then matches the query", () => {
    expect(
      filterLedger(rows, "receive", "draft", "").map((row) => row.id),
    ).toEqual(["r1"]);
    expect(
      filterLedger(rows, "receive", "all", "binh").map((row) => row.id),
    ).toEqual(["r2"]);
    expect(filterLedger(rows, "pay", "all", "").map((row) => row.id)).toEqual([
      "p1",
    ]);
  });
});

describe("blowing slice", () => {
  const rows = [
    blowing({ id: "b1", month: "2026-09", settlement: true, amount: 999 }),
    blowing({ id: "b2", month: "2026-10", amount: 10 }),
  ];
  const sale: FilmSaleView = {
    id: "sale-1",
    code: "BM-2609-001",
    buyer: "van_phat",
    seller: "van_phat",
    partnerId: null,
    customerId: null,
    partnerName: null,
    customerName: null,
    materialId: "film-1",
    materialName: "Mang thoi PE",
    quantity: 100,
    unitPrice: 10_000,
    subtotal: 1_000_000,
    vatRate: 8,
    vat: 80_000,
    total: 1_080_000,
    state: "posted",
    invoiced: false,
    invoiceNumber: null,
    note: null,
    createdAt: "2026-09-15T03:00:00.000Z",
    updatedAt: "2026-09-15T03:00:00.000Z",
    month: "2026-09",
  };

  it("lists months newest first, including a settlement-only month", () => {
    expect(blowingMonthIds(rows, [])).toEqual(["2026-10", "2026-09"]);
  });

  it("copies the month totals and the fund instead of summing the rows", () => {
    const slice = sliceBlowing(
      {
        fund: 40,
        months: [{ month: "2026-10", revenue: 10, expense: 3, result: 7 }],
        rows,
        sales: [],
      },
      "2026-09",
      NOW,
    );
    expect(slice.totals).toEqual({
      revenue: 0,
      expense: 0,
      result: 0,
      fund: 40,
    });
    expect(slice.rows.map((row) => row.id)).toEqual(["b1"]);
    expect(slice.month).toBe("2026-09");
  });

  it("uses the current Ho Chi Minh month when the board and the lens have none", () => {
    const slice = sliceBlowing(
      { fund: 0, months: [], rows: [], sales: [] },
      null,
      NOW,
    );
    expect(slice.month).toBe("2026-10");
    expect(slice.totals.fund).toBe(0);
  });

  it("lists and filters a sale-only month", () => {
    expect(blowingMonthIds([], [sale])).toEqual(["2026-09"]);
    const slice = sliceBlowing(
      { fund: 0, months: [], rows: [], sales: [sale] },
      null,
      NOW,
    );
    expect(slice.month).toBe("2026-09");
    expect(slice.sales).toEqual([sale]);
  });

  it("does not list a month whose only film sale is cancelled", () => {
    expect(blowingMonthIds([], [{ ...sale, state: "cancel" }])).toEqual([]);
  });
});

describe("money actions", () => {
  const openOrder = order("o1", "DH-1", 80);

  it("posts a draft, edits it, and withholds Hoàn khách posting from the accountant", () => {
    const draft = voucher({
      id: "d",
      kind: "pay",
      state: "draft",
      category: "customer_refund",
    });
    expect(
      ledgerActions(draft, "accountant", []).map((action) => action.type),
    ).toEqual(["edit", "cancel"]);
    expect(
      ledgerActions(draft, "director", []).map((action) => action.type),
    ).toEqual(["edit", "post", "cancel"]);
  });

  it("requires a reason to cancel a posted row and offers allocation only with open orders", () => {
    const posted = voucher({
      id: "p",
      kind: "receive",
      state: "posted",
      unallocatedAmount: 40,
    });
    expect(ledgerActions(posted, "accountant", [])).toEqual([
      { type: "cancel", voucherId: "p", reason: "required" },
    ]);
    const withOrders = ledgerActions(posted, "director", [openOrder]);
    expect(withOrders[1]).toEqual({
      type: "allocate",
      voucherId: "p",
      remaining: 40,
      orders: [
        {
          id: "o1",
          code: "DH-1",
          createdAt: "2026-10-01T00:00:00.000Z",
          summary: "Tui An",
          receivable: 80,
        },
      ],
    });
  });

  it("drops every action on a cancelled row and on a settlement blowing row", () => {
    expect(
      ledgerActions(
        voucher({ id: "c", kind: "receive", state: "cancel" }),
        "director",
        [],
      ),
    ).toEqual([]);
    expect(
      blowingActions(
        blowing({ id: "s", month: "2026-10", settlement: true }),
        "director",
      ),
    ).toEqual([]);
    expect(
      blowingActions(blowing({ id: "n", month: "2026-10" }), "director"),
    ).toEqual([{ type: "cancel", voucherId: "n", reason: "required" }]);
  });

  it("offers post plus required cancel on an unapproved row to the director only", () => {
    const unapproved = voucher({ id: "u", kind: "pay", state: "unapproved" });
    expect(
      ledgerActions(unapproved, "accountant", []).map((action) => action.type),
    ).toEqual([]);
    expect(
      ledgerActions(unapproved, "director", []).map((action) => action.type),
    ).toEqual(["post", "cancel"]);
    const blowingRow = blowing({
      id: "b",
      month: "2026-10",
      state: "unapproved",
    });
    expect(
      blowingActions(blowingRow, "accountant").map((action) => action.type),
    ).toEqual([]);
    expect(
      blowingActions(blowingRow, "director").map((action) => action.type),
    ).toEqual(["post", "cancel"]);
  });

  it("returns posted receipts that still have an unallocated amount", () => {
    const rows = [
      voucher({
        id: "ok",
        kind: "receive",
        state: "posted",
        partnerId: "p1",
        unallocatedAmount: 5,
      }),
      voucher({
        id: "gone",
        kind: "receive",
        state: "posted",
        partnerId: "p1",
        unallocatedAmount: 0,
      }),
      voucher({
        id: "other",
        kind: "receive",
        state: "posted",
        partnerId: "p2",
        unallocatedAmount: 5,
      }),
    ];
    expect(refundReceipts(rows, "p1").map((row) => row.id)).toEqual(["ok"]);
  });

  it("never offers allocation or refund for a posted supplier_refund even with matching partner and open orders", () => {
    const supplierRefund = voucher({
      id: "sr",
      kind: "receive",
      category: "supplier_refund",
      state: "posted",
      partnerId: "p1",
      unallocatedAmount: 100,
    });
    expect(ledgerActions(supplierRefund, "director", [openOrder])).toEqual([
      { type: "cancel", voucherId: "sr", reason: "required" },
    ]);
    expect(refundReceipts([supplierRefund], "p1")).toEqual([]);
  });
});

describe("time span", () => {
  const now = new Date("2026-11-11T03:00:00.000Z");

  it("keeps a 6 November order inside the month and the rolling week, and drops it from today", () => {
    const iso = "2026-11-06T04:00:00.000Z";
    expect(inSpan(iso, "all", now)).toBe(true);
    expect(inSpan(iso, "month", now)).toBe(true);
    expect(inSpan(iso, "week", now)).toBe(true);
    expect(inSpan(iso, "today", now)).toBe(false);
  });

  it("drops a partner whose orders all fall before the span and keeps the partner totals", () => {
    const early = order("o1", "DH-1");
    const kept = {
      ...order("o2", "DH-2"),
      createdAt: "2026-11-11T01:00:00.000Z",
    };
    const rows = narrowPartners(
      [partner("p1", "An", [early]), partner("p2", "Binh", [kept])],
      "today",
      now,
    );
    expect(rows.map((row) => row.partnerId)).toEqual(["p2"]);
    expect(rows[0]?.totalBilled).toBe(100);
    expect(rows[0]?.orders.map((item) => item.id)).toEqual(["o2"]);
  });

  it("sums only posted rows of the asked kind", () => {
    const rows = [
      voucher({ id: "in", kind: "receive", state: "posted", amount: 40 }),
      voucher({ id: "draft", kind: "receive", state: "draft", amount: 9 }),
      voucher({ id: "out", kind: "pay", state: "posted", amount: 15 }),
    ];
    expect(postedAmount(rows, "receive")).toBe(40);
    expect(postedAmount(rows, "pay")).toBe(15);
  });
});

function transfer(
  patch: Partial<TransferView> &
    Pick<TransferView, "id" | "fromAccount" | "toAccount">,
): TransferView {
  return {
    code: patch.id,
    unit: "van_phat",
    amount: 30,
    note: null,
    state: "posted",
    createdBy: "e1",
    createdAt: "2026-10-01T00:00:00.000Z",
    ...patch,
  };
}

describe("accountBoard", () => {
  it("sums posted receipts in and posted payments out per account, in the account order", () => {
    const board = accountBoard(
      [
        voucher({
          id: "r1",
          kind: "receive",
          state: "posted",
          account: "sacom",
          amount: 500,
        }),
        voucher({
          id: "p1",
          kind: "pay",
          state: "posted",
          account: "sacom",
          amount: 120,
        }),
        voucher({
          id: "r2",
          kind: "receive",
          state: "posted",
          account: "cash",
          amount: 80,
        }),
      ],
      [],
    );
    expect(board.items.map((item) => item.account)).toEqual([
      "sacom",
      "acb",
      "vietcom",
      "cash",
    ]);
    expect(board.items[0]).toEqual({
      account: "sacom",
      openingBalance: 0,
      inTotal: 500,
      outTotal: 120,
      balance: 380,
    });
    expect(board.items[3]).toEqual({
      account: "cash",
      openingBalance: 0,
      inTotal: 80,
      outTotal: 0,
      balance: 80,
    });
    expect(board.total).toBe(460);
  });

  it("ignores draft and cancelled vouchers and cancelled transfers", () => {
    const board = accountBoard(
      [
        voucher({
          id: "d",
          kind: "receive",
          state: "draft",
          account: "acb",
          amount: 900,
        }),
        voucher({
          id: "u",
          kind: "pay",
          state: "draft",
          account: "acb",
          amount: 700,
        }),
        voucher({
          id: "c",
          kind: "receive",
          state: "cancel",
          account: "acb",
          amount: 500,
        }),
      ],
      [
        transfer({
          id: "t",
          fromAccount: "acb",
          toAccount: "cash",
          state: "cancel",
          amount: 400,
        }),
      ],
    );
    expect(
      board.items.every((item) => item.inTotal === 0 && item.outTotal === 0),
    ).toBe(true);
    expect(board.total).toBe(0);
  });

  it("moves a posted transfer out of one account and into the other without changing the total", () => {
    const vouchers = [
      voucher({
        id: "r",
        kind: "receive",
        state: "posted",
        account: "vietcom",
        amount: 1000,
      }),
    ];
    const before = accountBoard(vouchers, []);
    const after = accountBoard(vouchers, [
      transfer({
        id: "t",
        fromAccount: "vietcom",
        toAccount: "cash",
        amount: 300,
      }),
    ]);
    const vietcom = after.items.find((item) => item.account === "vietcom");
    const cash = after.items.find((item) => item.account === "cash");
    expect(vietcom).toEqual({
      account: "vietcom",
      openingBalance: 0,
      inTotal: 1000,
      outTotal: 300,
      balance: 700,
    });
    expect(cash).toEqual({
      account: "cash",
      openingBalance: 0,
      inTotal: 300,
      outTotal: 0,
      balance: 300,
    });
    expect(after.total).toBe(before.total);
  });

  it("adds the opening balance to the recorded net without moving the card total", () => {
    const vouchers = [
      voucher({
        id: "r",
        kind: "receive",
        state: "posted",
        account: "vietcom",
        amount: 1000,
      }),
    ];
    const board = accountBoard(vouchers, [], { vietcom: 250000 });
    expect(board.items.find((item) => item.account === "vietcom")).toEqual({
      account: "vietcom",
      openingBalance: 250000,
      inTotal: 1000,
      outTotal: 0,
      balance: 251000,
    });
    expect(board.total).toBe(251000);
  });

  it("lets an account go below zero when v3 recorded more out than in", () => {
    const board = accountBoard(
      [
        voucher({
          id: "p",
          kind: "pay",
          state: "posted",
          account: "cash",
          amount: 50,
        }),
      ],
      [],
    );
    expect(board.items.find((item) => item.account === "cash")?.balance).toBe(
      -50,
    );
  });
});
