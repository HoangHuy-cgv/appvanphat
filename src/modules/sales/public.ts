export { FACE_LABEL, placeOrder } from "./views/frame.ts";
export type { SalesScreenBody } from "./views/types.ts";
export {
  orderSummary,
  externalProductName,
  SalesError,
  type OrderLineView,
  type OrderView,
  type LineProduction,
} from "./model/order.ts";
export {
  gate2Refusal,
  settledQuantityMicros,
  allowsDecimalQuantity,
  canDeliver,
  formatMicrosQuantity,
  gate1Refusal,
  isCompleted,
  isLineFull,
  lineGoodsFromMicros,
  lineLedger,
  linesGoodsTotal,
  microsToQuantity,
  orderTotal,
  parseQuantityMicros,
  QUANTITY_MICROS_SCALE,
  requiredDeposit,
  settlementTotal,
  toolTotal,
  withVat,
  type ProductGroup,
} from "./model/order.ts";
export type { QuotationView } from "./model/quotation.ts";
export {
  deliverySource,
  deliveryLineFacts,
  deliveryLineRefusal,
  isDeliveryPhotoKey,
  type DeliveryLineQuantity,
  type DeliverySource,
} from "./model/delivery.ts";
export {
  listOrderViews,
  loadOrderView,
  readOrderCodes,
  readOrderCustomerIds,
  readOrderLineDesignKeys,
  readOrderPurchaseHeaders,
  readOrderSnapshot,
  scopedBundle,
  type OrderPurchaseHeader,
  type OrderSnapshot,
} from "./service/orders.ts";
export {
  readLineProduction,
  recordLineProductionDeltaStatement,
  recordLineProductionStatement,
} from "./service/line-ledger.ts";
export {
  cancelDeliveryDraft,
  confirmDelivery,
  createAndConfirmDelivery,
  createDeliveryDraft,
  findDeliveryByPhotoKey,
  readDeliveryBlocker,
  readDeliveryBoard,
  readDeliveryRecord,
  replaceDeliveryPhoto,
  type DeliveryBlocker,
  type DeliveryBoard,
  type DeliveryCandidate,
  type DeliveryCandidateLine,
  type DeliveryLineRecord,
  type DeliveryNoteLine,
  type DeliveryNoteView,
  type DeliveryRecord,
  type DeliveryUnit,
} from "./service/deliveries.ts";
export { designFileUrl, isStoredDesignFile } from "./views/MediaThumb.tsx";
export { GROUP_UNIT } from "./views/labels.ts";
export {
  bookedTotals,
  deliveryNotePdfSpec,
  orderSheetPdfSpec,
  quotationPdfSpec,
  quotationPrintModel,
  settledTotals,
  toolRowsFor,
} from "./views/sales-pdf-model.ts";

export { salesOrderLine } from "./schema.ts";
