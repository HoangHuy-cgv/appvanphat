import { describe, expect, it } from "vitest";

import type { MoneyBoard } from "../../cash/public.ts";
import type { MoneyDesk } from "./types.ts";
import {
  assemble,
  decodeLens,
  href,
  ictMonth,
  previousIctMonth,
  resolve,
  resolveBlowing,
  type MoneyRoute,
} from "./lens.ts";
import { LEDGER_FILTERS } from "./labels.ts";

const NOW = new Date("2026-10-15T06:00:00Z");

function roundTrip(route: MoneyRoute): string {
  const value = href(route);
  const query = value.includes("?") ? value.slice(value.indexOf("?") + 1) : "";
  return href(decodeLens(new URLSearchParams(query)));
}

const shared = {
  id: "same",
  code: "PT-1",
  kind: "receive" as const,
  category: "customer_receipt" as const,
  account: "cash" as const,
  amount: 20,
  note: "note",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

const board: MoneyBoard = {
  receivables: {
    total: 900,
    partners: [
      {
        partnerId: "p1",
        code: "DT-1",
        name: "An",
        role: "both",
        paymentMode: "postpaid",
        totalBilled: 900,
        totalPaid: 0,
        receivable: 900,
        orders: [],
      },
    ],
  },
  payables: { total: 0, partners: [] },
  blowingReceivables: { total: 0, partners: [] },
  blowingPayables: { total: 0, partners: [] },
  blowingInternalDebts: { total: 0, sellers: [] },
  accounts: {
    total: 20,
    items: [
      {
        account: "cash",
        openingBalance: 0,
        inTotal: 20,
        outTotal: 0,
        balance: 20,
      },
    ],
  },
  vouchers: [
    {
      ...shared,
      partnerId: "p1",
      partnerName: "An",
      employeeId: null,
      employeeName: null,
      unit: "van_phat",
      allocatedAmount: 0,
      unallocatedAmount: 20,
      state: "posted",
      createdBy: "e1",
    },
  ],
  blowing: {
    fund: 5,
    months: [{ month: "2026-10", revenue: 20, expense: 0, result: 20 }],
    rows: [
      {
        ...shared,
        unit: "blowing_machine",
        state: "posted",
        settlement: false,
        month: "2026-10",
      },
    ],
    sales: [],
  },
};

const desk: MoneyDesk = {
  screen: "open",
  role: "accountant",
  board,
  transfers: [],
  parties: [],
  people: [],
};

describe("decodeLens", () => {
  it("opens Sổ quỹ with an empty query and status=draft sets Nháp", () => {
    expect(decodeLens(new URLSearchParams())).toEqual({
      surface: "cashbook",
      kind: "all",
      state: "all",
      focus: { mode: "shut" },
    });
    expect(decodeLens(new URLSearchParams("status=draft"))).toEqual({
      surface: "cashbook",
      kind: "all",
      state: "draft",
      focus: { mode: "shut" },
    });
    expect(decodeLens(new URLSearchParams("status=nope"))).toEqual({
      surface: "cashbook",
      kind: "all",
      state: "all",
      focus: { mode: "shut" },
    });
    expect(
      decodeLens(new URLSearchParams("tab=cashbook&kind=pay&status=posted")),
    ).toEqual({
      surface: "cashbook",
      kind: "pay",
      state: "posted",
      focus: { mode: "shut" },
    });
    expect(decodeLens(new URLSearchParams("tab=payable"))).toEqual({
      surface: "payable",
      focus: { mode: "shut" },
    });
    expect(decodeLens(new URLSearchParams("tab=accounts&open=v1"))).toEqual({
      surface: "accounts",
      focus: { mode: "view", voucherId: "v1" },
    });
  });

  it("offers only the voucher states a document can hold", () => {
    expect(decodeLens(new URLSearchParams("status=unapproved"))).toEqual({
      surface: "cashbook",
      kind: "all",
      state: "unapproved",
      focus: { mode: "shut" },
    });
    expect(decodeLens(new URLSearchParams("status=nope"))).toEqual({
      surface: "cashbook",
      kind: "all",
      state: "all",
      focus: { mode: "shut" },
    });
    expect(LEDGER_FILTERS.map((filter) => filter.id)).toEqual([
      "all",
      "draft",
      "unapproved",
      "posted",
      "cancel",
    ]);
  });

  it("lets moved win over compose on cashbook", () => {
    expect(
      decodeLens(
        new URLSearchParams("tab=receive&moved=TR-1&compose=refund&open=x"),
      ),
    ).toEqual({
      surface: "cashbook",
      kind: "receive",
      state: "all",
      focus: { mode: "moved", code: "TR-1" },
    });
  });

  it("round-trips every route href itself writes", () => {
    const routes: MoneyRoute[] = [
      {
        surface: "cashbook",
        kind: "all",
        state: "all",
        focus: { mode: "shut" },
      },
      { surface: "receivable", focus: { mode: "shut" } },
      { surface: "payable", focus: { mode: "shut" } },
      { surface: "accounts", focus: { mode: "view", voucherId: "v-1" } },
      {
        surface: "cashbook",
        kind: "receive",
        state: "draft",
        focus: { mode: "compose", document: "receive" },
      },
      {
        surface: "cashbook",
        kind: "pay",
        state: "all",
        focus: { mode: "moved", code: "TR-2601-01" },
      },
    ];
    for (const route of routes) expect(roundTrip(route)).toBe(href(route));
  });
});

describe("resolve", () => {
  it("returns refused without reading the lens", () => {
    expect(
      resolve(
        { screen: "refused" },
        {
          surface: "receivable",
          query: "x",
          openPartnerId: "p",
          focus: { mode: "shut" },
        },
        NOW,
      ),
    ).toEqual({ surface: "refused" });
  });

  it("keeps the headline total when the query matches nobody", () => {
    const resolved = resolve(
      desk,
      assemble(
        { surface: "receivable" },
        { query: "missing", openPartnerId: null },
      ),
      NOW,
    );
    expect(resolved).toMatchObject({
      surface: "receivable",
      total: 900,
      lines: [],
    });
  });

  it("reads cashbook view from vouchers and blowing view via resolveBlowing", () => {
    const cashbook = resolve(
      desk,
      {
        surface: "cashbook",
        kind: "receive",
        query: "",
        state: "all",
        focus: { mode: "view", voucherId: "same" },
      },
      NOW,
    );
    const blowing = resolveBlowing(desk, "2026-10", NOW, {
      mode: "view",
      voucherId: "same",
    });
    expect(cashbook).toMatchObject({ surface: "cashbook" });
    expect(blowing).toMatchObject({ month: "2026-10" });
    if (cashbook.surface !== "cashbook" || cashbook.focus.mode !== "view")
      throw new Error("cashbook focus");
    if (blowing.focus.mode !== "view") throw new Error("blowing focus");
    expect(cashbook.focus.grid.map((field) => field.label)).toContain(
      "Chưa phân bổ",
    );
    expect(blowing.focus.grid.map((field) => field.label)).not.toContain(
      "Chưa phân bổ",
    );
    expect(blowing.focus.row.state).toBe("posted");
  });

  it("lists a blowing month once when output and cash documents share it", () => {
    const resolved = resolveBlowing(desk, "2026-10", NOW, { mode: "shut" }, [
      "2026-10",
      "2026-10",
    ]);
    expect(resolved.months).toEqual(["2026-10"]);
  });

  it("marks a missing id when voucher is not found", () => {
    const resolved = resolve(
      desk,
      {
        surface: "cashbook",
        kind: "receive",
        query: "",
        state: "all",
        focus: { mode: "view", voucherId: "nonexistent" },
      },
      NOW,
    );
    expect(resolved).toMatchObject({
      surface: "cashbook",
      focus: { mode: "missing" },
    });
  });

  it("hides cancelled vouchers by default, prioritizes pending ones, and finds cancelled via query", () => {
    const voucherBase = desk.board.vouchers[0]!;
    const mixedDesk: MoneyDesk = {
      ...desk,
      board: {
        ...desk.board,
        vouchers: [
          { ...voucherBase, id: "v-posted", state: "posted" },
          { ...voucherBase, id: "v-cancel", state: "cancel" },
          { ...voucherBase, id: "v-draft", state: "draft" },
          {
            ...voucherBase,
            id: "v-unapproved",
            kind: "pay",
            state: "unapproved",
          },
        ],
      },
    };
    const defaultCashbook = resolve(
      mixedDesk,
      {
        surface: "cashbook",
        kind: "all",
        query: "",
        state: "all",
        focus: { mode: "shut" },
      },
      NOW,
    );
    if (defaultCashbook.surface !== "cashbook")
      throw new Error("expected cashbook");
    expect(defaultCashbook.pendingCount).toBe(2);
    expect(defaultCashbook.rows.map((row) => row.id)).toEqual([
      "v-draft",
      "v-unapproved",
      "v-posted",
    ]);

    const cancelledSearch = resolve(
      mixedDesk,
      {
        surface: "cashbook",
        kind: "all",
        query: "hủy",
        state: "all",
        focus: { mode: "shut" },
      },
      NOW,
    );
    if (cancelledSearch.surface !== "cashbook")
      throw new Error("expected cashbook");
    expect(cancelledSearch.rows.map((row) => row.id)).toEqual(["v-cancel"]);
  });
});

describe("ictMonth & previousIctMonth", () => {
  it("resolves ICT month across UTC midnight boundary", () => {
    expect(ictMonth(new Date("2026-01-31T17:00:00Z"))).toBe("2026-02");
    expect(ictMonth(NOW)).toBe("2026-10");
  });

  it("computes previous month with Jan -> prev Dec rollover and fallback", () => {
    expect(previousIctMonth("2026-01")).toBe("2025-12");
    expect(previousIctMonth("2026-12")).toBe("2026-11");
    expect(previousIctMonth("2026-03")).toBe("2026-02");
    expect(previousIctMonth("invalid")).toBe("invalid");
  });
});
