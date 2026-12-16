import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PurchaseOrderViewDrawer } from "./PurchaseOrderViewDrawer.tsx";
import type { PurchaseOrderView } from "./types.ts";

const CANCELLED_STOCK_ORDER: PurchaseOrderView = {
  id: "po-cancel-1",
  code: "PN-2612-009",
  origin: "stock",
  state: "cancel",
  salesOrderId: null,
  salesOrderCode: null,
  customer: null,
  supplier: { id: "sup-sungdo", code: "SUNGDO", name: "SUNGDO" },
  unit: "van_phat",
  invoiced: false,
  invoiceNumber: null,
  note: null,
  createdBy: "director",
  createdByName: "Giám đốc",
  orderType: null,
  route: null,
  designFileKey: null,
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
  subtotal: 50_000_000,
  vat: 4_000_000,
  amount: 54_000_000,
  paid: 0,
  payable: 0,
  lines: [
    {
      id: "line-1",
      kind: "accessory",
      materialId: "mat-keo",
      productId: null,
      salesOrderLineId: null,
      designFileKey: null,
      name: "Keo",
      fullName: "Keo",
      unit: "kg",
      quantity: 1000,
      received: 0,
      returned: 0,
      netReceived: 0,
      unitPrice: 50_000,
      lineAmount: 50_000_000,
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

function render(order: PurchaseOrderView): string {
  return renderToStaticMarkup(
    <PurchaseOrderViewDrawer
      isOpen
      order={order}
      onClose={() => {}}
      onReceive={async () => {}}
      onOpenReturn={() => {}}
      onCloseShort={async () => {}}
      onCancelOrder={async () => {}}
      onToggleInvoiced={async () => {}}
    />,
  );
}

describe("PurchaseOrderViewDrawer cancelled order", () => {
  it("shows the cancelled status and zero payable, matching the backend rule", () => {
    const html = render(CANCELLED_STOCK_ORDER);
    expect(html).toContain("Đã hủy");
    expect(html).toContain('data-testid="po-payable">0 đ<');
  });

  it("shows total minus paid for an open order", () => {
    const html = render({
      ...CANCELLED_STOCK_ORDER,
      state: "ordered",
      payable: 54_000_000,
    });
    expect(html).toContain("Đã đặt");
    expect(html).toContain('data-testid="po-payable">54.000.000 đ<');
  });
});
