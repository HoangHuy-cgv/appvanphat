import {
  canDeliver,
  type PaymentMode,
  type PrintType,
  type ProductGroup,
  type Route,
} from "./order.ts";

export const DELIVERY_STATES = [
  "delivery_draft",
  "delivery_done",
  "cancel",
] as const;

export type DeliveryState = (typeof DELIVERY_STATES)[number];

export const DELIVERY_SOURCES = ["production", "stock", "purchase"] as const;

export type DeliverySource = (typeof DELIVERY_SOURCES)[number];

export type DeliveryAction = "post" | "cancel";

export function parseDeliveryState(value: unknown): DeliveryState {
  for (const state of DELIVERY_STATES) {
    if (value === state) return state;
  }
  throw new Error(`${String(value)} is not a delivery state`);
}

export function deliveryPaymentRefusal(input: {
  paymentMode: PaymentMode;
  paidMicros: number;
  amountToCollectMicros: number;
}): "delivery_unpaid" | null {
  const result = canDeliver({
    paymentMode: input.paymentMode,
    paidMicros: input.paidMicros,
    totalMicros: input.amountToCollectMicros,
  });
  return result.ok ? null : result.code;
}

export function deliveryWaitingForAccessories(input: {
  paymentMode: PaymentMode;
  accessoryDone: boolean;
}): boolean {
  return input.paymentMode !== "credit" && !input.accessoryDone;
}

/**
 * A `prepaid` or `postpaid` production line delivers only after every work
 * order on the line is `done`. A `credit` line may partially deliver while
 * work orders are still running, up to produced minus delivered.
 */
export function deliveryWorkOrderRefusal(input: {
  paymentMode: PaymentMode;
  openWorkOrders: number;
}): "invalid_voucher_state" | null {
  if (input.paymentMode === "credit") return null;
  return input.openWorkOrders > 0 ? "invalid_voucher_state" : null;
}

export type DeliveryLineQuantity = {
  source: DeliverySource;
  orderedMicros: number;
  producedMicros: number;
  deliveredMicros: number;
  quantityMicros: number;
};

export function deliverableMicros(line: DeliveryLineQuantity): number {
  if (line.source === "production") {
    return Math.max(0, line.producedMicros - line.deliveredMicros);
  }
  return line.deliveredMicros > 0 ? 0 : line.orderedMicros;
}

export function deliveryQuantityRefusal(
  line: DeliveryLineQuantity,
): "invalid_quantity" | null {
  if (line.quantityMicros <= 0) return "invalid_quantity";
  const available = deliverableMicros(line);
  if (line.source === "production") {
    return line.quantityMicros <= available ? null : "invalid_quantity";
  }
  return line.quantityMicros === available ? null : "invalid_quantity";
}

export function silkDeliveryRefusal(
  outstandingMicros: number,
): "silk_job_pending" | null {
  return outstandingMicros > 0 ? "silk_job_pending" : null;
}

export function deliveryStateRefusal(input: {
  action: DeliveryAction;
  state: DeliveryState;
  photoKey: string | null;
}): "invalid_voucher_state" | "photo_required" | null {
  if (input.state !== "delivery_draft") return "invalid_voucher_state";
  if (input.action === "cancel") return null;
  return (input.photoKey ?? "").trim() === "" ? "photo_required" : null;
}

type DeliverySourceLine = {
  productGroup: ProductGroup;
  printType: PrintType;
  route: Route | null;
};

export function deliverySource(line: DeliverySourceLine): DeliverySource {
  if (line.printType === "silk_screen") return "production";
  if (line.productGroup === "laminated_roll") return "production";
  if (line.productGroup === "laminated_pouch") {
    return line.route === "in_house" || line.route === null
      ? "production"
      : "purchase";
  }
  return "stock";
}

export type DeliveryLineFactsInput = DeliverySourceLine & {
  orderedMicros: number;
  quantityMicros: number;
  deliveredMicros: number;
  producedMicros: number;
  silkReturnedGoodMicros: number;
};

export function deliveryLineFacts(
  input: DeliveryLineFactsInput,
): DeliveryLineQuantity {
  const source = deliverySource(input);
  let producedMicros = 0;
  if (source === "production") {
    producedMicros =
      input.printType === "silk_screen"
        ? input.silkReturnedGoodMicros
        : input.producedMicros;
  }
  return {
    source,
    orderedMicros: input.orderedMicros,
    producedMicros,
    deliveredMicros: input.deliveredMicros,
    quantityMicros: input.quantityMicros,
  };
}

export function deliveryLineRefusal(
  facts: DeliveryLineQuantity,
  quantityMicros: number,
): "invalid_quantity" | null {
  return deliveryQuantityRefusal({ ...facts, quantityMicros });
}

const DELIVERY_PHOTO_KEY = /^delivery-photo-[0-9a-f-]{36}\.(jpg|png|webp)$/;

export function isDeliveryPhotoKey(key: string): boolean {
  return DELIVERY_PHOTO_KEY.test(key);
}
