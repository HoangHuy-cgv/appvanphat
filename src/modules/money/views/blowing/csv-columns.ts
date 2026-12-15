import { labelFor } from "../../../../labels/index.ts";
import type { CsvColumn } from "../../../platform/public.ts";
import type { FilmSaleView, FilmTradeView } from "../../../cash/public.ts";
import type { BlowingOutputView } from "../../../inventory/public.ts";

export type BlowingDocumentRow =
  | { kind: "output"; row: BlowingOutputView }
  | { kind: "sale"; row: FilmSaleView }
  | { kind: "trade"; row: FilmTradeView };

export const blowingDocumentsCsvColumns: CsvColumn<BlowingDocumentRow>[] = [
  {
    header: labelFor("field", "date"),
    value: (entry) => entry.row.createdAt.slice(0, 10),
  },
  {
    header: labelFor("field", "document"),
    value: (entry) => entry.row.code,
  },
  {
    header: "Nội dung",
    value: (entry) => {
      if (entry.kind === "output") {
        return `${entry.row.materialName}${entry.row.note === null ? "" : ` · ${entry.row.note}`}`;
      }
      if (entry.kind === "trade") {
        const partner =
          entry.row.partnerName === null ? "" : ` · ${entry.row.partnerName}`;
        return `${labelFor("film_purchase_seller", entry.row.seller)}${partner} · ${entry.row.materialName}`;
      }
      return `${labelFor("field", "film_seller")}: ${labelFor("film_sale_buyer", entry.row.seller ?? entry.row.buyer)} · ${entry.row.materialName} · Khách hàng: ${entry.row.customerName ?? entry.row.partnerName ?? "Vạn Phát (nội bộ)"}`;
    },
  },
  {
    header: labelFor("field", "quantity"),
    value: (entry) => entry.row.quantity,
  },
  {
    header: labelFor("field", "status"),
    value: (entry) =>
      entry.kind === "output"
        ? "Sản lượng"
        : entry.kind === "trade"
          ? labelFor("action", "record_film_purchase")
          : labelFor("action", "create_film_sale"),
  },
  {
    header: labelFor("field", "unit_price"),
    value: (entry) => (entry.kind === "output" ? null : entry.row.unitPrice),
  },
  {
    header: labelFor("field", "vat_amount"),
    value: (entry) => (entry.kind === "output" ? null : entry.row.vat),
  },
  {
    header: labelFor("field", "amount"),
    value: (entry) => (entry.kind === "output" ? null : entry.row.total),
  },
  {
    header: labelFor("invoice", "invoice_number"),
    value: (entry) => (entry.kind === "sale" ? entry.row.invoiceNumber : null),
  },
];
