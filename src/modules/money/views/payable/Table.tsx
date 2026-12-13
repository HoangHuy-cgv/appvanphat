import {
  CatalogTable,
  ExportCsvButton,
  Pagination,
  SmartDate,
  formatTableMoney,
  useTablePage,
  type CsvColumn,
} from "../../../platform/public.ts";
import type { PayableDocument, PayablePartner } from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import { InvoiceNumberCell } from "../InvoiceNumberCell.tsx";
import { supplierKindLabel } from "../labels.ts";

function partnerInvoiceSummary(docs: readonly PayableDocument[]): {
  label: string;
  tone: "success" | "muted" | "none";
} {
  const invoiceable = docs.filter((doc) => doc.referenceType !== "print_job");
  if (invoiceable.length === 0) return { label: "—", tone: "none" };
  const invoicedCount = invoiceable.filter((doc) => doc.invoiced).length;
  if (invoicedCount === invoiceable.length) {
    return { label: labelFor("invoice", "all_received"), tone: "success" };
  }
  const missing = invoiceable.length - invoicedCount;
  return {
    label: `${labelFor("invoice", "not_received")} (${missing})`,
    tone: "muted",
  };
}

type PayableExportRow = {
  partner: PayablePartner;
  document: PayableDocument | null;
};

function payableExportRows(
  partners: readonly PayablePartner[],
): PayableExportRow[] {
  const rows: PayableExportRow[] = [];
  for (const partner of partners) {
    if (partner.documents.length === 0) rows.push({ partner, document: null });
    else
      for (const document of partner.documents)
        rows.push({ partner, document });
  }
  return rows;
}

export function PayableExport({
  partners,
}: {
  partners: readonly PayablePartner[];
}) {
  return (
    <ExportCsvButton
      testId="export-payable-csv"
      filename="phai-tra.csv"
      rows={payableExportRows(partners)}
      columns={
        [
          { header: "Đối tác", value: (row) => row.partner.name },
          {
            header: "Loại NCC",
            value: (row) => supplierKindLabel(row.partner.supplierKind),
          },
          {
            header: "Đơn mua",
            value: (row) =>
              row.document === null ? null : row.document.summary,
          },
          {
            header: "Tổng phát sinh",
            value: (row) =>
              row.document === null
                ? row.partner.totalBilled
                : row.document.amount,
          },
          {
            header: labelFor("money", "paid_amount"),
            value: (row) =>
              row.document === null ? row.partner.totalPaid : row.document.paid,
          },
          {
            header: labelFor("money", "payable"),
            value: (row) =>
              row.document === null
                ? row.partner.payable
                : row.document.payable,
          },
          {
            header: labelFor("invoice", "invoice_number"),
            value: (row) => row.document?.invoiceNumber ?? null,
          },
        ] satisfies CsvColumn<PayableExportRow>[]
      }
    />
  );
}

export function PayableTable({
  partners,
  query,
  openPartnerId,
  togglingDocId,
  onToggle,
  onToggleInvoice,
}: {
  partners: readonly PayablePartner[];
  query: string;
  openPartnerId: string | null;
  togglingDocId?: string | null;
  onToggle: (partnerId: string | null) => void;
  onToggleInvoice: (
    documentId: string,
    referenceType: PayableDocument["referenceType"],
    invoiced: boolean,
    invoiceNumber?: string | null | undefined,
  ) => void;
}) {
  const page = useTablePage(partners.length, query);
  const visible = partners.slice(page.start, page.start + page.pageSize);
  return (
    <section
      className="catalog-section money-sheet"
      data-testid="money-payable"
    >
      <CatalogTable
        testId="money-payable-table"
        wrapRef={page.wrapRef}
        wrapClassName={
          openPartnerId !== null ? "catalog-table-wrap--expanded" : undefined
        }
        padY={page.padY}
        total={partners.length}
        headers={[
          <th scope="col" key="partner">
            Đối tượng / Đơn mua
          </th>,
          <th scope="col" key="supplier">
            Loại NCC / Giao hàng
          </th>,
          <th scope="col" key="billed" className="num">
            Tổng phát sinh
          </th>,
          <th scope="col" key="paid" className="num">
            {labelFor("money", "paid_amount")}
          </th>,
          <th scope="col" key="payable" className="num">
            {labelFor("money", "payable")}
          </th>,
          <th scope="col" key="invoice" className="center">
            Hóa đơn
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "33%" }} />
            <col style={{ width: "17%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "15%" }} />
          </colgroup>
        }
      >
        {visible.flatMap((partner) => {
          const open = partner.partnerId === openPartnerId;
          const invoiceSummary = partnerInvoiceSummary(partner.documents);
          const partnerPayableText = formatTableMoney(partner.payable);
          const parentRow = (
            <tr
              key={partner.partnerId}
              className="catalog-table__row"
              data-testid="money-payable-partner"
              aria-expanded={open}
              onClick={() => onToggle(open ? null : partner.partnerId)}
            >
              <td className="cell-primary" title={partner.name}>
                <span className="tree-caret" aria-hidden="true">
                  {open ? "▾" : "▸"}
                </span>
                {partner.name}
              </td>
              <td>{supplierKindLabel(partner.supplierKind)}</td>
              <td className="num">
                {formatTableMoney(partner.totalBilled) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {formatTableMoney(partner.totalPaid) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {partnerPayableText !== null ? (
                  <span className="tone-danger">{partnerPayableText}</span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="center">
                {invoiceSummary.tone === "success" ? (
                  <span className="tone-success">{invoiceSummary.label}</span>
                ) : invoiceSummary.tone === "muted" ? (
                  <span className="cell-muted">{invoiceSummary.label}</span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
            </tr>
          );
          if (!open) return [parentRow];
          const childRows = partner.documents.map((doc) => {
            const billedText = formatTableMoney(doc.amount);
            const payableText = formatTableMoney(doc.payable);
            return (
              <tr
                key={doc.id}
                className="catalog-table__child"
                data-detail="true"
                data-testid="money-payable-doc"
              >
                <td title={doc.summary}>
                  <span className="child-branch" aria-hidden="true">
                    ↳
                  </span>
                  <span className="child-date">
                    {<SmartDate at={doc.createdAt} />}
                  </span>
                  {doc.summary}
                </td>
                <td>
                  <span
                    className={doc.received ? "tone-success" : "cell-muted"}
                  >
                    {doc.received
                      ? labelFor("sales_order_state", "full")
                      : labelFor("sales_order_state", "not_full")}
                  </span>
                </td>
                <td className="num">
                  {billedText !== null ? (
                    <span className="cell-muted">{billedText}</span>
                  ) : (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="num">
                  {formatTableMoney(doc.paid) ?? (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="num">
                  {payableText !== null ? (
                    <span className="tone-danger">{payableText}</span>
                  ) : (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="center invoice-td">
                  {doc.referenceType === "print_job" ? (
                    <span className="cell-faint">—</span>
                  ) : (
                    <InvoiceNumberCell
                      id={doc.id}
                      invoiced={doc.invoiced}
                      invoiceNumber={doc.invoiceNumber}
                      emptyLabel="Nhập hóa đơn"
                      testIdPrefix="payable-invoice"
                      disabled={togglingDocId === doc.id}
                      onSave={(invoiced, invoiceNumber) =>
                        onToggleInvoice(
                          doc.id,
                          doc.referenceType,
                          invoiced,
                          invoiceNumber,
                        )
                      }
                    />
                  )}
                </td>
              </tr>
            );
          });
          return [parentRow, ...childRows];
        })}
      </CatalogTable>
      <Pagination
        safePage={page.safePage}
        pageCount={page.pageCount}
        pageItems={page.pageItems}
        onPageChange={page.setPage}
        testId="money-payable-pagination"
      />
    </section>
  );
}
