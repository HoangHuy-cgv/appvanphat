import { describe, expect, it } from "vitest";

import { toCsv } from "../../platform/public.ts";
import { orderPurchaseCsvColumns } from "./OrderPurchaseTab.tsx";
import { silkPurchaseCsvColumns } from "./SilkPurchaseTab.tsx";
import { stockPurchaseCsvColumns } from "./StockPurchaseTab.tsx";
import type {
  OrderQueueItem,
  PurchaseOrderView,
  SilkQueueItem,
} from "./types.ts";

const ORDER_HEAD = {
  id: "so-1",
  code: "DH-1",
  createdAt: "2026-12-01T00:00:00.000Z",
  customer: {
    id: "c1",
    code: "DT-1",
    name: "Khách Ngắn",
    fullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
  },
  brand: null,
  orderType: "new_print" as const,
  route: "in_house" as const,
  designFileKey: null,
  summary: "Minh Râu Tím 3.2kg",
};

const PO: PurchaseOrderView = {
  id: "po-1",
  code: "PO-1",
  origin: "order",
  state: "ordered",
  salesOrderId: "so-1",
  salesOrderCode: "DH-1",
  customer: {
    id: "c1",
    name: "Khách Ngắn",
    fullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
  },
  supplier: {
    id: "sup-1",
    code: "NCC-1",
    name: "NCC Ngắn",
    fullName: "CÔNG TY TNHH NCC ĐẦY ĐỦ",
  },
  unit: "van_phat",
  invoiced: false,
  invoiceNumber: null,
  note: null,
  createdBy: "e1",
  createdByName: null,
  orderType: "new_print",
  route: "in_house",
  designFileKey: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  subtotal: 100,
  vat: 8,
  amount: 108,
  paid: 0,
  payable: 108,
  lines: [
    {
      id: "pol-1",
      kind: "pouch",
      materialId: null,
      productId: "p1",
      salesOrderLineId: "sol-1",
      designFileKey: null,
      name: "Minh Râu Tím 3.2kg",
      fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
      unit: "piece",
      quantity: 10,
      received: 0,
      returned: 0,
      netReceived: 0,
      unitPrice: 10,
      lineAmount: 100,
    },
  ],
  receipts: [],
  actions: {
    edit: false,
    receive: false,
    close: false,
    cancel: false,
    return: false,
  },
};

describe("purchase CSV exports use short names", () => {
  it("prints customer, product, and supplier short names on mua-theo-don.csv", () => {
    const need: OrderQueueItem = {
      kind: "need",
      createdAt: "2026-12-01T00:00:00.000Z",
      salesOrder: ORDER_HEAD,
      blockedBy: null,
      lines: [
        {
          kind: "pouch",
          salesOrderLineId: "sol-1",
          productId: "p1",
          materialId: null,
          name: "Minh Râu Tím 3.2kg",
          fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
          unit: "piece",
          quantity: 10,
        },
      ],
    };
    const needCsv = toCsv(orderPurchaseCsvColumns, [need]);
    expect(needCsv).toContain("Khách Ngắn");
    expect(needCsv).toContain("Minh Râu Tím 3.2kg");
    expect(needCsv).not.toContain("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
    expect(needCsv).not.toContain("Túi Nước Giặt Minh Râu Tím 3.2kg");

    const poCsv = toCsv(orderPurchaseCsvColumns, [
      {
        kind: "purchase_order",
        createdAt: "2026-12-01T00:00:00.000Z",
        order: PO,
      },
    ]);
    expect(poCsv).toContain("NCC Ngắn");
    expect(poCsv).not.toContain("CÔNG TY TNHH NCC ĐẦY ĐỦ");
  });

  it("prints supplier and material short names on mua-vat-tu-kho.csv", () => {
    const csv = toCsv(stockPurchaseCsvColumns, [
      {
        ...PO,
        origin: "stock",
        salesOrderId: null,
        salesOrderCode: null,
        customer: null,
        lines: [
          {
            ...PO.lines[0]!,
            kind: "accessory",
            name: "Keo Ngắn",
            fullName: "Keo Đầy Đủ",
            materialId: "m1",
            productId: null,
            salesOrderLineId: null,
          },
        ],
      },
    ]);
    expect(csv).toContain("Keo Ngắn");
    expect(csv).not.toContain("CÔNG TY TNHH NCC ĐẦY ĐỦ");
    expect(csv).not.toContain("Keo Đầy Đủ");
  });

  it("prints customer and product short names on gia-cong-in-lua.csv", () => {
    const item: SilkQueueItem = {
      kind: "order_line",
      createdAt: "2026-12-01T00:00:00.000Z",
      salesOrder: ORDER_HEAD,
      salesOrderLineId: "sol-1",
      productId: "p1",
      productName: "Minh Râu Tím 3.2kg",
      productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
      productGroup: "tui_ngcs",
      unit: "piece",
      quantity: 10,
      unitPrice: 10,
      lineAmount: 100,
    };
    const csv = toCsv(silkPurchaseCsvColumns, [item]);
    expect(csv).toContain("Khách Ngắn");
    expect(csv).toContain("Minh Râu Tím 3.2kg");
    expect(csv).not.toContain("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
    expect(csv).not.toContain("Túi Nước Giặt Minh Râu Tím 3.2kg");
  });
});
