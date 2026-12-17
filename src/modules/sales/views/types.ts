import type { ChangeRecord } from "../../platform/public.ts";

import type {
  OrderView,
  PaymentMode,
  PrintType,
  ProductGroup,
} from "../model/order.ts";
import type { QuotationView } from "../model/quotation.ts";

export type OptionCustomer = {
  id: string;
  code: string;
  name: string;
  paymentMode: PaymentMode;
  brands: string[];
};

export type OptionProduct = {
  id: string;
  code: string;
  name: string;
  productGroup: ProductGroup;
  printType: PrintType;
  sellingPrice: number | null;
  customerId: string | null;
  pendingPlateFee: number;
  hasBom: boolean;
  hasTag: boolean;
};

export type SalesScreenBody = {
  orders: OrderView[];
  customers: OptionCustomer[];
  products: OptionProduct[];
};

export type OptionsBody = {
  customers: OptionCustomer[];
  products: OptionProduct[];
};

export type QuotationsBody = { quotations: QuotationView[] };

export type QuotationOffcutHints = Record<
  string,
  {
    targetWidth: number;
    materials: string[];
    count: number;
  }
>;

export type QuotationsScreenBody = QuotationsBody &
  OptionsBody & {
    offcutHints: QuotationOffcutHints;
  };

export type OrderHistoryBody = {
  history: ChangeRecord[];
  lines: { lineId: string; history: ChangeRecord[] }[];
};

export type OrderVoucherRow = {
  id: string;
  lineId: string;
  code: string;
  state: "draft" | "posted" | "cancel";
  account: string;
  amount: number;
  allocatedAmount: number;
  lineCount: number;
  createdBy: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OrderWorkspaceBody = {
  order: OrderView;
  vouchers: OrderVoucherRow[];
  unallocatedReceipts: {
    id: string;
    code: string;
    account: string;
    amount: number;
    unallocatedAmount: number;
    note: string | null;
    createdAt: string;
  }[];
  printTools: {
    id: string;
    code: string;
    product: string;
    partnerId: string | null;
    location: string;
  }[];
  nextStep: string;
  permissions: {
    employeeId: string;
    canRecordReceipt: boolean;
    canApproveReceipt: boolean;
    canUnlinkAllocation: boolean;
    canAllocateAdvance: boolean;
    canSelectRoute: boolean;
    canToggleInvoiced: boolean;
    canConfirm: boolean;
    canCreateToolCharge: boolean;
    canApproveToolCharge: boolean;
  };
};

export type ActionReply = {
  error?: string;
  order?: OrderView | null;
  quotation?: QuotationView | null;
  orderId?: string;
  orderCode?: string;
  children?: { kind: string; id: string | null; code: string | null }[];
};
