import type { StockUnit, StockWarehouse } from "../../supply/public.ts";
import type {
  InventoryPeriod,
  StockGroup,
  StockStatus,
} from "../model/inventory.ts";

export type StockBalanceRow = {
  id: string;
  warehouse: StockWarehouse;
  name: string;
  fullName?: string;
  group: StockGroup;
  unit: StockUnit;
  widthMm?: number | null;
  thicknessMic?: number | null;
  isOffcut?: boolean;
  active?: boolean;
  openingQuantity: number;
  inQuantity: number;
  outQuantity: number;
  closingQuantity: number;
  incomingQuantity: number;
  unitPrice: number | null;
  closingValue: number | null;
  status: StockStatus;
  minStock: number | null;
};

export type StockBalanceView = {
  period: InventoryPeriod;
  from: string | null;
  to: string;
  rows: StockBalanceRow[];
};

export type StockCardRow = {
  createdAt: string;
  move:
    | "receipt"
    | "issue"
    | "issue_return"
    | "scrap_in"
    | "delivery"
    | "supplier_return"
    | "adjustment"
    | "production_in"
    | "print_writeoff";
  referenceCode: string;
  note?: string;
  quantity: number;
  runningBalance: number;
};

export type StockCardView = {
  item: {
    id: string;
    name: string;
    unit: StockUnit;
    group: StockGroup;
    active: boolean;
  };
  warehouse: StockWarehouse;
  from: string | null;
  to: string | null;
  rows: StockCardRow[];
};

export type ScrapSaleView = {
  id: string;
  materialId: string;
  materialCode: string;
  materialName: string;
  materialFullName?: string | null;
  warehouse: StockWarehouse;
  quantity: number;
  amount: number;
  note: string | null;
  state: "posted" | "cancel";
  stockCode: string;
  voucherCode: string;
  createdAt: string;
  cancelReason: string | null;
};

export type {
  DeliveryBoard,
  DeliveryCandidate,
  DeliveryCandidateLine,
  DeliveryNoteLine,
  DeliveryNoteView,
} from "../../sales/public.ts";
