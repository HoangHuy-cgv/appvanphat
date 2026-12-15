import { labelFor } from "../../../labels/index.ts";
import type { CsvColumn } from "../../platform/public.ts";
import type { OrderRowView } from "./frame.ts";

export const salesCsvColumns: CsvColumn<OrderRowView>[] = [
  {
    header: labelFor("field", "date"),
    value: (row) => row.createdAt.slice(0, 10),
  },
  { header: "Mã đơn", value: (row) => row.code },
  {
    header: labelFor("entity", "customer"),
    value: (row) => row.customerName,
  },
  {
    header: labelFor("entity", "product"),
    value: (row) => row.productNames,
  },
  {
    header: labelFor("entity", "brand"),
    value: (row) => row.brandDisplay,
  },
  {
    header: labelFor("field", "quantity"),
    value: (row) => row.quantityLabel,
  },
  {
    header: labelFor("field", "status"),
    value: (row) => row.faceLabel,
  },
  {
    header: labelFor("money", "goods_amount"),
    value: (row) => row.amountToCollectValue,
  },
  {
    header: labelFor("money", "order_paid"),
    value: (row) => row.orderPaidValue,
  },
  {
    header: labelFor("invoice", "invoice_number"),
    value: (row) => row.invoiceNumber,
  },
];
