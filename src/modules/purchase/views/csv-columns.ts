import { labelFor } from "../../../labels/index.ts";
import type { CsvColumn } from "../../platform/public.ts";
import type {
  OrderQueueItem,
  PurchaseOrderView,
  SilkQueueItem,
} from "./types.ts";

export const orderPurchaseCsvColumns: CsvColumn<OrderQueueItem>[] = [
  {
    header: labelFor("field", "date"),
    value: (item) => item.createdAt.slice(0, 10),
  },
  {
    header: labelFor("entity", "customer"),
    value: (item) =>
      item.kind === "need"
        ? item.salesOrder.customer.name
        : (item.order.customer?.name ?? null),
  },
  {
    header: labelFor("entity", "product"),
    value: (item) =>
      item.kind === "need"
        ? item.lines.map((line) => line.name).join(", ")
        : item.order.lines.map((line) => line.name).join(", "),
  },
  {
    header: labelFor("field", "quantity"),
    value: (item) =>
      item.kind === "need"
        ? item.lines.reduce((sum, line) => sum + line.quantity, 0)
        : item.order.lines.reduce((sum, line) => sum + line.quantity, 0),
  },
  {
    header: labelFor("entity", "supplier"),
    value: (item) => (item.kind === "need" ? null : item.order.supplier.name),
  },
  {
    header: labelFor("field", "amount"),
    value: (item) => (item.kind === "need" ? null : item.order.amount),
  },
  {
    header: labelFor("field", "status"),
    value: (item) =>
      item.kind === "need"
        ? item.blockedBy === "missing_route"
          ? labelFor("error", "missing_route")
          : labelFor("action", "create_purchase_order")
        : labelFor("purchase_order_state", item.order.state),
  },
];

export const stockPurchaseCsvColumns: CsvColumn<PurchaseOrderView>[] = [
  {
    header: labelFor("field", "date"),
    value: (order) => order.createdAt.slice(0, 10),
  },
  {
    header: labelFor("entity", "material"),
    value: (order) => order.lines.map((line) => line.name).join(", "),
  },
  {
    header: labelFor("field", "quantity"),
    value: (order) => order.lines.reduce((sum, line) => sum + line.quantity, 0),
  },
  {
    header: labelFor("entity", "supplier"),
    value: (order) => order.supplier.name,
  },
  {
    header: labelFor("field", "amount"),
    value: (order) => order.amount,
  },
  {
    header: labelFor("accounting_unit", "unit"),
    value: (order) =>
      order.unit === "blowing_machine"
        ? labelFor("accounting_unit", "blowing_machine")
        : labelFor("accounting_unit", "van_phat"),
  },
  {
    header: labelFor("field", "status"),
    value: (order) => labelFor("purchase_order_state", order.state),
  },
];

export const silkPurchaseCsvColumns: CsvColumn<SilkQueueItem>[] = [
  {
    header: labelFor("field", "date"),
    value: (item) => item.createdAt.slice(0, 10),
  },
  {
    header: labelFor("entity", "customer"),
    value: (item) => {
      if (item.kind === "order_line") return item.salesOrder.customer.name;
      const first = item.printJob.lines[0];
      return first?.customer?.name ?? item.printJob.supplier.name;
    },
  },
  {
    header: labelFor("entity", "product"),
    value: (item) =>
      item.kind === "order_line"
        ? item.productName
        : item.printJob.lines.map((line) => line.name).join(", "),
  },
  {
    header: labelFor("field", "quantity"),
    value: (item) =>
      item.kind === "order_line"
        ? item.quantity
        : item.printJob.lines.reduce((sum, line) => sum + line.sent, 0),
  },
  {
    header: labelFor("field", "unit_price"),
    value: (item) =>
      item.kind === "order_line"
        ? item.unitPrice
        : (item.printJob.lines[0]?.unitPrice ?? null),
  },
  {
    header: labelFor("money", "line_amount"),
    value: (item) =>
      item.kind === "order_line" ? item.lineAmount : item.printJob.amount,
  },
  {
    header: labelFor("field", "status"),
    value: (item) =>
      item.kind === "order_line"
        ? null
        : labelFor("print_job_state", item.printJob.state),
  },
];
