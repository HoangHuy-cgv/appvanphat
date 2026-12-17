import type {
  AvailableFilmStock,
  PrintUnit,
  StockUnit,
} from "../../supply/public.ts";
import type { SupplierKind } from "../../catalog/public.ts";

export type PurchaseTab = "order" | "silk" | "stock";

export type StockUnitFilter = "all" | "van_phat" | "may_thoi";

export type DrawerState =
  | { kind: "none" }
  | {
      kind: "create_order";
      origin: "order" | "stock";
      salesOrderId?: string | undefined;
      customerName?: string | undefined;
      orderType?: "new_print" | "reprint" | "reprint_edit" | null | undefined;
      route?: "in_house" | "combine" | "trading" | null | undefined;
      designFileKey?: string | null | undefined;
      webWidthMm?: number | null | undefined;
      initialLines?: Array<{
        materialId?: string | null | undefined;
        quantity: string;
        unitPrice: string;
        name?: string | undefined;
        kind?:
          "printed_film" | "plain_film" | "accessory" | "pouch" | undefined;
        salesOrderLineId?: string | undefined;
        productId?: string | undefined;
      }>;
    }
  | { kind: "view_order"; orderId: string }
  | { kind: "return_order"; orderId: string; receiptId?: string | undefined }
  | {
      kind: "create_silk";
      selectedLines: Array<{
        salesOrderLineId: string;
        productId: string;
        productName: string;
        brand: string | null;
        unit: PrintUnit;
        quantity: string;
        unitPrice: string | null;
      }>;
    }
  | { kind: "view_silk"; printJobId: string }
  | { kind: "return_silk"; printJobId: string };

export type OrderHead = {
  id: string;
  code: string;
  createdAt: string;
  customer: {
    id: string;
    code: string;
    name: string;
    fullName?: string | null;
  };
  brand: string | null;
  orderType: "new_print" | "reprint" | "reprint_edit" | null;
  route: "in_house" | "combine" | "trading" | null;
  designFileKey: string | null;
  summary: string;
};

export type SuggestedLine = {
  kind: "printed_film" | "pouch";
  salesOrderLineId: string;
  productId: string;
  materialId: string | null;
  name: string;
  fullName: string | null;
  unit: "meter" | "kg" | "piece" | "roll";
  quantity: number;
  webWidthMm?: number | null;
  productGroup?: string | null;
};

export type ReceiptLineView = {
  purchaseOrderLineId: string;
  quantity: number;
};

export type ReceiptView = {
  id: string;
  code: string;
  state: "receipt_draft" | "receipt_done" | "cancel";
  isReturn: boolean;
  returnAgainst: string | null;
  returnReason: "wrong_spec" | "damaged" | "print_error" | null;
  proofPhotoKey: string | null;
  proofPhotoUrl: string | null;
  note: string | null;
  createdAt: string;
  postedAt: string | null;
  lines: ReceiptLineView[];
};

export type PurchaseOrderLineView = {
  id: string;
  kind: string;
  materialId: string | null;
  productId: string | null;
  salesOrderLineId: string | null;
  designFileKey: string | null;
  name: string;
  fullName: string | null;
  unit: StockUnit;
  quantity: number;
  received: number;
  returned: number;
  netReceived: number;
  unitPrice: number;
  lineAmount: number;
};

export type PurchaseOrderActions = {
  edit: boolean;
  receive: boolean;
  close: boolean;
  cancel: boolean;
  return: boolean;
};

export type PurchaseOrderView = {
  id: string;
  code: string;
  origin: "order" | "stock";
  state: "ordered" | "partial_receipt" | "received" | "cancel";
  salesOrderId: string | null;
  salesOrderCode: string | null;
  customer: { id: string; name: string; fullName?: string | null } | null;
  supplier: {
    id: string;
    code: string;
    name: string;
    fullName?: string | null;
  };
  unit: "van_phat" | "blowing_machine";
  invoiced: boolean;
  invoiceNumber: string | null;
  note: string | null;
  createdBy: string;
  createdByName: string | null;
  orderType: "new_print" | "reprint" | "reprint_edit" | null;
  route: "in_house" | "combine" | "trading" | null;
  designFileKey: string | null;
  createdAt: string;
  updatedAt: string;
  subtotal: number;
  vat: number;
  amount: number;
  paid: number;
  payable: number;
  lines: PurchaseOrderLineView[];
  receipts: ReceiptView[];
  actions: PurchaseOrderActions;
};

export type PrintJobLineView = {
  id: string;
  salesOrderId: string;
  salesOrderCode: string | null;
  customer: { id: string; name: string; fullName?: string | null } | null;
  salesOrderLineId: string;
  productId: string;
  designFileKey: string | null;
  name: string;
  fullName?: string | null;
  brand: string | null;
  materialSpec: string | null;
  unit: "piece" | "kg";
  sent: number;
  returned: number;
  damaged: number;
  outstanding: number;
  unitPrice: number | null;
  lineAmount: number;
};

export type PrintJobActions = {
  send: boolean;
  return: boolean;
  cancel: boolean;
};

export type PrintJobView = {
  id: string;
  code: string;
  state: "job_draft" | "sent" | "partial" | "closed" | "cancel";
  supplier: {
    id: string;
    code: string;
    name: string;
    fullName?: string | null;
  };
  invoiced: boolean;
  invoiceNumber: string | null;
  note: string | null;
  createdAt: string;
  sentAt: string | null;
  amount: number;
  paid: number;
  payable: number;
  lines: PrintJobLineView[];
  actions: PrintJobActions;
};

export type OrderQueueNeed = {
  kind: "need";
  createdAt: string;
  salesOrder: OrderHead;
  blockedBy: "missing_route" | null;
  lines: SuggestedLine[];
};

export type OrderQueuePurchaseOrder = {
  kind: "purchase_order";
  createdAt: string;
  order: PurchaseOrderView;
};

export type OrderQueueItem = OrderQueueNeed | OrderQueuePurchaseOrder;

export type SilkQueueOrderLine = {
  kind: "order_line";
  createdAt: string;
  salesOrder: OrderHead;
  salesOrderLineId: string;
  productId: string;
  productName: string;
  productFullName?: string | null;
  productGroup: string;
  unit: "piece" | "kg";
  quantity: number;
  unitPrice: number | null;
  lineAmount: number | null;
};

export type SilkQueuePrintJob = {
  kind: "print_job";
  createdAt: string;
  printJob: PrintJobView;
};

export type SilkQueueItem = SilkQueueOrderLine | SilkQueuePrintJob;

export type PurchaseBoardData = {
  orderQueue: OrderQueueItem[];
  silkOrders: SilkQueueItem[];
  stockOrders: PurchaseOrderView[];
};

export type SupplierOption = {
  id: string;
  code: string;
  name: string;
  supplierKind: SupplierKind;
  paymentMode: "prepaid" | "postpaid" | "credit";
};

export type MaterialOption = {
  id: string;
  code: string;
  name: string;
  fullName: string;
  group: string;
  unit: StockUnit;
};

export type PurchaseOptionsData = {
  suppliers: SupplierOption[];
  materials: MaterialOption[];
  availableFilmStock: AvailableFilmStock[];
};
