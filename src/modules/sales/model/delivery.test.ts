import { describe, expect, it } from "vitest";

import { isLineFull, lineLedger } from "./order.ts";
import {
  deliveryLineFacts,
  deliverySource,
  deliverableMicros,
  deliveryPaymentRefusal,
  deliveryQuantityRefusal,
  deliveryStateRefusal,
  deliveryWaitingForAccessories,
  deliveryWorkOrderRefusal,
  silkDeliveryRefusal,
  type DeliveryLineQuantity,
} from "./delivery.ts";

const PIECE = 1_000_000;

function productionLine(
  overrides: Partial<DeliveryLineQuantity> = {},
): DeliveryLineQuantity {
  return {
    source: "production",
    orderedMicros: 40_000 * PIECE,
    producedMicros: 40_400 * PIECE,
    deliveredMicros: 0,
    quantityMicros: 40_400 * PIECE,
    ...overrides,
  };
}

describe("delivery payment", () => {
  it("blocks a prepaid or postpaid note until the order is paid", () => {
    expect(
      deliveryPaymentRefusal({
        paymentMode: "prepaid",
        paidMicros: 999_999,
        amountToCollectMicros: 1_000_000,
      }),
    ).toBe("delivery_unpaid");
    expect(
      deliveryPaymentRefusal({
        paymentMode: "postpaid",
        paidMicros: 0,
        amountToCollectMicros: 1_000_000,
      }),
    ).toBe("delivery_unpaid");
    expect(
      deliveryPaymentRefusal({
        paymentMode: "prepaid",
        paidMicros: 1_000_000,
        amountToCollectMicros: 1_000_000,
      }),
    ).toBeNull();
  });

  it("lets a credit order deliver before payment", () => {
    expect(
      deliveryPaymentRefusal({
        paymentMode: "credit",
        paidMicros: 0,
        amountToCollectMicros: 5_000_000,
      }),
    ).toBeNull();
  });
});

describe("delivery readiness", () => {
  it("waits for accessory steps on prepaid and postpaid only", () => {
    expect(
      deliveryWaitingForAccessories({
        paymentMode: "prepaid",
        accessoryDone: false,
      }),
    ).toBe(true);
    expect(
      deliveryWaitingForAccessories({
        paymentMode: "postpaid",
        accessoryDone: false,
      }),
    ).toBe(true);
    expect(
      deliveryWaitingForAccessories({
        paymentMode: "prepaid",
        accessoryDone: true,
      }),
    ).toBe(false);
    expect(
      deliveryWaitingForAccessories({
        paymentMode: "credit",
        accessoryDone: false,
      }),
    ).toBe(false);
  });

  it("holds prepaid and postpaid delivery until every work order on the line is done", () => {
    expect(
      deliveryWorkOrderRefusal({ paymentMode: "prepaid", openWorkOrders: 1 }),
    ).toBe("invalid_voucher_state");
    expect(
      deliveryWorkOrderRefusal({ paymentMode: "postpaid", openWorkOrders: 2 }),
    ).toBe("invalid_voucher_state");
    expect(
      deliveryWorkOrderRefusal({ paymentMode: "prepaid", openWorkOrders: 0 }),
    ).toBeNull();
    expect(
      deliveryWorkOrderRefusal({ paymentMode: "credit", openWorkOrders: 3 }),
    ).toBeNull();
  });
});

describe("delivery quantities", () => {
  it("delivers a stock or supplier-purchase line at exactly the ordered quantity, in one note", () => {
    const stock: DeliveryLineQuantity = {
      source: "stock",
      orderedMicros: 1_000 * PIECE,
      producedMicros: 0,
      deliveredMicros: 0,
      quantityMicros: 1_000 * PIECE,
    };
    expect(deliveryQuantityRefusal(stock)).toBeNull();
    expect(
      deliveryQuantityRefusal({ ...stock, quantityMicros: 999 * PIECE }),
    ).toBe("invalid_quantity");
    expect(
      deliveryQuantityRefusal({ ...stock, quantityMicros: 1_001 * PIECE }),
    ).toBe("invalid_quantity");
    expect(
      deliveryQuantityRefusal({ ...stock, deliveredMicros: 1_000 * PIECE }),
    ).toBe("invalid_quantity");
    expect(
      deliveryQuantityRefusal({
        ...stock,
        source: "purchase",
        quantityMicros: 1_000 * PIECE,
      }),
    ).toBeNull();
  });

  it("sums several production notes to the produced quantity and refuses beyond it", () => {
    const first = productionLine({ quantityMicros: 25_000 * PIECE });
    const second = productionLine({
      deliveredMicros: 25_000 * PIECE,
      quantityMicros: 15_400 * PIECE,
    });
    expect(deliveryQuantityRefusal(first)).toBeNull();
    expect(deliveryQuantityRefusal(second)).toBeNull();
    expect(first.quantityMicros + second.quantityMicros).toBe(
      second.producedMicros,
    );

    const full = lineLedger(40_000, {
      received: [],
      produced: [40_400],
      delivered: [25_000, 15_400],
    });
    expect(isLineFull(full)).toBe(true);
    expect(
      deliveryQuantityRefusal({
        ...second,
        deliveredMicros: second.producedMicros,
        quantityMicros: PIECE,
      }),
    ).toBe("invalid_quantity");
  });

  it("lets a production note land below, at, or above the ordered quantity", () => {
    expect(
      deliveryQuantityRefusal(
        productionLine({
          producedMicros: 39_000 * PIECE,
          quantityMicros: 39_000 * PIECE,
        }),
      ),
    ).toBeNull();
    expect(
      deliveryQuantityRefusal(
        productionLine({
          producedMicros: 40_400 * PIECE,
          quantityMicros: 40_400 * PIECE,
        }),
      ),
    ).toBeNull();
    expect(
      deliveryQuantityRefusal(
        productionLine({
          producedMicros: 41_000 * PIECE,
          quantityMicros: 41_000 * PIECE,
        }),
      ),
    ).toBeNull();
  });

  it("measures what the line can still deliver", () => {
    expect(deliverableMicros(productionLine())).toBe(40_400 * PIECE);
    expect(
      deliverableMicros(productionLine({ deliveredMicros: 400 * PIECE })),
    ).toBe(40_000 * PIECE);
    expect(
      deliverableMicros({
        source: "stock",
        orderedMicros: 500 * PIECE,
        producedMicros: 0,
        deliveredMicros: 0,
        quantityMicros: 500 * PIECE,
      }),
    ).toBe(500 * PIECE);
  });
});

describe("delivery silk lock", () => {
  it("refuses while any print job line is unreturned", () => {
    expect(silkDeliveryRefusal(1)).toBe("silk_job_pending");
    expect(silkDeliveryRefusal(0)).toBeNull();
  });
});

describe("delivery source", () => {
  it("reads silk and workshop output as production, routed pouches as purchase, and the rest as stock", () => {
    expect(
      deliverySource({
        productGroup: "single_film_pouch",
        printType: "silk_screen",
        route: null,
      }),
    ).toBe("production");
    expect(
      deliverySource({
        productGroup: "laminated_roll",
        printType: "rotogravure",
        route: null,
      }),
    ).toBe("production");
    expect(
      deliverySource({
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        route: "in_house",
      }),
    ).toBe("production");
    expect(
      deliverySource({
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        route: null,
      }),
    ).toBe("production");
    expect(
      deliverySource({
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        route: "combine",
      }),
    ).toBe("purchase");
    expect(
      deliverySource({
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        route: "trading",
      }),
    ).toBe("purchase");
    expect(
      deliverySource({
        productGroup: "single_film_pouch",
        printType: "no_print",
        route: null,
      }),
    ).toBe("stock");
  });

  it("reads a silk line's produced quantity from the returned good output", () => {
    const silk = deliveryLineFacts({
      productGroup: "single_film_pouch",
      printType: "silk_screen",
      route: null,
      orderedMicros: 500 * PIECE,
      quantityMicros: 500 * PIECE,
      deliveredMicros: 0,
      producedMicros: 900 * PIECE,
      silkReturnedGoodMicros: 500 * PIECE,
    });
    expect(silk).toMatchObject({
      source: "production",
      producedMicros: 500 * PIECE,
    });
    expect(deliveryQuantityRefusal(silk)).toBeNull();

    const workshop = deliveryLineFacts({
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      route: "in_house",
      orderedMicros: 500 * PIECE,
      quantityMicros: 500 * PIECE,
      deliveredMicros: 0,
      producedMicros: 480 * PIECE,
      silkReturnedGoodMicros: 900 * PIECE,
    });
    expect(workshop).toMatchObject({
      source: "production",
      producedMicros: 480 * PIECE,
    });
  });
});

describe("delivery state", () => {
  it("cancels only a draft note", () => {
    expect(
      deliveryStateRefusal({
        action: "cancel",
        state: "delivery_draft",
        photoKey: null,
      }),
    ).toBeNull();
    expect(
      deliveryStateRefusal({
        action: "cancel",
        state: "delivery_done",
        photoKey: "media/a.jpg",
      }),
    ).toBe("invalid_voucher_state");
    expect(
      deliveryStateRefusal({
        action: "cancel",
        state: "cancel",
        photoKey: null,
      }),
    ).toBe("invalid_voucher_state");
  });

  it("posts a draft only with its signed-slip photo and never reposts a done note", () => {
    expect(
      deliveryStateRefusal({
        action: "post",
        state: "delivery_draft",
        photoKey: null,
      }),
    ).toBe("photo_required");
    expect(
      deliveryStateRefusal({
        action: "post",
        state: "delivery_draft",
        photoKey: " ",
      }),
    ).toBe("photo_required");
    expect(
      deliveryStateRefusal({
        action: "post",
        state: "delivery_draft",
        photoKey: "media/a.jpg",
      }),
    ).toBeNull();
    expect(
      deliveryStateRefusal({
        action: "post",
        state: "delivery_done",
        photoKey: "media/a.jpg",
      }),
    ).toBe("invalid_voucher_state");
  });
});
