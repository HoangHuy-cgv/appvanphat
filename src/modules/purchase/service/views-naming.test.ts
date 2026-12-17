import { describe, expect, it } from "vitest";

import type { CatalogMaterial } from "../../catalog/public.ts";
import type { PrintJobRecord } from "../../supply/public.ts";
import type { PurchaseOrderRecord } from "../../supply/public.ts";
import { buildViewContext, printJobView, purchaseOrderView } from "./views.ts";

const MATERIAL: CatalogMaterial = {
  id: "mat-pet",
  code: "NVL-00001",
  name: "Màng PET 12",
  fullName: "Màng PET in đầy đủ 12mic",
  group: "film",
  unit: "kg",
  widthMm: null,
  thicknessMic: null,
  isOffcut: false,
  kind: null,
  active: true,
};

const context = buildViewContext({
  partners: [
    {
      id: "sup-1",
      code: "NCC-1",
      name: "Nhà Cung Cấp Ngắn",
      fullName: "CÔNG TY TNHH NHÀ CUNG CẤP ĐẦY ĐỦ",
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
      paymentMode: "credit",
      salespersonId: null,
      brands: [],
      isCustomer: false,
      isSupplier: true,
      supplierKind: "material",
      active: true,
    },
    {
      id: "cust-1",
      code: "DT-1",
      name: "Khách Ngắn",
      fullName: "CÔNG TY TNHH KHÁCH ĐẦY ĐỦ",
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
      paymentMode: "prepaid",
      salespersonId: null,
      brands: [],
      isCustomer: true,
      isSupplier: false,
      supplierKind: null,
      active: true,
    },
  ],
  allocations: [],
  orderCodes: new Map([["so-1", "DH-2612-001"]]),
  orderCustomerIds: new Map([["so-1", "cust-1"]]),
  products: new Map([
    [
      "prod-1",
      {
        name: "Minh Râu Tím 3.2kg",
        fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
        spec: { materialSpec: null },
      },
    ],
  ]),
  materials: [MATERIAL],
  orderHeaders: new Map(),
  employeeNames: [],
  lineDesignKeys: new Map(),
});

const PO: PurchaseOrderRecord = {
  id: "po-1",
  code: "PO-2612-001",
  origin: "order",
  salesOrderId: "so-1",
  supplierId: "sup-1",
  unit: "van_phat",
  vatRate: 8,
  invoiced: false,
  invoiceNumber: null,
  note: null,
  closedAt: null,
  cancelledAt: null,
  createdBy: "employee-director",
  createdAt: new Date("2026-12-01T00:00:00Z"),
  updatedAt: new Date("2026-12-01T00:00:00Z"),
  state: "ordered",
  amount: 1_080_000,
  hasPostedReceipts: false,
  lines: [
    {
      id: "pol-1",
      position: 0,
      kind: "printed_film",
      materialId: "mat-pet",
      productId: "prod-1",
      salesOrderLineId: "sol-1",
      name: "PET Túi cũ snapshot",
      fullName: "Màng cũ · Túi cũ snapshot",
      unit: "kg",
      unitPrice: 100_000,
      orderedMicros: 10_000_000,
      receivedMicros: 0,
      returnedMicros: 0,
      netReceivedMicros: 0,
    },
    {
      id: "pol-2",
      position: 1,
      kind: "pouch",
      materialId: null,
      productId: "prod-1",
      salesOrderLineId: "sol-2",
      name: "Túi cũ snapshot",
      fullName: null,
      unit: "piece",
      unitPrice: 1_000,
      orderedMicros: 1_000_000,
      receivedMicros: 0,
      returnedMicros: 0,
      netReceivedMicros: 0,
    },
  ],
  receipts: [],
};

const JOB: PrintJobRecord = {
  id: "pj-1",
  code: "IN-2612-001",
  supplierId: "sup-1",
  state: "sent",
  invoiced: false,
  invoiceNumber: null,
  note: null,
  sentAt: new Date("2026-12-02T00:00:00Z"),
  createdBy: "employee-director",
  createdAt: new Date("2026-12-01T00:00:00Z"),
  amount: 500_000,
  lines: [
    {
      id: "pjl-1",
      position: 0,
      salesOrderId: "so-1",
      salesOrderLineId: "sol-1",
      productId: "prod-1",
      name: "Túi cũ snapshot",
      unit: "piece",
      sentMicros: 500_000_000,
      returnedMicros: 0,
      damagedMicros: 0,
      unitPrice: 1_000,
    },
  ],
};

describe("purchase views resolve live short names and carry full names for exports", () => {
  it("shows live catalog short names on PO/print-job views while keeping full export names", () => {
    const po = purchaseOrderView(PO, context);
    expect(po.supplier.name).toBe("Nhà Cung Cấp Ngắn");
    expect(po.supplier.fullName).toBe("CÔNG TY TNHH NHÀ CUNG CẤP ĐẦY ĐỦ");
    expect(po.customer?.name).toBe("Khách Ngắn");
    expect(po.customer?.fullName).toBe("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
    expect(po.lines[0]?.name).toBe("Màng Minh Râu Tím 3.2kg");
    expect(po.lines[0]?.fullName).toBe(
      "Màng PET in đầy đủ 12mic · Túi Nước Giặt Minh Râu Tím 3.2kg",
    );
    expect(po.lines[1]?.name).toBe("Minh Râu Tím 3.2kg");
    expect(po.lines[1]?.fullName).toBe("Túi Nước Giặt Minh Râu Tím 3.2kg");

    const job = printJobView(JOB, context);
    expect(job.supplier.name).toBe("Nhà Cung Cấp Ngắn");
    expect(job.supplier.fullName).toBe("CÔNG TY TNHH NHÀ CUNG CẤP ĐẦY ĐỦ");
    expect(job.lines[0]?.name).toBe("Minh Râu Tím 3.2kg");
    expect(job.lines[0]?.fullName).toBe("Túi Nước Giặt Minh Râu Tím 3.2kg");
    expect(job.lines[0]?.customer?.name).toBe("Khách Ngắn");
    expect(job.lines[0]?.customer?.fullName).toBe("CÔNG TY TNHH KHÁCH ĐẦY ĐỦ");
  });
});
