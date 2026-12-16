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
import type { BlowingLine } from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import { accountLabel, categoryLabel, stateLabel } from "../labels.ts";

export function filterBlowingRows(
  rows: readonly BlowingLine[],
  query: string,
): BlowingLine[] {
  const normalized = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (normalized === "") return true;
    const note = (row.note ?? "").toLowerCase();
    const category = categoryLabel(row.category, row.kind).toLowerCase();
    const account = accountLabel(row.account).toLowerCase();
    return (
      note.includes(normalized) ||
      category.includes(normalized) ||
      account.includes(normalized)
    );
  });
}

export function BlowingExport({
  rows,
  query,
}: {
  rows: readonly BlowingLine[];
  query: string;
}) {
  return (
    <ExportCsvButton
      testId="export-blowing-csv"
      filename="so-quy-may-thoi.csv"
      rows={filterBlowingRows(rows, query)}
      columns={
        [
          {
            header: labelFor("field", "date"),
            value: (row) => row.createdAt.slice(0, 10),
          },
          { header: "Nội dung", value: (row) => row.note ?? null },
          {
            header: labelFor("field", "cash_category"),
            value: (row) => categoryLabel(row.category, row.kind),
          },
          {
            header: labelFor("cash_kind", "receive"),
            value: (row) =>
              row.kind === "receive" && row.amount > 0 ? row.amount : null,
          },
          {
            header: labelFor("cash_kind", "pay"),
            value: (row) =>
              row.kind === "pay" && row.amount > 0 ? row.amount : null,
          },
          {
            header: labelFor("field", "account"),
            value: (row) => accountLabel(row.account),
          },
          {
            header: labelFor("field", "status"),
            value: (row) => stateLabel(row.state),
          },
        ] satisfies CsvColumn<BlowingLine>[]
      }
    />
  );
}

export function BlowingTable({
  rows,
  query,
  month,
  statusFilter = null,
  onOpen,
}: {
  rows: readonly BlowingLine[];
  query: string;
  month: string;
  statusFilter?: "posted" | "unapproved" | null;
  onOpen: (voucherId: string) => void;
}) {
  const filtered = filterBlowingRows(rows, query);
  const page = useTablePage(
    filtered.length,
    `${month}:${statusFilter ?? "all"}:${query}`,
  );
  const visible = filtered.slice(page.start, page.start + page.pageSize);
  return (
    <section
      className="catalog-section money-sheet"
      data-testid="blowing-table-wrap"
    >
      <CatalogTable
        testId="blowing-table"
        wrapRef={page.wrapRef}
        padY={page.padY}
        total={filtered.length}
        headers={[
          <th scope="col" key="date">
            {labelFor("field", "date")}
          </th>,
          <th scope="col" key="note">
            Nội dung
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
          const category = categoryLabel(row.category, row.kind);
          const receiveText =
            row.kind === "receive" && row.amount > 0
              ? formatTableMoney(row.amount)
              : null;
          const payText =
            row.kind === "pay" && row.amount > 0
              ? formatTableMoney(row.amount)
              : null;
          return (
            <tr
              key={row.id}
              className="catalog-table__row"
              data-testid="blowing-row"
              onClick={() => onOpen(row.id)}
            >
              <td className="cell-muted">
                <SmartDate at={row.createdAt} />
              </td>
              <td
                className={row.note ? "cell-primary" : undefined}
                title={row.note ?? undefined}
              >
                {row.note || <span className="cell-faint">—</span>}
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
        testId="blowing-pagination"
      />
    </section>
  );
}
