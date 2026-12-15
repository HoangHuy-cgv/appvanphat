import { describe, expect, it } from "vitest";

import type { LineProduction, OrderView } from "../model/order.ts";
import type { ToolChargeView } from "../model/tool-charge.ts";
import {
  buildOrderView,
  type StoredLine,
  type StoredOrder,
} from "./order-view.ts";

const ORDER: StoredOrder = {
  id: "order-1",
  code: "DH-2611-001",
  quotationId: null,
  customerId: "customer-1",
  brand: null,
  paymentMode: "postpaid",
  vatRate: 8,
  orderType: null,
  designFileKey: null,
  state: "sale",
  createdAt: new Date("2026-11-01T00:00:00Z"),
  liveChildren: [],
  invoiced: false,
  invoiceNumber: null,
  note: null,
  cylinderQuantity: 0,
  cylinderUnitPrice: 0,
  plateFee: 0,
  updatedAt: new Date("2026-11-01T00:00:00Z"),
};

function line(overrides: Partial<StoredLine> = {}): StoredLine {
  return {
    id: "line-1",
    orderId: "order-1",
    productId: "product-1",
    productName: "Túi ghép",
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    route: "in_house",
    quantity: 1000,
    quantityMicros: 1_000_000_000,
    unitPrice: 5000,
    deliveryDate: null,
    designFileKey: null,
    specJson: "{}",
    bomVersion: null,
    ...overrides,
  };
}

function view(
  production: Map<string, LineProduction>,
  paid = 0,
  lines: StoredLine[] = [line()],
  delivered?: Map<string, number>,
): OrderView {
  return buildOrderView(
    ORDER,
    {
      id: "customer-1",
      code: "KH-1",
      name: "Khách",
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
    },
    null,
    lines,
    new Map([["product-1", "SP-1"]]),
    {
      orderPaid: paid,
      production,
      ...(delivered === undefined ? {} : { delivered }),
    },
  );
}

function charge(overrides: Partial<ToolChargeView> = {}): ToolChargeView {
  return {
    id: "charge-1",
    code: "TC-2611-001",
    orderId: "order-1",
    printToolId: "tool-1",
    printToolCode: "TR-1",
    printToolProduct: "Trục A",
    amount: 1_000_000,
    vatRate: 8,
    vatAmount: 80_000,
    total: 1_080_000,
    state: "approved",
    chargeMonth: "2026-11",
    note: null,
    createdBy: "accountant",
    approvedBy: "director",
    approvedAt: "2026-11-15T00:00:00.000Z",
    createdAt: "2026-11-15T00:00:00.000Z",
    updatedAt: "2026-11-15T00:00:00.000Z",
    ...overrides,
  };
}

describe("live catalog short names on the order view", () => {
  it("renders the live catalog short name after a rename while keeping the full name for exports", () => {
    const built = buildOrderView(
      ORDER,
      {
        id: "customer-1",
        code: "KH-1",
        name: "Khách Ngắn",
        fullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      null,
      [line({ productName: "Túi Nước Giặt Minh Râu Tím 3.2kg" })],
      new Map([["product-1", "SP-1"]]),
      {
        productNames: new Map([["product-1", "Minh Râu Tím 3.2kg"]]),
        productFullNames: new Map([
          ["product-1", "Túi Nước Giặt Minh Râu Tím 3.2kg"],
        ]),
      },
    );
    expect(built.lines[0]?.productName).toBe("Minh Râu Tím 3.2kg");
    expect(built.lines[0]?.productFullName).toBe(
      "Túi Nước Giặt Minh Râu Tím 3.2kg",
    );
    expect(built.customer.name).toBe("Khách Ngắn");
    expect(built.customer.fullName).toBe("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
  });
});

describe("production settlement on the order view", () => {
  it("bills the ordered quantity while any work order stays open, and the produced quantity once production closes", () => {
    const before = view(
      new Map([["line-1", { producedMicros: 0, openWorkOrders: 1 }]]),
    );
    expect(before.amountToCollect).toBe(5_400_000);
    expect(before.orderReceivable).toBe(5_400_000);

    const reported = view(
      new Map([["line-1", { producedMicros: 900_000_000, openWorkOrders: 1 }]]),
    );
    expect(reported.amountToCollect).toBe(5_400_000);
    expect(reported.orderReceivable).toBe(5_400_000);
    expect(reported.lines[0]?.ledger.settled).toBe(1000);
    expect(reported.lines[0]?.lineAmount).toBe(5_000_000);
    expect(reported.goods).toBe(5_000_000);
    expect(reported.full).toBe(false);

    const closed = view(
      new Map([["line-1", { producedMicros: 900_000_000, openWorkOrders: 0 }]]),
    );
    expect(closed.amountToCollect).toBe(4_860_000);
    expect(closed.lines[0]?.ledger.settled).toBe(900);
  });

  it("settles a short run at the produced quantity and an overrun above the ordered quantity", () => {
    const short = view(
      new Map([["line-1", { producedMicros: 900_000_000, openWorkOrders: 0 }]]),
    );
    expect(short.amountToCollect).toBe(4_860_000);

    const over = view(
      new Map([
        ["line-1", { producedMicros: 1_050_000_000, openWorkOrders: 0 }],
      ]),
    );
    expect(over.amountToCollect).toBe(5_670_000);
    expect(over.lines[0]?.ledger.settled).toBe(1050);
  });

  it("leaves no receivable once the amount for the produced quantity is collected", () => {
    const settled = view(
      new Map([["line-1", { producedMicros: 900_000_000, openWorkOrders: 0 }]]),
      4_860_000,
    );
    expect(settled.amountToCollect).toBe(4_860_000);
    expect(settled.orderReceivable).toBe(0);
    expect(settled.refundDue).toBe(0);
  });

  it("rounds each line before VAT, never the summed total", () => {
    const thin = view(new Map(), 0, [
      line({
        id: "line-1",
        productGroup: "single_film_pouch",
        quantity: 0.5,
        quantityMicros: 500_000,
        unitPrice: 3,
      }),
      line({
        id: "line-2",
        productGroup: "single_film_pouch",
        quantity: 0.5,
        quantityMicros: 500_000,
        unitPrice: 3,
      }),
    ]);
    expect(thin.goods).toBe(4);
    expect(thin.amountToCollect).toBe(4);
  });

  it("keeps the booked total on ordered quantities while settlement follows produced output", () => {
    const lines = [
      line({
        id: "line-1",
        quantity: 1000,
        quantityMicros: 1_000_000_000,
        unitPrice: 5000,
      }),
      line({
        id: "line-2",
        quantity: 500,
        quantityMicros: 500_000_000,
        unitPrice: 2000,
      }),
    ];

    const unproduced = view(new Map(), 0, lines);
    expect(unproduced.orderTotal).toBe(6_480_000);
    expect(unproduced.settlementTotal).toBe(6_480_000);

    const partial = view(
      new Map([["line-1", { producedMicros: 900_000_000, openWorkOrders: 1 }]]),
      0,
      lines,
    );
    expect(partial.orderTotal).toBe(6_480_000);
    expect(partial.settlementTotal).toBe(6_480_000);
    expect(partial.amountToCollect).toBe(6_480_000);
    expect(partial.goods).toBe(6_000_000);

    const full = view(
      new Map([
        ["line-1", { producedMicros: 1_000_000_000, openWorkOrders: 0 }],
        ["line-2", { producedMicros: 500_000_000, openWorkOrders: 0 }],
      ]),
      0,
      lines,
    );
    expect(full.orderTotal).toBe(6_480_000);
    expect(full.settlementTotal).toBe(6_480_000);
  });

  it("leaves a credit order collectible with no tool charge and no refund", () => {
    const credit: StoredOrder = { ...ORDER, paymentMode: "credit" };
    const built = buildOrderView(
      credit,
      {
        id: "customer-1",
        code: "KH-1",
        name: "Khách",
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      null,
      [line()],
      new Map(),
      {
        orderPaid: 0,
        production: new Map([
          ["line-1", { producedMicros: 900_000_000, openWorkOrders: 0 }],
        ]),
      },
    );
    expect(built.amountToCollect).toBe(4_860_000);
    expect(built.refundDue).toBe(0);
  });

  it("reflects delivered micros in the line ledger and completes the order", () => {
    const production = new Map([
      ["line-1", { producedMicros: 1_100_000_000, openWorkOrders: 0 }],
    ]);
    const partial = view(
      production,
      0,
      [line()],
      new Map([["line-1", 600_000_000]]),
    );
    expect(partial.lines[0]?.ledger.ordered).toBe(1000);
    expect(partial.lines[0]?.ledger.produced).toBe(1100);
    expect(partial.lines[0]?.ledger.delivered).toBe(600);
    expect(partial.full).toBe(false);

    const delivered = view(
      production,
      0,
      [line()],
      new Map([["line-1", 1_100_000_000]]),
    );
    expect(delivered.lines[0]?.ledger.delivered).toBe(1100);
    expect(delivered.lines[0]?.ledger.remaining).toBe(0);
    expect(delivered.full).toBe(true);
  });

  it("adds only approved post-sale charges to the order base, VAT once, and Gate 2", () => {
    const built = buildOrderView(
      ORDER,
      {
        id: "customer-1",
        code: "KH-1",
        name: "Khách",
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      null,
      [line()],
      new Map([["product-1", "SP-1"]]),
      {
        orderPaid: 0,
        production: new Map(),
        toolCharges: [
          charge({ id: "approved", state: "approved", amount: 1_000_000 }),
          charge({ id: "draft", state: "draft", amount: 500_000 }),
          charge({ id: "cancel", state: "cancel", amount: 700_000 }),
        ],
      },
    );
    expect(built.toolChargeAmount).toBe(1_000_000);
    expect(built.goods).toBe(5_000_000);
    expect(built.amountToCollect).toBe(6_480_000);
    expect(built.settlementTotal).toBe(6_480_000);
    expect(built.orderTotal).toBe(6_480_000);
    expect(built.orderReceivable).toBe(6_480_000);
    expect(built.completed).toBe(false);
  });

  it("keeps the drafted charge out of the order total and receivable", () => {
    const built = buildOrderView(
      ORDER,
      {
        id: "customer-1",
        code: "KH-1",
        name: "Khách",
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      null,
      [line()],
      new Map([["product-1", "SP-1"]]),
      {
        orderPaid: 5_400_000,
        production: new Map(),
        toolCharges: [charge({ state: "draft" })],
      },
    );
    expect(built.toolChargeAmount).toBe(0);
    expect(built.amountToCollect).toBe(5_400_000);
    expect(built.orderReceivable).toBe(0);
  });
});
