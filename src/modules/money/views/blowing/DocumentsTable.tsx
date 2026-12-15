import {
  CatalogTable,
  ExportCsvButton,
  formatQuantityNumber,
  Pagination,
  SmartDate,
  formatTableMoney,
  matchesQuery,
  useTablePage,
  type CsvColumn,
} from "../../../platform/public.ts";
import type { FilmSaleView, FilmTradeView } from "../../../cash/public.ts";
import type { BlowingOutputView } from "../../../inventory/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import { externalName } from "../../../catalog/public.ts";
import { InvoiceNumberCell } from "../InvoiceNumberCell.tsx";

export type BlowingDocumentRow =
  | { kind: "output"; row: BlowingOutputView }
  | { kind: "sale"; row: FilmSaleView }
  | { kind: "trade"; row: FilmTradeView };

type DocumentRow = BlowingDocumentRow;

export type BlowingDocTab = "all" | "output" | "sale" | "purchase";

function documentRows(
  outputs: readonly BlowingOutputView[],
  sales: readonly FilmSaleView[],
  trades: readonly FilmTradeView[],
  docTab: BlowingDocTab,
  query: string,
): DocumentRow[] {
  const rows: DocumentRow[] = [
    ...outputs.map((row) => ({ kind: "output" as const, row })),
    ...sales.map((row) => ({ kind: "sale" as const, row })),
    ...trades.map((row) => ({ kind: "trade" as const, row })),
  ].sort((left, right) =>
    right.row.createdAt.localeCompare(left.row.createdAt),
  );
  return rows.filter((entry) => {
    if (docTab === "output" && entry.kind !== "output") return false;
    if (docTab === "sale" && entry.kind !== "sale") return false;
    if (docTab === "purchase" && entry.kind !== "trade") return false;
    if (entry.kind === "output") {
      return matchesQuery(query, [
        entry.row.code,
        entry.row.materialName,
        entry.row.note,
      ]);
    }
    if (entry.kind === "sale") {
      return matchesQuery(query, [
        entry.row.code,
        entry.row.materialName,
        entry.row.partnerName,
        entry.row.customerName,
        entry.row.invoiceNumber,
        entry.row.note,
        labelFor("film_sale_buyer", entry.row.buyer),
      ]);
    }
    return matchesQuery(query, [
      entry.row.code,
      entry.row.materialName,
      entry.row.partnerName,
      entry.row.note,
      labelFor("film_purchase_seller", entry.row.seller),
    ]);
  });
}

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
        return `${externalName(entry.row.materialFullName, entry.row.materialName)}${entry.row.note === null ? "" : ` · ${entry.row.note}`}`;
      }
      if (entry.kind === "trade") {
        const partner =
          entry.row.partnerName === null
            ? ""
            : ` · ${externalName(entry.row.partnerFullName, entry.row.partnerName)}`;
        return `${labelFor("film_purchase_seller", entry.row.seller)}${partner} · ${externalName(entry.row.materialFullName, entry.row.materialName)}`;
      }
      const customer = externalName(
        entry.row.partnerFullName,
        entry.row.customerName ?? entry.row.partnerName,
      );
      return `${labelFor("field", "film_seller")}: ${labelFor("film_sale_buyer", entry.row.seller ?? entry.row.buyer)} · ${externalName(entry.row.materialFullName, entry.row.materialName)} · Khách hàng: ${customer === "" ? "Vạn Phát (nội bộ)" : customer}`;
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

export function BlowingDocumentsExport({
  outputs,
  sales,
  trades,
  docTab = "all",
  query,
}: {
  outputs: readonly BlowingOutputView[];
  sales: readonly FilmSaleView[];
  trades: readonly FilmTradeView[];
  docTab?: BlowingDocTab;
  query: string;
}) {
  return (
    <ExportCsvButton
      testId="export-blowing-documents-csv"
      filename="chung-tu-may-thoi.csv"
      rows={documentRows(outputs, sales, trades, docTab, query)}
      columns={blowingDocumentsCsvColumns}
    />
  );
}

export function BlowingDocumentsTable({
  outputs,
  sales,
  trades,
  month,
  docTab = "all",
  sellerFilter = null,
  query,
  togglingSaleId = null,
  onOpenSale,
  onOpenTrade,
  onToggleSaleInvoice,
}: {
  outputs: readonly BlowingOutputView[];
  sales: readonly FilmSaleView[];
  trades: readonly FilmTradeView[];
  month: string;
  docTab?: BlowingDocTab;
  sellerFilter?: "van_phat" | "tue_nhi" | null;
  query: string;
  togglingSaleId?: string | null;
  onOpenSale: (saleId: string) => void;
  onOpenTrade: (tradeId: string) => void;
  onToggleSaleInvoice: (
    saleId: string,
    invoiced: boolean,
    invoiceNumber?: string | null,
  ) => void;
}) {
  const filtered = documentRows(outputs, sales, trades, docTab, query);
  const page = useTablePage(
    filtered.length,
    `blowing-documents:${month}:${docTab}:${sellerFilter ?? "all"}:${query}`,
  );
  const visible = filtered.slice(page.start, page.start + page.pageSize);
  return (
    <section className="catalog-section" data-testid="blowing-documents-wrap">
      <CatalogTable
        testId="blowing-documents-table"
        wrapRef={page.wrapRef}
        padY={page.padY}
        total={filtered.length}
        headers={[
          <th scope="col" key="date">
            {labelFor("field", "date")}
          </th>,
          <th scope="col" key="document">
            {labelFor("field", "document")}
          </th>,
          <th scope="col" key="content">
            Nội dung
          </th>,
          <th scope="col" key="quantity" className="num">
            {labelFor("field", "quantity")}
          </th>,
          <th scope="col" key="kind" className="center">
            {labelFor("field", "status")}
          </th>,
          <th scope="col" key="price" className="num">
            {labelFor("field", "unit_price")}
          </th>,
          <th scope="col" key="vat" className="num">
            {labelFor("field", "vat_amount")}
          </th>,
          <th scope="col" key="total" className="num">
            {labelFor("field", "amount")}
          </th>,
          <th scope="col" key="invoice" className="center">
            Hóa đơn
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "8%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "24%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "11%" }} />
          </colgroup>
        }
      >
        {visible.map((entry) => {
          if (entry.kind === "output") {
            const row = entry.row;
            const description = `${row.materialName}${row.note === null ? "" : ` · ${row.note}`}`;
            return (
              <tr
                key={`output-${row.id}`}
                className="catalog-table__row"
                data-testid="blowing-output-row"
              >
                <td className="cell-muted">
                  <SmartDate at={row.createdAt} />
                </td>
                <td className="cell-primary">{row.code}</td>
                <td title={description}>{description}</td>
                <td className="num">{formatQuantityNumber(row.quantity)} kg</td>
                <td className="center">
                  <span className="pill pill--muted">Sản lượng</span>
                </td>
                <td className="num">
                  <span className="cell-faint">—</span>
                </td>
                <td className="num">
                  <span className="cell-faint">—</span>
                </td>
                <td className="num">
                  <span className="cell-faint">—</span>
                </td>
                <td className="center">
                  <span className="cell-faint">—</span>
                </td>
              </tr>
            );
          }
          if (entry.kind === "trade") {
            const row = entry.row;
            const canceled = row.state === "cancel";
            const description = `${labelFor("film_purchase_seller", row.seller)}${row.partnerName === null ? "" : ` · ${row.partnerName}`} · ${row.materialName}${row.note === null ? "" : ` · ${row.note}`}`;
            return (
              <tr
                key={`trade-${row.id}`}
                className="catalog-table__row"
                data-testid="film-purchase-row"
                data-trade-id={row.id}
                onClick={() => onOpenTrade(row.id)}
              >
                <td className="cell-muted">
                  <SmartDate at={row.createdAt} />
                </td>
                <td className="cell-primary">{row.code}</td>
                <td title={description}>{description}</td>
                <td className="num">{formatQuantityNumber(row.quantity)} kg</td>
                <td className="center">
                  <span
                    className={
                      canceled ? "pill pill--danger" : "pill pill--info"
                    }
                  >
                    {canceled
                      ? labelFor("cash_voucher_state", "cancel")
                      : labelFor("action", "record_film_purchase")}
                  </span>
                </td>
                <td className="num">
                  {formatTableMoney(row.unitPrice) ?? (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="num">
                  {formatTableMoney(row.vat) ?? (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="num">
                  {formatTableMoney(row.total) ?? (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="center">
                  <span className="cell-faint">—</span>
                </td>
              </tr>
            );
          }
          const row = entry.row;
          const canceled = row.state === "cancel";
          const description = `${labelFor("field", "film_seller")}: ${labelFor("film_sale_buyer", row.seller ?? row.buyer)} · ${row.materialName} · Khách hàng: ${row.customerName ?? row.partnerName ?? "Vạn Phát (nội bộ)"}${row.note === null ? "" : ` · ${row.note}`}`;
          return (
            <tr
              key={`sale-${row.id}`}
              className="catalog-table__row"
              data-testid="blowing-sale-row"
              data-sale-id={row.id}
              onClick={() => onOpenSale(row.id)}
            >
              <td className="cell-muted">
                <SmartDate at={row.createdAt} />
              </td>
              <td className="cell-primary">{row.code}</td>
              <td title={description}>{description}</td>
              <td className="num">{formatQuantityNumber(row.quantity)} kg</td>
              <td className="center">
                <span
                  className={
                    canceled ? "pill pill--danger" : "pill pill--success"
                  }
                >
                  {canceled
                    ? labelFor("cash_voucher_state", "cancel")
                    : labelFor("action", "create_film_sale")}
                </span>
              </td>
              <td className="num">
                {formatTableMoney(row.unitPrice) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {formatTableMoney(row.vat) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {formatTableMoney(row.total) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="center invoice-td">
                {canceled ? (
                  <span className="cell-faint">—</span>
                ) : (
                  <InvoiceNumberCell
                    id={row.id}
                    invoiced={row.invoiced}
                    invoiceNumber={row.invoiceNumber}
                    emptyLabel="Nhập hóa đơn"
                    testIdPrefix="film-sale-invoice"
                    disabled={togglingSaleId === row.id}
                    onSave={(invoiced, invoiceNumber) =>
                      onToggleSaleInvoice(row.id, invoiced, invoiceNumber)
                    }
                  />
                )}
              </td>
            </tr>
          );
        })}
      </CatalogTable>
      <Pagination
        safePage={page.safePage}
        pageCount={page.pageCount}
        pageItems={page.pageItems}
        onPageChange={page.setPage}
        testId="blowing-documents-pagination"
      />
    </section>
  );
}
