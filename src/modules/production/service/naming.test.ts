import { describe, expect, it } from "vitest";

import type { CatalogProduct } from "../../catalog/public.ts";
import type { ProductionContext } from "./context.ts";
import { workOrderView } from "./views.ts";

const PRODUCT: CatalogProduct = {
  id: "p1",
  code: "SP-1",
  name: "Minh Râu Tím 3.2kg",
  fullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
  productGroup: "laminated_pouch",
  printType: "rotogravure",
  sellingPrice: null,
  silkPrintPrice: null,
  customerId: null,
  pendingPlateFee: 0,
  hasBom: false,
  hasTag: false,
  spec: {
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    pouchStyle: "stand_up_pouch",
    sealType: "back_center",
    closure: "zipper",
    spoutMm: null,
    features: [],
    handleType: "none",
    cutPitchMm: null,
    webWidthMm: null,
    finishedWidthMm: null,
    lengthMm: null,
    widthMm: null,
    thicknessMic: null,
    bottomGussetMm: null,
    sideGussetMm: null,
    sizeClass: null,
    colour: null,
    materialSpec: null,
  },
  active: true,
};

const CONTEXT: ProductionContext = {
  order: {
    id: "wo-1",
    code: "SX-1",
    origin: "sales",
    salesOrderId: "so-1",
    salesOrderLineId: "sol-1",
    productId: "p1",
    productName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    route: "in_house",
    quantityMicros: 1_000_000_000,
    laminateTargetMicros: null,
    state: "draft",
    note: null,
    reworkOfId: null,
    createdBy: "e1",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    approvedAt: null,
    doneAt: null,
    updatedAt: new Date("2026-12-01T00:00:00Z"),
  },
  flag: {
    workOrderId: "wo-1",
    priority: false,
    pausedAt: null,
    pauseReason: null,
    updatedAt: new Date("2026-12-01T00:00:00Z"),
  },
  materials: [],
  issues: [],
  stages: [],
  product: PRODUCT,
  catalogMaterials: new Map(),
};

describe("production work-order views use live catalog short names", () => {
  it("renders the live short product name instead of the work-order snapshot", () => {
    const view = workOrderView(CONTEXT, {
      salesOrderCode: "DH-1",
      customerName: "Khách Ngắn",
      reworkOfCode: null,
      awaitingSettlement: false,
      history: [],
      targetOf: () => null,
      currentStage: null,
      hasLaminate: true,
      laminateTarget: null,
      laminateTargetSuggested: false,
    });
    expect(view.productName).toBe("Minh Râu Tím 3.2kg");
  });
});
