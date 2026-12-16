import { describe, expect, it } from "vitest";

import type { CatalogPartner } from "../../catalog/public.ts";
import type { OrderView } from "../../sales/public.ts";
import { groupReceivables } from "./receivables.ts";

type Line = OrderView["lines"][number];

function line(id: string, productName: string): Line {
  return {
    id,
    productId: `product-${id}`,
    productCode: `SP-${id}`,
    productName,
    productFullName: null,
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    route: null,
    quantity: 1000,
    quantityMicros: 1_000_000_000,
    unitPrice: 1000,
    lineAmount: 1_000_000,
    deliveryDate: null,
    designFileKey: null,
    bomVersion: null,
    ledger: {
      ordered: 1000,
      received: 0,
      produced: 0,
      delivered: 0,
      settled: 1000,
      remaining: 1000,
      openWorkOrders: 0,
    },
    lineFull: false,
  };
}

function order(patch: Partial<OrderView> & Pick<OrderView, "id">): OrderView {
  return {
    code: `DH-${patch.id}`,
    quotationId: null,
    quotationCode: null,
    customer: {
      id: "c1",
      code: "DT-1",
      name: "An",
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
    },
    salesperson: null,
    brand: null,
    paymentMode: "prepaid",
    vatRate: 8,
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    route: null,
    orderType: null,
    designFileKey: null,
    state: "sale",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    hasLiveChildren: false,
    invoiced: false,
    invoiceNumber: null,
    note: null,
    hasPendingPlateFee: false,
    tool: { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 0 },
    lines: [line(`${patch.id}-1`, "Tui ghep An Nhien")],
    goods: 1000,
    toolAmount: 0,
    toolCharges: [],
    toolChargeAmount: 0,
    orderTotal: 1000,
    settlementTotal: 1000,
    amountToCollect: 1000,
    orderPaid: 0,
    orderReceivable: 1000,
    refundDue: 0,
    requiredDeposit: null,
    missingPrice: false,
    singleRoute: true,
    needsBrand: false,
    printed: false,
    full: false,
    completed: false,
    ...patch,
  };
}

function partner(
  patch: Partial<CatalogPartner> & Pick<CatalogPartner, "id">,
): CatalogPartner {
  return {
    code: `DT-${patch.id}`,
    name: patch.id,
    fullName: null,
    taxCode: null,
    contactPhone: null,
    shippingAddress: null,
    paymentMode: "prepaid",
    salespersonId: null,
    brands: [],
    isCustomer: true,
    supplierKind: null,
    isSupplier: false,
    active: true,
    ...patch,
  };
}

describe("groupReceivables", () => {
  const TODAY = new Date("2026-11-25T00:00:00.000Z");

  it("shows the partner's current payment mode on its row", () => {
    const board = groupReceivables(
      [order({ id: "o1", paymentMode: "prepaid" })],
      [partner({ id: "c1", paymentMode: "credit" })],
      TODAY,
    );
    expect(board.partners[0]?.paymentMode).toBe("credit");
  });

  it("falls back to the order's payment mode when the partner is no longer listed", () => {
    const board = groupReceivables(
      [order({ id: "o1", paymentMode: "postpaid" })],
      [],
      TODAY,
    );
    expect(board.partners[0]?.paymentMode).toBe("postpaid");
  });

  it("carries the invoice flag and full delivery of each open order, oldest first", () => {
    const board = groupReceivables(
      [
        order({
          id: "o1",
          invoiced: true,
          full: true,
          createdAt: "2026-11-02T00:00:00.000Z",
        }),
        order({ id: "o2", invoiced: false, full: false }),
      ],
      [partner({ id: "c1" })],
      TODAY,
    );
    expect(
      board.partners[0]?.orders.map(({ id, invoiced, delivered }) => ({
        id,
        invoiced,
        delivered,
      })),
    ).toEqual([
      { id: "o2", invoiced: false, delivered: false },
      { id: "o1", invoiced: true, delivered: true },
    ]);
  });

  it("summarises an order the way the order list does: brand first, else the first product and a count", () => {
    const board = groupReceivables(
      [
        order({
          id: "o1",
          brand: "Ca phe Moc",
          createdAt: "2026-11-03T00:00:00.000Z",
        }),
        order({
          id: "o2",
          createdAt: "2026-11-02T00:00:00.000Z",
          lines: [
            line("a", "Tui ghep An Nhien"),
            line("b", "Tui zipper"),
            line("c", "Mang PE"),
          ],
        }),
        order({ id: "o3" }),
      ],
      [partner({ id: "c1" })],
      TODAY,
    );
    expect(board.partners[0]?.orders.map((entry) => entry.summary)).toEqual([
      "Tui ghep An Nhien",
      "Tui ghep An Nhien (+2)",
      "Ca phe Moc",
    ]);
  });

  it("leaves out orders that are not confirmed or owe nothing", () => {
    const board = groupReceivables(
      [
        order({ id: "draft", state: "draft" }),
        order({ id: "paid", orderReceivable: 0, orderPaid: 1000 }),
        order({ id: "open" }),
      ],
      [partner({ id: "c1" })],
      TODAY,
    );
    expect(board.partners[0]?.orders.map((entry) => entry.id)).toEqual([
      "open",
    ]);
    expect(board.total).toBe(1000);
  });

  it("counts the days each open debt has been owed and lists the oldest debt first", () => {
    const board = groupReceivables(
      [
        order({ id: "recent", createdAt: "2026-11-25T00:00:00.000Z" }),
        order({ id: "oldest", createdAt: "2026-11-01T00:00:00.000Z" }),
        order({ id: "middle", createdAt: "2026-11-20T00:00:00.000Z" }),
      ],
      [partner({ id: "c1" })],
      TODAY,
    );
    expect(
      board.partners[0]?.orders.map(({ id, daysOwed }) => ({ id, daysOwed })),
    ).toEqual([
      { id: "oldest", daysOwed: 24 },
      { id: "middle", daysOwed: 5 },
      { id: "recent", daysOwed: 0 },
    ]);
  });

  it("clamps a future-dated order to zero days owed", () => {
    const board = groupReceivables(
      [order({ id: "o1", createdAt: "2026-12-01T00:00:00.000Z" })],
      [partner({ id: "c1" })],
      TODAY,
    );
    expect(board.partners[0]?.orders[0]?.daysOwed).toBe(0);
  });

  it("counts whole ICT calendar days, so last night in UTC is zero days old this morning", () => {
    const board = groupReceivables(
      [order({ id: "o1", createdAt: "2026-11-24T17:30:00.000Z" })],
      [partner({ id: "c1" })],
      new Date("2026-11-25T00:00:00.000Z"),
    );
    expect(board.partners[0]?.orders[0]?.daysOwed).toBe(0);
  });
});
