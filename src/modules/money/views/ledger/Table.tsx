import {
  CatalogTable,
  ExportCsvButton,
  Pagination,
  SmartDate,
  formatTableMoney,
  useTablePage,
  type CsvColumn,
  pillClassName,
} from "../../../platform/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import type { LedgerRow, TimeSpan } from "../../../cash/public.ts";
import {
  accountLabel,
  categoryLabel,
  ledgerSubject,
  ledgerSubjectExternal,
  stateLabel,
} from "../labels.ts";

export const ledgerCsvColumns: CsvColumn<LedgerRow>[] = [
  {
    header: labelFor("field", "date"),
    value: (row) => row.createdAt.slice(0, 10),
  },
  {
    header: "Đối tượng / Nội dung",
    value: (row) => ledgerSubjectExternal(row),
  },
  {
    header: labelFor("field", "cash_category"),
    value: (row) => categoryLabel(row.category, row.kind),
  },
  {
    header: labelFor("cash_kind", "receive"),
    value: (row) => (row.kind === "receive" ? row.amount : null),
  },
  {
    header: labelFor("cash_kind", "pay"),
    value: (row) => (row.kind === "pay" ? row.amount : null),
  },
  {
    header: labelFor("field", "account"),
    value: (row) => accountLabel(row.account),
  },
  {
    header: labelFor("field", "status"),
    value: (row) => stateLabel(row.state),
  },
];

export function LedgerExport({ rows }: { rows: readonly LedgerRow[] }) {
  return (
    <ExportCsvButton
      testId="export-ledger-csv"
      filename="so-quy.csv"
      rows={rows}
      columns={ledgerCsvColumns}
    />
  );
}

export function LedgerTable({
  rows,
  query,
  span = "all",
  onOpen,
}: {
  rows: readonly LedgerRow[];
  query: string;
  span?: TimeSpan;
  onOpen: (voucherId: string) => void;
}) {
  const page = useTablePage(rows.length, `${span}:${query}`);
  const visible = rows.slice(page.start, page.start + page.pageSize);
  return (
    <section className="catalog-section money-sheet" data-testid="money-ledger">
      <CatalogTable
        testId="money-ledger-table"
        wrapRef={page.wrapRef}
        padY={page.padY}
        total={rows.length}
        headers={[
          <th scope="col" key="date">
            {labelFor("field", "date")}
          </th>,
          <th scope="col" key="subject">
            Đối tượng / Nội dung
          </th>,
          <th scope="col" key="cash-category">
            {labelFor("field", "cash_category")}
          </th>,
          <th scope="col" key="receive" className="num">
            {labelFor("cash_kind", "receive")}
          </th>,
          <th scope="col" key="pay" className="num">
            {labelFor("cash_kind", "pay")}
          </th>,
          <th scope="col" key="account">
            {labelFor("field", "account")}
          </th>,
          <th scope="col" key="status" className="center">
            {labelFor("field", "status")}
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "8%" }} />
            <col style={{ width: "31%" }} />
            <col style={{ width: "15%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "10%" }} />
          </colgroup>
        }
      >
        {visible.map((row) => {
          const subject = ledgerSubject(row);
          const category = categoryLabel(row.category, row.kind);
          const receiveText =
            row.kind === "receive" ? formatTableMoney(row.amount) : null;
          const payText =
            row.kind === "pay" ? formatTableMoney(row.amount) : null;
          return (
            <tr
              key={row.id}
              className="catalog-table__row"
              data-testid="money-ledger-row"
              onClick={() => onOpen(row.id)}
            >
              <td className="cell-muted">
                <SmartDate at={row.createdAt} />
              </td>
              <td
                className={subject ? "cell-primary" : undefined}
                title={subject || undefined}
              >
                {subject || <span className="cell-faint">—</span>}
              </td>
              <td title={category}>{category}</td>
              <td className="num">
                {receiveText !== null ? (
                  <span className="tone-primary">{receiveText}</span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {payText !== null ? (
                  <span className="tone-danger">{payText}</span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td>{accountLabel(row.account)}</td>
              <td className="center">
                <span className={pillClassName(row.state)}>
                  {stateLabel(row.state)}
                </span>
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
        testId="money-ledger-pagination"
      />
    </section>
  );
}
