import {
  CatalogTable,
  ExportCsvButton,
  Pagination,
  SmartDate,
  formatTableMoney,
  useTablePage,
  type CsvColumn,
} from "../../../platform/public.ts";
import type {
  ReceivableLine,
  ReceivableOrder,
  ReceivablePartner,
  TimeSpan,
} from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import { InvoiceNumberCell } from "../InvoiceNumberCell.tsx";
import { paymentModeLabel } from "../labels.ts";

type Group = { partner: ReceivablePartner; orders: ReceivableOrder[] };

function groupsOf(lines: readonly ReceivableLine[]): Group[] {
  const groups: Group[] = [];
  for (const line of lines) {
    if (line.level === "partner") {
      groups.push({ partner: line.partner, orders: [] });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last !== undefined && last.partner.partnerId === line.partnerId) {
      last.orders.push(line.order);
    }
  }
  return groups;
}

function partnerInvoiceSummary(orders: readonly ReceivableOrder[]): {
  label: string;
  tone: "success" | "muted" | "none";
} {
  if (orders.length === 0) return { label: "—", tone: "none" };
  const invoicedCount = orders.filter((order) => order.invoiced).length;
  if (invoicedCount === orders.length) {
    return { label: labelFor("invoice", "all_issued"), tone: "success" };
  }
  const missing = orders.length - invoicedCount;
  return {
    label: `${labelFor("invoice", "not_issued")} (${missing})`,
    tone: "muted",
  };
}

type ReceivableExportRow = {
  partner: ReceivablePartner;
  order: ReceivableOrder | null;
};

function receivableExportRows(
  lines: readonly ReceivableLine[],
): ReceivableExportRow[] {
  const rows: ReceivableExportRow[] = [];
  for (const group of groupsOf(lines)) {
    if (group.orders.length === 0)
      rows.push({ partner: group.partner, order: null });
    else
      for (const order of group.orders)
        rows.push({ partner: group.partner, order });
  }
  return rows;
}

export function ReceivableExport({
  lines,
}: {
  lines: readonly ReceivableLine[];
}) {
  return (
    <ExportCsvButton
      testId="export-receivable-csv"
      filename="phai-thu.csv"
      rows={receivableExportRows(lines)}
      columns={
        [
          { header: "Đối tác", value: (row) => row.partner.name },
          {
            header: "Chính sách",
            value: (row) => paymentModeLabel(row.partner.paymentMode),
          },
          {
            header: "Đơn hàng",
            value: (row) => (row.order === null ? null : row.order.summary),
          },
          {
            header: "Tổng phát sinh",
            value: (row) =>
              row.order === null
                ? row.partner.totalBilled
                : row.order.amountToCollect,
          },
          {
            header: labelFor("money", "order_paid"),
            value: (row) =>
              row.order === null ? row.partner.totalPaid : row.order.paid,
          },
          {
            header: labelFor("money", "order_receivable"),
            value: (row) =>
              row.order === null
                ? row.partner.receivable
                : row.order.receivable,
          },
          {
            header: labelFor("invoice", "invoice_number"),
            value: (row) => row.order?.invoiceNumber ?? null,
          },
        ] satisfies CsvColumn<ReceivableExportRow>[]
      }
    />
  );
}

export function ReceivableTable({
  lines,
  query,
  span = "all",
  openPartnerId,
  togglingOrderId,
  printingPartnerId = null,
  onToggle,
  onToggleInvoice,
  onPrintStatement,
}: {
  lines: readonly ReceivableLine[];
  query: string;
  span?: TimeSpan;
  openPartnerId: string | null;
  togglingOrderId?: string | null;
  printingPartnerId?: string | null;
  onToggle: (partnerId: string | null) => void;
  onToggleInvoice: (
    orderId: string,
    invoiced: boolean,
    invoiceNumber?: string | null | undefined,
  ) => void;
  onPrintStatement: (partnerId: string) => void;
}) {
  const groups = groupsOf(lines);
  const page = useTablePage(groups.length, `${span}:${query}`);
  const visible = groups.slice(page.start, page.start + page.pageSize);
  return (
    <section
      className="catalog-section money-sheet"
      data-testid="money-receivable"
    >
      <CatalogTable
        testId="money-receivable-table"
        wrapRef={page.wrapRef}
        wrapClassName={
          openPartnerId !== null ? "catalog-table-wrap--expanded" : undefined
        }
        padY={page.padY}
        total={groups.length}
        headers={[
          <th scope="col" key="partner">
            Đối tượng / Đơn hàng
          </th>,
          <th scope="col" key="policy">
            Chính sách / Giao hàng
          </th>,
          <th scope="col" key="billed" className="num">
            Tổng phát sinh
          </th>,
          <th scope="col" key="paid" className="num">
            {labelFor("money", "order_paid")}
          </th>,
          <th scope="col" key="receivable" className="num">
            {labelFor("money", "order_receivable")}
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
        {visible.flatMap((group) => {
          const partner = group.partner;
          const open = partner.partnerId === openPartnerId;
          const invoiceSummary = partnerInvoiceSummary(partner.orders);
          const partnerPaidText = formatTableMoney(partner.totalPaid);
          const partnerReceivableText = formatTableMoney(partner.receivable);
          const parentRow = (
            <tr
              key={partner.partnerId}
              className="catalog-table__row"
              data-partner={partner.partnerId}
              data-testid="money-receivable-partner"
              aria-expanded={open}
              onClick={() => onToggle(open ? null : partner.partnerId)}
            >
              <td className="cell-primary" title={partner.name}>
                <span className="tree-caret" aria-hidden="true">
                  {open ? "▾" : "▸"}
                </span>
                {partner.name}{" "}
                <button
                  type="button"
                  className="button button--ghost"
                  data-testid={`partner-statement-print-${partner.partnerId}`}
                  title={labelFor("action", "print_preview")}
                  aria-label={`${labelFor("action", "print")}: ${partner.name}`}
                  disabled={printingPartnerId === partner.partnerId}
                  onClick={(event) => {
                    event.stopPropagation();
                    onPrintStatement(partner.partnerId);
                  }}
                >
                  {labelFor("action", "print")}
                </button>
              </td>
              <td>{paymentModeLabel(partner.paymentMode)}</td>
              <td className="num">
                {formatTableMoney(partner.totalBilled) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {partnerPaidText !== null ? (
                  <span className="tone-success">{partnerPaidText}</span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {partnerReceivableText !== null ? (
                  <span className="tone-primary">{partnerReceivableText}</span>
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
          const childRows = partner.orders.map((order) => {
            const billedText = formatTableMoney(order.amountToCollect);
            const paidText = formatTableMoney(order.paid);
            const receivableText = formatTableMoney(order.receivable);
            return (
              <tr
                key={order.id}
                className="catalog-table__child"
                data-detail="true"
                data-testid="money-receivable-order"
              >
                <td title={order.summary}>
                  <span className="child-branch" aria-hidden="true">
                    ↳
                  </span>
                  <span className="child-date">
                    {<SmartDate at={order.createdAt} />} · {order.daysOwed} ngày
                  </span>
                  {order.summary}
                </td>
                <td>
                  <span
                    className={order.delivered ? "tone-success" : "cell-muted"}
                  >
                    {order.delivered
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
                  {paidText !== null ? (
                    <span className="tone-success">{paidText}</span>
                  ) : (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="num">
                  {receivableText !== null ? (
                    <span className="tone-primary">{receivableText}</span>
                  ) : (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="center invoice-td">
                  <InvoiceNumberCell
                    id={order.id}
                    invoiced={order.invoiced}
                    invoiceNumber={order.invoiceNumber}
                    emptyLabel="Nhập hóa đơn"
                    testIdPrefix="order-invoice"
                    disabled={togglingOrderId === order.id}
                    onSave={(invoiced, invoiceNumber) =>
                      onToggleInvoice(order.id, invoiced, invoiceNumber)
                    }
                  />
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
        testId="money-receivable-pagination"
      />
    </section>
  );
}
