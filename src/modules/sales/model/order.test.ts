import { describe, expect, it } from "vitest";

import {
  SalesError,
  canDeliver,
  confirmGate,
  gate1Refusal,
  gate2Refusal,
  isCompleted,
  isLineFull,
  isSingleRoute,
  lineGoodsFromMicros,
  lineLedger,
  needsBrand,
  orderPrintType,
  orderTotal,
  parseOrderType,
  parseQuantity,
  parseQuantityMicros,
  parseRoute,
  parseUnitPrice,
  requiredDeposit,
  resolveRoute,
  settledQuantityMicros,
  settlementTotal,
  validateToolCharge,
  withVat,
  type ConfirmContext,
  type OrderType,
} from "./order.ts";

function failOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof SalesError) return error.code;
    throw error;
  }
  throw new Error("the call did not refuse");
}

describe("sales money & precision", () => {
  it("totals the example order at 226 800 000", () => {
    expect(orderTotal(200_000_000, 10_000_000)).toBe(226_800_000);
  });

  it("settles the example lock at 228 960 000", () => {
    expect(
      settlementTotal([{ quantity: 40_400, unitPrice: 5_000 }], 10_000_000),
    ).toBe(228_960_000);
  });

  it("rounds per line using fixed-point quantityMicros", () => {
    expect(lineGoodsFromMicros(250_000, 3_333)).toBe(833);
    expect(
      settlementTotal(
        [{ quantity: 0.25, quantityMicros: 250_000, unitPrice: 3_333 }],
        0,
      ),
    ).toBe(withVat(833));
  });

  it("measures Gate 1 deposits per money.md §3.2 (including offset rounding)", () => {
    expect(requiredDeposit("rotogravure", 200_000_000, 10_000_000)).toBe(
      118_800_000,
    );
    expect(requiredDeposit("offset", 200_000_000, 10_000_000)).toBe(
      113_400_000,
    );
    expect(requiredDeposit("silk_screen", 200_000_000, 10_000_000)).toBe(
      108_000_000,
    );
    expect(requiredDeposit("no_print", 200_000_000, 10_000_000)).toBe(
      108_000_000,
    );
    expect(requiredDeposit(null, 200_000_000, 10_000_000)).toBeNull();
  });

  it("rounds VAT and odd offset deposit consistently with money.md §3.2", () => {
    expect(withVat(1)).toBe(1);
    expect(withVat(10)).toBe(11);
    expect(requiredDeposit("silk_screen", 105, 0)).toBe(57);
    expect(requiredDeposit("offset", 105, 0)).toBe(57);
    expect(requiredDeposit("offset", 101, 4)).toBe(57);
  });

  it("enforces print_tool_unpaid before gate1_prepaid_unpaid for prepaid orders", () => {
    expect(
      gate1Refusal(
        "prepaid",
        "rotogravure",
        200_000_000,
        10_000_000,
        10_799_999,
      ),
    ).toBe("print_tool_unpaid");
    expect(
      gate1Refusal(
        "prepaid",
        "rotogravure",
        200_000_000,
        10_000_000,
        10_800_000,
      ),
    ).toBe("gate1_prepaid_unpaid");
    expect(
      gate1Refusal(
        "prepaid",
        "rotogravure",
        200_000_000,
        10_000_000,
        118_800_000,
      ),
    ).toBeNull();
    expect(
      gate1Refusal("postpaid", "rotogravure", 200_000_000, 10_000_000, 0),
    ).toBeNull();
    expect(
      gate1Refusal("credit", "rotogravure", 200_000_000, 10_000_000, 0),
    ).toBeNull();
  });

  it("enforces gate2 receivable for prepaid and postpaid only", () => {
    expect(gate2Refusal("prepaid", 1)).toBe("gate2_receivable_unpaid");
    expect(gate2Refusal("postpaid", 50_000)).toBe("gate2_receivable_unpaid");
    expect(gate2Refusal("postpaid", 0)).toBeNull();
    expect(gate2Refusal("prepaid", 0)).toBeNull();
    expect(gate2Refusal("credit", 99_999_999)).toBeNull();
  });

  it("blocks delivery until paid for prepaid and postpaid", () => {
    expect(
      canDeliver({
        paymentMode: "credit",
        paidMicros: 0,
        totalMicros: 1_000_000,
      }),
    ).toEqual({
      ok: true,
    });
    expect(
      canDeliver({
        paymentMode: "prepaid",
        paidMicros: 1_000_000,
        totalMicros: 1_000_000,
      }),
    ).toEqual({
      ok: true,
    });
    expect(
      canDeliver({
        paymentMode: "postpaid",
        paidMicros: 500_000,
        totalMicros: 1_000_000,
      }),
    ).toEqual({
      ok: false,
      code: "delivery_unpaid",
    });
  });
});

describe("sales routes, brands & tooling", () => {
  it("resolves a pouch line to its route and other groups to their branch", () => {
    expect(
      resolveRoute({
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        route: "in_house",
      }),
    ).toBe("in_house");
    expect(
      resolveRoute({
        productGroup: "tui_ngcs",
        printType: "silk_screen",
        route: null,
      }),
    ).toBe("tui_ngcs");
  });

  it("refuses lines of different resolved routes on one order", () => {
    const first = {
      productGroup: "tui_ngcs",
      printType: "silk_screen",
      route: null,
    } as const;
    expect(isSingleRoute([first, first])).toBe(true);
    expect(
      isSingleRoute([
        first,
        {
          productGroup: "single_film_pouch",
          printType: "silk_screen",
          route: null,
        },
      ]),
    ).toBe(false);
  });

  it("needs a brand for stock goods sold in bulk only", () => {
    expect(needsBrand([{ productGroup: "tui_ngcs" }])).toBe(true);
    expect(needsBrand([{ productGroup: "single_film_pouch" }])).toBe(true);
    expect(needsBrand([{ productGroup: "laminated_pouch" }])).toBe(false);
    expect(needsBrand([{ productGroup: "laminated_roll" }])).toBe(false);
  });

  it("reads one print type, none when mixed", () => {
    expect(orderPrintType([{ printType: "silk_screen" }])).toBe("silk_screen");
    expect(
      orderPrintType([
        { printType: "silk_screen" },
        { printType: "rotogravure" },
      ]),
    ).toBeNull();
  });

  it("enforces tooling charges per printType and orderType", () => {
    expect(
      validateToolCharge(
        "rotogravure",
        "new_print",
        { cylinderQuantity: 4, cylinderUnitPrice: 2_500_000, plateFee: 0 },
        false,
      ),
    ).toBeNull();
    expect(
      validateToolCharge(
        "rotogravure",
        "reprint",
        { cylinderQuantity: 4, cylinderUnitPrice: 2_500_000, plateFee: 0 },
        false,
      ),
    ).toBe("invalid_tool_charge");
    expect(
      validateToolCharge(
        "offset",
        "new_print",
        { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 1_500_000 },
        true,
      ),
    ).toBeNull();
    expect(
      validateToolCharge(
        "offset",
        "new_print",
        { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 1_500_000 },
        false,
      ),
    ).toBe("invalid_tool_charge");
    expect(
      validateToolCharge(
        "silk_screen",
        "new_print",
        { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 500_000 },
        true,
      ),
    ).toBe("invalid_tool_charge");
    expect(
      validateToolCharge(
        "no_print",
        "new_print",
        { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 0 },
        false,
      ),
    ).toBe("invalid_order_type");
  });
});

describe("line ledger", () => {
  it("keeps settled quantity safely above partial runs while openWorkOrders > 0 and settles at produced once done", () => {
    const midRun = lineLedger(
      40_000,
      {
        received: [20_000],
        produced: [12_000],
        delivered: [],
      },
      1,
    );
    expect(midRun.settled).toBe(40_000);
    expect(midRun.remaining).toBe(40_000);
    expect(isLineFull(midRun)).toBe(false);

    const finished = lineLedger(
      40_000,
      {
        received: [20_000, 20_000],
        produced: [40_400],
        delivered: [25_000, 15_400],
      },
      0,
    );
    expect(finished).toEqual({
      ordered: 40_000,
      received: 40_000,
      produced: 40_400,
      delivered: 40_400,
      settled: 40_400,
      remaining: 0,
      openWorkOrders: 0,
    });
    expect(isLineFull(finished)).toBe(true);
  });

  it("settles at the produced quantity once production closes, and keeps ordered while any work order stays open", () => {
    expect(settledQuantityMicros(1_000_000_000, 900_000_000, 0)).toBe(
      900_000_000,
    );
    expect(settledQuantityMicros(1_000_000_000, 1_050_000_000, 0)).toBe(
      1_050_000_000,
    );
    expect(settledQuantityMicros(1_000_000_000, 0, 0)).toBe(1_000_000_000);
    expect(settledQuantityMicros(1_000_000_000, 900_000_000, 1)).toBe(
      1_000_000_000,
    );
    expect(settledQuantityMicros(1_000_000_000, 900_000_000)).toBe(900_000_000);
  });

  it("completes only when full and nothing is left to collect", () => {
    expect(isCompleted(true, 0)).toBe(true);
    expect(isCompleted(true, 1)).toBe(false);
    expect(isCompleted(false, 0)).toBe(false);
  });
});

describe("confirm gate", () => {
  const ready = {
    hasBom: true,
    active: true,
    hasTag: false,
    customerId: null as string | null,
    pendingPlateFee: 0,
  };
  const clean = {
    productGroup: "tui_ngcs",
    printType: "silk_screen",
    route: null,
    quantity: 1_000,
    quantityMicros: 1_000_000_000,
    unitPrice: 9_400,
    productId: "product-1",
  } as const;
  const context: ConfirmContext = {
    customerId: "c1",
    paymentMode: "postpaid",
    brand: "An Nhiên",
    designFileKey: "design/tui-ngcs.png",
    orderType: "new_print",
    lockFileKey: null,
    tool: { cylinderQuantity: 0, cylinderUnitPrice: 0, plateFee: 0 },
    orderPaid: 0,
    products: new Map([["product-1", ready]]),
  };

  it("confirms a clean postpaid order and waives route at confirm for laminated_pouch", () => {
    expect(confirmGate([clean], context)).toBeNull();
    const pouchConfirm = confirmGate(
      [
        {
          ...clean,
          productGroup: "laminated_pouch",
          printType: "rotogravure",
          route: null,
        },
      ],
      { ...context, brand: null },
    );
    expect(pouchConfirm).toBeNull();
  });

  it("enforces cohesive group, cohesive printType, customer product ownership, and Gate 1", () => {
    expect(
      confirmGate(
        [
          clean,
          {
            ...clean,
            productGroup: "single_film_pouch",
            productId: "product-2",
          },
        ],
        {
          ...context,
          products: new Map([
            ["product-1", ready],
            ["product-2", ready],
          ]),
        },
      ),
    ).toBe("mixed_product_group");

    expect(
      confirmGate(
        [
          {
            ...clean,
            productGroup: "laminated_pouch",
            printType: "rotogravure",
            productId: "product-1",
          },
          {
            ...clean,
            productGroup: "laminated_pouch",
            printType: "offset",
            productId: "product-2",
          },
        ],
        {
          ...context,
          brand: null,
          products: new Map([
            ["product-1", ready],
            ["product-2", ready],
          ]),
        },
      ),
    ).toBe("mixed_print_type");

    expect(
      confirmGate(
        [
          {
            ...clean,
            productGroup: "laminated_pouch",
            printType: "rotogravure",
            productId: "custom-other",
          },
        ],
        {
          ...context,
          brand: null,
          products: new Map([
            ["custom-other", { ...ready, customerId: "other-cust" }],
          ]),
        },
      ),
    ).toBe("invalid_customer_product");

    expect(
      confirmGate([clean], {
        ...context,
        paymentMode: "prepaid",
        orderPaid: 0,
      }),
    ).toBe("gate1_prepaid_unpaid");
  });

  it("resolves reprint from history OR allows manual designFileKey fallback", () => {
    const reprint: OrderType = "reprint";
    expect(
      confirmGate([clean], {
        ...context,
        orderType: reprint,
        designFileKey: null,
        lockFileKey: null,
      }),
    ).toBe("missing_design_file");
    expect(
      confirmGate([clean], {
        ...context,
        orderType: reprint,
        designFileKey: null,
        lockFileKey: "design/old.png",
      }),
    ).toBeNull();
    expect(
      confirmGate([clean], {
        ...context,
        orderType: reprint,
        designFileKey: "design/v1.png",
        lockFileKey: null,
      }),
    ).toBeNull();
  });
});

describe("input parsing & UOM micros", () => {
  it("enforces integers on piece groups and up to 6 decimals on kg/meter", () => {
    expect(failOf(() => parseQuantity(0, "tui_ngcs"))).toBe("invalid_quantity");
    expect(failOf(() => parseQuantity(1.5, "tui_ngcs"))).toBe(
      "invalid_quantity",
    );
    expect(failOf(() => parseQuantity(1.5, "laminated_pouch"))).toBe(
      "invalid_quantity",
    );
    expect(parseQuantity("40", "tui_ngcs")).toBe(40);
    expect(parseQuantityMicros("0.25", "single_film_pouch")).toBe(250_000);
    expect(parseQuantityMicros("12.345678", "laminated_roll")).toBe(12_345_678);
    expect(failOf(() => parseUnitPrice(0))).toBe("invalid_unit_price");
    expect(parseUnitPrice("")).toBeNull();
    expect(parseUnitPrice(undefined)).toBeNull();
    expect(failOf(() => parseRoute("silk"))).toBe("invalid_route");
    expect(parseRoute("")).toBeNull();
    expect(failOf(() => parseOrderType("old_print"))).toBe(
      "invalid_order_type",
    );
    expect(parseOrderType(null)).toBeNull();
  });
});
