import { describe, expect, it } from "vitest";

import { toCsv } from "../../platform/public.ts";
import {
  deliveryCandidatesCsvColumns,
  deliveryNotesCsvColumns,
} from "./DeliveryPanel.tsx";
import { stockBalanceCsvColumns } from "./InventoryPage.tsx";
import { scrapSaleCsvColumns } from "./ScrapSalePanel.tsx";
import type {
  DeliveryCandidate,
  DeliveryNoteView,
  ScrapSaleView,
  StockBalanceRow,
} from "./shapes.ts";

describe("inventory and delivery CSV exports use short names", () => {
  it("exports partner and product short names for delivery candidates and notes", () => {
    const candidate: DeliveryCandidate = {
      orderId: "o1",
      orderCode: "DH-1",
      customerName: "Khách Ngắn",
      customerFullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
      paymentMode: "prepaid",
      blocked: null,
      lines: [
        {
          lineId: "l1",
          productId: "p1",
          productName: "Minh Râu Tím 3.2kg",
          productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
          productCode: "SP-1",
          source: "production",
          unit: "piece",
          ordered: "100",
          produced: "100",
          delivered: "0",
          deliverable: "100",
        },
      ],
    };
    const candidateCsv = toCsv(deliveryCandidatesCsvColumns, [candidate]);
    expect(candidateCsv).toContain("Khách Ngắn");
    expect(candidateCsv).toContain("Minh Râu Tím 3.2kg");
    expect(candidateCsv).not.toContain("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
    expect(candidateCsv).not.toContain("Túi Nước Giặt Minh Râu Tím 3.2kg");

    const note: DeliveryNoteView = {
      id: "n1",
      code: "PX-1",
      salesOrderId: "o1",
      orderCode: "DH-1",
      customerName: "Khách Ngắn",
      customerFullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
      state: "delivery_done",
      photoKey: null,
      postedBy: null,
      postedAt: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      lines: [
        {
          productName: "Minh Râu Tím 3.2kg",
          productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
          unit: "piece",
          quantity: "100",
          unitPrice: 1_000,
        },
      ],
    };
    const noteCsv = toCsv(deliveryNotesCsvColumns, [note]);
    expect(noteCsv).toContain("Khách Ngắn");
    expect(noteCsv).toContain("Minh Râu Tím 3.2kg");
    expect(noteCsv).not.toContain("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
    expect(noteCsv).not.toContain("Túi Nước Giặt Minh Râu Tím 3.2kg");
  });

  it("exports material short names for scrap sales and stock", () => {
    const scrap: ScrapSaleView = {
      id: "s1",
      materialId: "m1",
      materialCode: "PL-1",
      materialName: "Phế liệu ngắn",
      materialFullName: "Phế liệu màng đầy đủ",
      warehouse: "van_phat",
      quantity: 10,
      amount: 100,
      note: null,
      state: "posted",
      stockCode: "KK-1",
      voucherCode: "PT-1",
      createdAt: "2026-12-01T00:00:00.000Z",
      cancelReason: null,
    };
    const scrapCsv = toCsv(scrapSaleCsvColumns, [scrap]);
    expect(scrapCsv).toContain("Phế liệu ngắn");
    expect(scrapCsv).not.toContain("Phế liệu màng đầy đủ");

    const stock: StockBalanceRow = {
      id: "m1|p1",
      warehouse: "van_phat",
      name: "Sản phẩm ngắn · Vật tư ngắn",
      fullName: "Sản phẩm đầy đủ · Vật tư đầy đủ",
      group: "printed_film",
      unit: "kg",
      openingQuantity: 0,
      inQuantity: 1,
      outQuantity: 0,
      closingQuantity: 1,
      incomingQuantity: 0,
      unitPrice: 100,
      closingValue: 100,
      status: "in_stock",
      minStock: null,
    };
    const stockCsv = toCsv(stockBalanceCsvColumns, [stock]);
    expect(stockCsv).toContain("Sản phẩm ngắn · Vật tư ngắn");
    expect(stockCsv).not.toContain("Sản phẩm đầy đủ · Vật tư đầy đủ");
  });
});
