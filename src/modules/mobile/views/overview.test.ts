import { describe, expect, it } from "vitest";

import type { LedgerRow, MoneyBoard } from "../../cash/public.ts";
import type { OrderView } from "../../sales/public.ts";
import type {
  BoardCard,
  ProductionBoardData,
} from "../../production/public.ts";
import {
  ATTENTION_LIMIT,
  attentionItems,
  overviewSources,
  summarizeMoney,
  summarizeOrders,
  summarizeProduction,
} from "./overview-model.ts";

function voucher(overrides: Partial<LedgerRow>): LedgerRow {
  return {
    id: "v1",
    code: "PC-2612-001",
    kind: "pay",
    category: "operations",
    partnerId: null,
    partnerName: null,
    employeeId: null,
    employeeName: null,
    account: "cash",
    unit: "van_phat",
    amount: 100000,
    allocatedAmount: 0,
    unallocatedAmount: 0,
    state: "unapproved",
    note: null,
    createdAt: "2026-12-15T01:00:00.000Z",
    createdBy: "nhan-vien-1",
    updatedAt: "2026-12-15T01:00:00.000Z",
    ...overrides,
  };
}

function board(vouchers: LedgerRow[]): MoneyBoard {
  return {
    receivables: { total: 500000, partners: [] },
    payables: { total: 300000, partners: [] },
    blowingReceivables: { total: 0, partners: [] },
    blowingPayables: { total: 0, partners: [] },
    blowingInternalDebts: { total: 0, sellers: [] },
    accounts: {
      total: 900000,
      items: [
        {
          account: "cash",
          openingBalance: 0,
          inTotal: 0,
          outTotal: 0,
          balance: 900000,
        },
      ],
    },
    vouchers,
    blowing: { fund: 0, months: [], rows: [], sales: [] },
  };
}

function order(overrides: Partial<OrderView>): OrderView {
  return {
    id: "order-1",
    code: "DH-2612-001",
    quotationId: null,
    quotationCode: null,
    customer: {
      id: "customer-1",
      code: "KH-001",
      name: "Khách A",
      fullName: null,
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
    },
    salesperson: null,
    brand: null,
    paymentMode: "credit",
    vatRate: 8,
    productGroup: "tui_ngcs",
    printType: "silk_screen",
    route: null,
    orderType: null,
    designFileKey: null,
    state: "sale",
    createdAt: "2026-12-15T01:00:00.000Z",
    updatedAt: "2026-12-15T01:00:00.000Z",
    hasLiveChildren: false,
    invoiced: false,
    invoiceNumber: null,
    note: null,
    hasPendingPlateFee: false,
    tool: { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 0 },
    lines: [],
    goods: 1000000,
    toolAmount: 0,
    toolCharges: [],
    toolChargeAmount: 0,
    orderTotal: 1080000,
    settlementTotal: 1080000,
    amountToCollect: 1080000,
    orderPaid: 0,
    orderReceivable: 1080000,
    refundDue: 0,
    requiredDeposit: null,
    missingPrice: false,
    singleRoute: true,
    needsBrand: false,
    printed: false,
    full: false,
    completed: false,
    ...overrides,
  };
}

function card(overrides: Partial<BoardCard>): BoardCard {
  return {
    id: "card-1",
    orderCode: "SX-2612-001",
    column: "cut",
    stage: "cut",
    productName: "Túi A",
    customerName: "Khách A",
    origin: "sales",
    quantity: 1000,
    unit: "piece",
    outputQuantity: 200,
    targetQuantity: 1000,
    laminateTargetSuggested: false,
    active: false,
    priority: false,
    paused: false,
    pauseReason: null,
    awaitingSettlement: false,
    createdAt: "2026-12-15T01:00:00.000Z",
    ...overrides,
  };
}

function productionBoard(cards: BoardCard[]): ProductionBoardData {
  return {
    columns: [
      { column: "draft", cards: [] },
      { column: "laminate", cards: [] },
      { column: "cut", cards },
      { column: "accessories", cards: [] },
    ],
  };
}

describe("mobile overview data", () => {
  it("counts only unapproved PC vouchers and totals their amounts", () => {
    const summary = summarizeMoney(
      board([
        voucher({
          id: "pt-unapproved",
          kind: "receive",
          state: "unapproved",
          amount: 50,
        }),
        voucher({ id: "pc-draft", kind: "pay", state: "draft", amount: 60 }),
        voucher({ id: "pc-unapproved-1", state: "unapproved", amount: 100 }),
        voucher({ id: "pc-unapproved-2", state: "unapproved", amount: 250 }),
        voucher({ id: "pc-posted", state: "posted", amount: 400 }),
        voucher({ id: "pc-cancel", state: "cancel", amount: 500 }),
        voucher({
          id: "pt-posted",
          kind: "receive",
          state: "posted",
          category: "customer_receipt",
          amount: 1000,
        }),
      ]),
    );
    expect(summary.pendingPcCount).toBe(2);
    expect(summary.pendingPcTotal).toBe(350);
    expect(summary.cashbookFlow).toBe(600);
    expect(summary.receivable).toBe(500000);
    expect(summary.payable).toBe(300000);
    expect(summary.accounts).toBe(900000);
  });

  it("summarizes orders by existing sales tab placement", () => {
    const summary = summarizeOrders([
      order({ id: "active", code: "DH-1", state: "sale", full: false }),
      order({
        id: "pending",
        code: "DH-2",
        state: "draft",
        paymentMode: "prepaid",
        requiredDeposit: 100,
        orderPaid: 0,
      }),
      order({
        id: "collect-1",
        code: "DH-3",
        state: "sale",
        full: true,
        completed: false,
        customer: {
          id: "c1",
          code: "KH-1",
          name: "Khách thu 1",
          fullName: null,
          taxCode: null,
          contactPhone: null,
          shippingAddress: null,
        },
        orderReceivable: 200000,
      }),
      order({
        id: "collect-2",
        code: "DH-4",
        state: "sale",
        full: true,
        completed: false,
        customer: {
          id: "c2",
          code: "KH-2",
          name: "Khách thu 2",
          fullName: null,
          taxCode: null,
          contactPhone: null,
          shippingAddress: null,
        },
        orderReceivable: 50000,
      }),
      order({
        id: "done",
        code: "DH-5",
        state: "sale",
        full: true,
        completed: true,
        orderReceivable: 0,
      }),
      order({ id: "cancel", code: "DH-6", state: "cancel" }),
    ]);
    expect(summary.active).toBe(1);
    expect(summary.pending).toBe(1);
    expect(summary.collect).toBe(2);
    expect(summary.collectOrders.map((entry) => entry.code)).toEqual([
      "DH-3",
      "DH-4",
    ]);
  });

  it("counts production cards and keeps paused reasons", () => {
    const summary = summarizeProduction(
      productionBoard([
        card({ id: "run", active: true, priority: true }),
        card({
          id: "run-2",
          active: true,
          priority: false,
        }),
        card({
          id: "paused",
          paused: true,
          pauseReason: "Hết màng",
        }),
      ]),
    );
    expect(summary.running).toBe(2);
    expect(summary.priority).toBe(1);
    expect(summary.paused).toBe(1);
    expect(summary.pausedCards).toEqual([
      {
        id: "paused",
        orderCode: "SX-2612-001",
        productName: "Túi A",
        pauseReason: "Hết màng",
      },
    ]);
  });

  it("excludes draft priority cards from production priority count", () => {
    const summary = summarizeProduction({
      columns: [
        {
          column: "draft",
          cards: [
            card({
              id: "draft-priority",
              column: "draft",
              stage: null,
              priority: true,
            }),
          ],
        },
        { column: "laminate", cards: [] },
        { column: "cut", cards: [] },
        { column: "accessories", cards: [] },
      ],
    });
    expect(summary.priority).toBe(0);
    expect(summary.running).toBe(0);
    expect(summary.paused).toBe(0);
  });

  it("caps attention items at five, paused cards before collect orders", () => {
    const paused = productionBoard(
      Array.from({ length: 4 }, (_, index) =>
        card({
          id: `p-${String(index)}`,
          orderCode: `SX-${String(index)}`,
          paused: true,
          pauseReason: "Lý do",
        }),
      ),
    );
    const production = summarizeProduction(paused);
    const orders = summarizeOrders(
      Array.from({ length: 4 }, (_, index) =>
        order({
          id: `c-${String(index)}`,
          code: `DH-${String(index)}`,
          state: "sale",
          full: true,
          completed: false,
          orderReceivable: 1000 + index,
        }),
      ),
    );
    const items = attentionItems({ production, orders });
    expect(items).toHaveLength(ATTENTION_LIMIT);
    expect(items.slice(0, 4).every((item) => item.kind === "paused")).toBe(
      true,
    );
    expect(items[4]).toMatchObject({
      kind: "collect",
      id: "c-0",
      href: "/sales?open=c-0",
    });
    expect(items[0]).toMatchObject({
      kind: "paused",
      href: "/production?filter=paused",
    });
  });

  it("returns no attention items when neither feed is available", () => {
    expect(attentionItems({ production: null, orders: null })).toEqual([]);
  });

  it("loads only sources permitted by the employee's screens", () => {
    expect(overviewSources(["sales"])).toEqual({
      money: false,
      sales: true,
      production: false,
    });
    expect(overviewSources(["money", "production"])).toEqual({
      money: true,
      sales: false,
      production: true,
    });
    expect(overviewSources([])).toEqual({
      money: false,
      sales: false,
      production: false,
    });
  });
});
