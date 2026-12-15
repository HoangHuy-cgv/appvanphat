import { labelFor } from "../../../labels/index.ts";
import { formatGroupedInput, type CsvColumn } from "../../platform/public.ts";
import type {
  DeliveryCandidate,
  DeliveryCandidateLine,
  DeliveryNoteLine,
  DeliveryNoteView,
  ScrapSaleView,
  StockBalanceRow,
} from "./shapes.ts";

function quantities(values: readonly string[]): string {
  if (values.length === 1) return values[0] ?? "";
  const total = values.reduce((sum, value) => sum + Number(value), 0);
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 }).format(
    total,
  );
}

export function lineProducts(lines: readonly DeliveryCandidateLine[]): string {
  return [...new Set(lines.map((line) => line.productName))].join(" · ");
}

export function noteProductsSummary(
  lines: readonly DeliveryNoteLine[],
): string {
  return lines
    .map(
      (line) =>
        `${line.productName} (${formatGroupedInput(line.quantity, true)} ${labelFor("unit", line.unit)})`,
    )
    .join(" · ");
}

export const deliveryCandidatesCsvColumns: CsvColumn<DeliveryCandidate>[] = [
  {
    header: labelFor("field", "order_code"),
    value: (entry) => entry.orderCode,
  },
  {
    header: labelFor("entity", "customer"),
    value: (entry) => entry.customerName,
  },
  {
    header: labelFor("field", "payment_mode"),
    value: (entry) => labelFor("payment_mode", entry.paymentMode),
  },
  {
    header: labelFor("entity", "product"),
    value: (entry) => lineProducts(entry.lines),
  },
  {
    header: labelFor("field", "quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.ordered)),
  },
  {
    header: labelFor("field", "produced_quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.produced)),
  },
  {
    header: labelFor("field", "delivered_quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.delivered)),
  },
  {
    header: labelFor("field", "deliverable_quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.deliverable)),
  },
  {
    header: labelFor("field", "status"),
    value: (entry) =>
      entry.blocked === null
        ? labelFor("delivery_block", "ready")
        : labelFor("delivery_block", entry.blocked),
  },
];

export const deliveryNotesCsvColumns: CsvColumn<DeliveryNoteView>[] = [
  {
    header: labelFor("field", "delivery_code"),
    value: (entry) => entry.code,
  },
  {
    header: labelFor("field", "order_code"),
    value: (entry) => entry.orderCode,
  },
  {
    header: labelFor("entity", "customer"),
    value: (entry) => entry.customerName,
  },
  {
    header: labelFor("entity", "product"),
    value: (entry) => noteProductsSummary(entry.lines),
  },
  {
    header: labelFor("field", "status"),
    value: (entry) => labelFor("delivery_state", entry.state),
  },
  {
    header: labelFor("field", "created_date"),
    value: (entry) => entry.createdAt.slice(0, 10),
  },
  {
    header: labelFor("field", "proof_photo"),
    value: (entry) => (entry.photoKey === null ? null : entry.photoKey),
  },
];

export const stockBalanceCsvColumns: CsvColumn<StockBalanceRow>[] = [
  {
    header: labelFor("field", "stock_item"),
    value: (row) => row.name,
  },
  {
    header: labelFor("field", "unit"),
    value: (row) => labelFor("unit", row.unit),
  },
  {
    header: labelFor("field", "opening_quantity"),
    value: (row) => row.openingQuantity,
  },
  {
    header: labelFor("field", "in_quantity"),
    value: (row) => row.inQuantity,
  },
  {
    header: labelFor("field", "out_quantity"),
    value: (row) => row.outQuantity,
  },
  {
    header: labelFor("field", "closing_quantity"),
    value: (row) => row.closingQuantity,
  },
  {
    header: labelFor("field", "incoming_quantity"),
    value: (row) => row.incomingQuantity,
  },
  {
    header: labelFor("field", "unit_price"),
    value: (row) => row.unitPrice,
  },
  {
    header: labelFor("field", "closing_value"),
    value: (row) => row.closingValue,
  },
  {
    header: labelFor("field", "status"),
    value: (row) => labelFor("stock_status", row.status),
  },
];

export const scrapSaleCsvColumns: CsvColumn<ScrapSaleView>[] = [
  {
    header: labelFor("field", "date"),
    value: (row) => row.createdAt.slice(0, 10),
  },
  {
    header: labelFor("field", "warehouse"),
    value: (row) => labelFor("accounting_unit", row.warehouse),
  },
  {
    header: labelFor("field", "stock_item"),
    value: (row) => row.materialName,
  },
  {
    header: labelFor("field", "quantity"),
    value: (row) => row.quantity,
  },
  { header: labelFor("field", "amount"), value: (row) => row.amount },
  {
    header: labelFor("field", "scrap_stock_code"),
    value: (row) => row.stockCode,
  },
  {
    header: labelFor("field", "scrap_voucher_code"),
    value: (row) => row.voucherCode,
  },
  {
    header: labelFor("field", "status"),
    value: (row) => labelFor("cash_voucher_state", row.state),
  },
];
