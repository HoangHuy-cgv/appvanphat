import type {
  PurchaseLineKind,
  PurchaseOrderState,
  PurchaseOrigin,
  PurchaseUnit,
  ReceiptState,
  ReturnReason,
  StockUnit,
} from "../model/supply.ts";
import type {
  purchaseOrder,
  purchaseOrderLine,
  receipt,
  receiptLine,
} from "../schema.ts";

export type PurchaseLineInput = {
  id: string | null;
  kind: PurchaseLineKind;
  materialId: string | null;
  productId: string | null;
  salesOrderLineId: string | null;
  name: string;
  fullName: string | null;
  unit: StockUnit;
  quantityMicros: number;
  unitPrice: number;
};

export type PurchaseOrderInput = {
  origin: PurchaseOrigin;
  salesOrderId: string | null;
  supplierId: string;
  unit: PurchaseUnit;
  note: string | null;
  lines: PurchaseLineInput[];
};

export type ReceiptLineRecord = {
  id: string;
  purchaseOrderLineId: string;
  quantityMicros: number;
};

export type ReceiptRecord = {
  id: string;
  code: string;
  purchaseOrderId: string;
  state: ReceiptState;
  isReturn: boolean;
  returnAgainst: string | null;
  returnReason: ReturnReason | null;
  proofPhotoKey: string | null;
  note: string | null;
  createdBy: string;
  postedBy: string | null;
  postedAt: Date | null;
  createdAt: Date;
  lines: ReceiptLineRecord[];
};

export type PurchaseLineRecord = {
  id: string;
  position: number;
  kind: PurchaseLineKind;
  materialId: string | null;
  productId: string | null;
  salesOrderLineId: string | null;
  name: string;
  fullName: string | null;
  unit: StockUnit;
  unitPrice: number;
  orderedMicros: number;
  receivedMicros: number;
  returnedMicros: number;
  netReceivedMicros: number;
};

export type PurchaseOrderRecord = {
  id: string;
  code: string;
  origin: PurchaseOrigin;
  salesOrderId: string | null;
  supplierId: string;
  unit: PurchaseUnit;
  vatRate: number;
  invoiced: boolean;
  invoiceNumber: string | null;
  note: string | null;
  closedAt: Date | null;
  cancelledAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  state: PurchaseOrderState;
  amount: number;
  hasPostedReceipts: boolean;
  lines: PurchaseLineRecord[];
  receipts: ReceiptRecord[];
};

export type ReceiptLineInput = {
  purchaseOrderLineId: string;
  quantityMicros: number;
};

export type OrderRow = typeof purchaseOrder.$inferSelect;
export type LineRow = typeof purchaseOrderLine.$inferSelect;
export type ReceiptRow = typeof receipt.$inferSelect;
export type ReceiptLineRow = typeof receiptLine.$inferSelect;
