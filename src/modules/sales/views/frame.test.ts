import { describe, expect, it } from "vitest";

import { toCsv } from "../../platform/public.ts";
import { salesCsvColumns } from "./csv-columns.ts";
import {
  QUANTITY_MICROS_SCALE,
  type OrderLineView,
  type OrderView,
} from "../model/order.ts";
import {
  canCreateOrder,
  canEditOrder,
  createFormFields,
  createPreview,
  draftFromOrder,
  drawerMoney,
  editFormFields,
  FACE_LABEL,
  listLineWindow,
  placeOrder,
  projectOrders,
  viewActions,
} from "./frame.ts";

function makeLine(overrides: Partial<OrderLineView> = {}): OrderLineView {
  const ordered = overrides.quantity ?? 1000;
  return {
    id: "line-1",
    productId: "p1",
    productCode: "SP-00001",
    productName: "Túi NGCS đỏ lớn",
    productFullName: null,
    productGroup: "tui_ngcs",
    printType: "silk_screen",
    route: null,
    quantity: ordered,
    quantityMicros:
      overrides.quantityMicros ?? Math.round(ordered * QUANTITY_MICROS_SCALE),
    unitPrice: 9400,
    lineAmount: 9_400_000,
    deliveryDate: null,
    designFileKey: null,
    bomVersion: null,
    ledger: {
      ordered,
      received: 0,
      produced: 0,
      delivered: 0,
      settled: ordered,
      remaining: ordered,
      openWorkOrders: 0,
    },
    lineFull: false,
    ...overrides,
  };
}

function makeOrder(overrides: Partial<OrderView> = {}): OrderView {
  const line = makeLine();
  return {
    id: "ord-1",
    code: "DH-2611-001",
    quotationId: null,
    quotationCode: null,
    customer: {
      id: "c1",
      code: "DT-00001",
      name: "Công ty An Phát",
      taxCode: null,
      contactPhone: null,
      shippingAddress: null,
    },
    salesperson: "Nguyễn Văn An",
    brand: "Vạn Phát",
    paymentMode: "prepaid",
    vatRate: 8,
    productGroup: "tui_ngcs",
    printType: "silk_screen",
    route: null,
    orderType: "new_print",
    designFileKey: "designs/dh-001.png",
    state: "draft",
    createdAt: "2026-11-10T04:00:00.000Z",
    updatedAt: "2026-11-10T04:00:00.000Z",
    hasLiveChildren: false,
    invoiced: false,
    invoiceNumber: null,
    note: null,
    hasPendingPlateFee: false,
    tool: { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 0 },
    lines: [line],
    goods: 9_400_000,
    toolAmount: 0,
    toolCharges: [],
    toolChargeAmount: 0,
    orderTotal: 10_152_000,
    settlementTotal: 10_152_000,
    amountToCollect: 10_152_000,
    orderPaid: 0,
    orderReceivable: 0,
    refundDue: 0,
    requiredDeposit: 5_076_000,
    missingPrice: false,
    singleRoute: true,
    needsBrand: true,
    printed: true,
    full: false,
    completed: false,
    ...overrides,
  };
}

describe("sales frame live names and export fields", () => {
  it("projects the live short names on UI and CSV fields", () => {
    const order = makeOrder({
      customer: {
        id: "c1",
        code: "DT-00001",
        name: "An Phát",
        fullName: "CÔNG TY TNHH BAO BÌ AN PHÁT",
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      lines: [
        makeLine({
          id: "line-new",
          productName: "Minh Râu Tím 3.2kg",
          productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
        }),
      ],
    });
    const [row] = projectOrders([order], "");
    expect(row?.customerName).toBe("An Phát");
    expect(row?.lines[0]?.name).toBe("Minh Râu Tím 3.2kg");
    expect(row?.productNames).toBe("Minh Râu Tím 3.2kg");
  });
});

describe("sales frame projection and role gates", () => {
  it("places orders into tabs and Chờ cọc / Sẵn sàng chốt / Đã giao · Chờ thu / Hoàn thành / Đã hủy faces", () => {
    expect(
      placeOrder(
        makeOrder({ state: "draft", paymentMode: "prepaid", orderPaid: 0 }),
      ),
    ).toEqual({
      tab: "pending",
      face: "pending_deposit",
    });
    expect(
      placeOrder(
        makeOrder({
          state: "draft",
          paymentMode: "prepaid",
          orderPaid: 5_076_000,
        }),
      ),
    ).toEqual({
      tab: "pending",
      face: "draft",
    });
    expect(
      placeOrder(
        makeOrder({ state: "draft", paymentMode: "postpaid", orderPaid: 0 }),
      ),
    ).toEqual({
      tab: "pending",
      face: "draft",
    });
    expect(placeOrder(makeOrder({ state: "sale", full: false }))).toEqual({
      tab: "active",
      face: "sale",
    });
    expect(
      placeOrder(
        makeOrder({
          state: "sale",
          full: true,
          completed: false,
          orderReceivable: 2_000_000,
        }),
      ),
    ).toEqual({
      tab: "collect",
      face: "delivered",
    });
    expect(
      placeOrder(makeOrder({ state: "sale", full: true, completed: true })),
    ).toEqual({
      tab: "done",
      face: "done",
    });
    expect(placeOrder(makeOrder({ state: "cancel" }))).toEqual({
      tab: "cancel",
      face: "cancel",
    });
    expect(FACE_LABEL.pending_deposit).toBe("Chờ cọc");
    expect(FACE_LABEL.draft).toBe("Sẵn sàng chốt");
    expect(FACE_LABEL.delivered).toBe("Đã giao · Chờ thu");
  });

  it("projects active tab status labels for pending_route, routed, and non-routed orders", () => {
    const pouchUnrouted = makeOrder({
      id: "ord-pouch-unrouted",
      state: "sale",
      full: false,
      productGroup: "laminated_pouch",
      route: null,
    });
    const pouchRouted = makeOrder({
      id: "ord-pouch-routed",
      state: "sale",
      full: false,
      productGroup: "laminated_pouch",
      route: "in_house",
    });
    const ngcsSale = makeOrder({
      id: "ord-ngcs-sale",
      state: "sale",
      full: false,
      productGroup: "tui_ngcs",
      route: null,
    });

    const rows = projectOrders([pouchUnrouted, pouchRouted, ngcsSale], "");
    expect(rows[0]).toMatchObject({
      tab: "active",
      face: "sale",
      faceLabel: "Chờ chọn tuyến",
      statusKey: "pending_route",
    });
    expect(rows[1]).toMatchObject({
      tab: "active",
      face: "sale",
      faceLabel: "Tự sản xuất",
      statusKey: "sale",
    });
    expect(rows[2]).toMatchObject({
      tab: "active",
      face: "sale",
      faceLabel: "Đã chốt",
      statusKey: "sale",
    });
  });

  it("projects brand column for bulk vs custom (+N), decimal kg quantities, and search", () => {
    const bulk = makeOrder({
      id: "ord-bulk",
      code: "DH-2611-002",
      brand: "Minh Long",
      quotationCode: "BG-2611-001",
    });
    const customMulti = makeOrder({
      id: "ord-custom",
      code: "DH-2611-003",
      productGroup: "laminated_roll",
      printType: "rotogravure",
      brand: null,
      needsBrand: false,
      lines: [
        makeLine({
          id: "l1",
          productGroup: "laminated_roll",
          printType: "rotogravure",
          productName: "Màng cà phê A",
          quantity: 12.5,
          quantityMicros: 12_500_000,
          unitPrice: 80_000,
          lineAmount: 1_000_000,
        }),
        makeLine({
          id: "l2",
          productGroup: "laminated_roll",
          printType: "rotogravure",
          productName: "Màng trà xanh B",
          quantity: 7.25,
          quantityMicros: 7_250_000,
          unitPrice: 80_000,
          lineAmount: 580_000,
        }),
      ],
    });

    const rows = projectOrders([bulk, customMulti], "");
    expect(rows[0]?.brandDisplay).toBe("Minh Long");
    expect(rows[0]?.quantityLabel).toBe("1.000 túi");
    expect(rows[0]?.faceLabel).toBe("Chờ cọc");

    expect(rows[1]?.brandDisplay).toBe("Màng cà phê A (+1)");
    expect(rows[1]?.quantityLabel).toBe("19,75 m");
    expect(rows[0]?.salespersonName).toBe("Nguyễn Văn An");
    expect(rows[0]?.lines[0]?.brandLabel).toBe("Minh Long");
    expect(rows[1]?.lines.map((line) => line.brandLabel)).toEqual([null, null]);
    expect(rows[1]?.lines.map((line) => line.quantityLabel)).toEqual([
      "12,5 m",
      "7,25 m",
    ]);

    expect(
      projectOrders([bulk, customMulti], "BG-2611-001").map((r) => r.id),
    ).toEqual(["ord-bulk"]);
    expect(
      projectOrders([bulk, customMulti], "trà xanh").map((r) => r.id),
    ).toEqual(["ord-custom"]);
  });

  it("shows every list line up to four, then collapses the rest", () => {
    const lines = Array.from({ length: 6 }, (_, index) => ({
      name: `Mẫu ${index + 1}`,
      quantityLabel: `${index + 1} túi`,
      brandLabel: null,
    }));
    const windowed = listLineWindow(lines);
    expect(windowed.visible).toHaveLength(4);
    expect(windowed.hiddenCount).toBe(2);
    expect(listLineWindow(lines.slice(0, 4)).hiddenCount).toBe(0);
    expect(listLineWindow(lines.slice(0, 1)).visible[0]?.name).toBe("Mẫu 1");
  });

  it("enforces role permissions cleanly across workshop_manager, sales, accountant, and director", () => {
    const draft = makeOrder({ state: "draft" });
    const sale = makeOrder({ state: "sale" });
    const startedSale = makeOrder({ state: "sale", hasLiveChildren: true });

    const workshopActions = [
      "select_route",
      "mark_card_priority",
      "create_or_edit_work_order",
    ];
    expect(canCreateOrder(workshopActions)).toBe(false);
    expect(canEditOrder(draft, workshopActions)).toBe(false);
    expect(viewActions(draft, workshopActions)).toEqual({
      edit: false,
      confirm: false,
      cancelDraft: false,
      cancelConfirmed: false,
      design: false,
    });

    const salesActions = [
      "create_or_edit_draft",
      "confirm_sales_order",
      "cancel_draft_order",
      "attach_or_replace_design_file",
    ];
    expect(canCreateOrder(salesActions)).toBe(true);
    expect(viewActions(draft, salesActions)).toEqual({
      edit: true,
      confirm: true,
      cancelDraft: true,
      cancelConfirmed: false,
      design: true,
    });
    expect(viewActions(sale, salesActions)).toEqual({
      edit: false,
      confirm: false,
      cancelDraft: false,
      cancelConfirmed: false,
      design: true,
    });

    const accountantActions = [
      ...salesActions,
      "update_items_on_confirmed_order",
    ];
    expect(viewActions(sale, accountantActions).edit).toBe(true);
    expect(viewActions(startedSale, accountantActions).edit).toBe(false);

    const directorActions = [...accountantActions, "cancel_confirmed_order"];
    expect(viewActions(sale, directorActions).cancelConfirmed).toBe(true);
    expect(viewActions(startedSale, directorActions).cancelConfirmed).toBe(
      false,
    );
  });

  it("renders tooling rows, decimal line amounts, and refund notices in drawerMoney and createPreview", () => {
    const rotoOrder = makeOrder({
      printType: "rotogravure",
      toolAmount: 8_000_000,
      goods: 10_000_000,
      orderTotal: 19_440_000,
      settlementTotal: 19_440_000,
      amountToCollect: 19_440_000,
      orderPaid: 20_000_000,
      orderReceivable: 0,
      refundDue: 560_000,
    });
    const lines = drawerMoney(rotoOrder);
    expect(lines.map((line) => line.label)).toEqual([
      "Tạm tính",
      "VAT 8%",
      "Tổng cần thanh toán",
      "Đã thu",
      "Còn phải thu",
      "Cần hoàn khách",
    ]);
    expect(lines.find((line) => line.label === "Tạm tính")?.value).toBe(
      "18.000.000 đ",
    );
    expect(lines.find((line) => line.label === "VAT 8%")?.value).toBe(
      "1.440.000 đ",
    );
    expect(lines.find((line) => line.label === "Cần hoàn khách")?.value).toBe(
      "560.000 đ",
    );

    const preview = createPreview(
      [{ quantity: "12.5", unitPrice: "50000" }],
      "laminated_roll",
      1_500_000,
      "offset",
      0,
    );
    expect(preview[0]).toMatchObject({
      label: "Tiền hàng",
      value: "625.000 đ",
    });
    expect(preview[1]).toMatchObject({
      label: "Khuôn in",
      value: "1.500.000 đ",
    });
    expect(preview[3]).toMatchObject({
      label: "Tổng cần thanh toán",
      value: "2.295.000 đ",
    });
  });

  it("gates createPreview receivable on sale so draft edit matches the view drawer", () => {
    const draftPreview = createPreview(
      [{ quantity: "1000", unitPrice: "9400" }],
      "tui_ngcs",
      0,
      "silk_screen",
      0,
      "draft",
    );
    expect(
      draftPreview.find((line) => line.label === "Còn phải thu")?.value,
    ).toBe("0 đ");

    const salePreview = createPreview(
      [{ quantity: "1000", unitPrice: "9400" }],
      "tui_ngcs",
      0,
      "silk_screen",
      5_076_000,
      "sale",
    );
    expect(
      salePreview.find((line) => line.label === "Tổng cần thanh toán")?.value,
    ).toBe("10.152.000 đ");
    expect(
      salePreview.find((line) => line.label === "Còn phải thu")?.value,
    ).toBe("5.076.000 đ");

    const overpaidPreview = createPreview(
      [{ quantity: "1000", unitPrice: "9400" }],
      "tui_ngcs",
      0,
      "silk_screen",
      11_000_000,
      "sale",
    );
    expect(
      overpaidPreview.find((line) => line.label === "Còn phải thu")?.value,
    ).toBe("0 đ");
    expect(
      overpaidPreview.find((line) => line.label === "Cần hoàn khách")?.value,
    ).toBe("848.000 đ");
  });

  it("round-trips draftFromOrder, createFormFields, and editFormFields with customer lock when paid", () => {
    const paidDraft = makeOrder({
      state: "draft",
      orderPaid: 3_000_000,
      productGroup: "laminated_roll",
      printType: "rotogravure",
      brand: null,
      note: "Giao chiều thứ 6",
      tool: { cylinderQuantity: 4, cylinderUnitPrice: 2_500_000, plateFee: 0 },
      lines: [
        makeLine({
          id: "line-kg",
          productGroup: "laminated_roll",
          printType: "rotogravure",
          quantity: 25.5,
          quantityMicros: 25_500_000,
          unitPrice: 70_000,
        }),
      ],
    });

    const editDraft = draftFromOrder(paidDraft);
    expect(editDraft.lockCustomer).toBe(true);
    expect(editDraft.needsReason).toBe(false);
    expect(editDraft.lines[0]?.quantity).toBe("25.5");
    expect(editDraft.cylinderQuantity).toBe("4");
    expect(editDraft.cylinderUnitPrice).toBe("2500000");

    const postEdit = editFormFields(editDraft, "laminated_roll");
    expect(postEdit.cylinderUnitPrice).toBe("2500000");
    expect(JSON.parse(postEdit.linesJson)).toEqual([
      {
        id: "line-kg",
        productId: "p1",
        quantity: 25.5,
        unitPrice: 70000,
        deliveryDate: null,
      },
    ]);

    const postCreate = createFormFields(
      {
        customerId: "c1",
        brand: "Nhãn X",
        orderType: "new_print",
        designFileKey: "img.png",
        note: "",
        cylinderQuantity: "0",
        cylinderUnitPrice: "0",
        plateFee: "0",
        lines: [
          {
            key: "1",
            productId: "p1",
            quantity: "500",
            unitPrice: "9400",
            deliveryDate: "",
          },
        ],
      },
      "tui_ngcs",
    );
    expect(postCreate.brand).toBe("Nhãn X");
    expect(JSON.parse(postCreate.linesJson)).toEqual([
      { productId: "p1", quantity: 500, unitPrice: 9400, deliveryDate: null },
    ]);
  });
});

describe("don-hang.csv export columns", () => {
  it("exports partner and product short names with a Sản phẩm column", () => {
    const order = makeOrder({
      customer: {
        id: "c1",
        code: "DT-00001",
        name: "An Phát",
        fullName: "CÔNG TY TNHH BAO BÌ AN PHÁT",
        taxCode: null,
        contactPhone: null,
        shippingAddress: null,
      },
      lines: [
        makeLine({
          id: "line-new",
          productName: "Minh Râu Tím 3.2kg",
          productFullName: "Túi Nước Giặt Minh Râu Tím 3.2kg",
        }),
      ],
    });
    const [row] = projectOrders([order], "");
    if (row === undefined) throw new Error("missing row");
    const csv = toCsv(salesCsvColumns, [row]);
    expect(csv).toContain("An Phát");
    expect(csv).toContain("Sản phẩm");
    expect(csv).toContain("Minh Râu Tím 3.2kg");
    expect(csv).not.toContain("CÔNG TY TNHH BAO BÌ AN PHÁT");
    expect(csv).not.toContain("Túi Nước Giặt Minh Râu Tím 3.2kg");
  });
});
