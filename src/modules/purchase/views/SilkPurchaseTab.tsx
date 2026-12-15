import { labelFor } from "../../../labels/index.ts";
import { externalName, hasBrandInName } from "../../catalog/public.ts";
import {
  CatalogTable,
  ExportCsvButton,
  formatTableMoney,
  Pagination,
  SmartDate,
  useTablePage,
  type CsvColumn,
} from "../../platform/public.ts";
import { formatNumber, printJobTone } from "./format.ts";
import type { SilkQueueItem, SilkQueueOrderLine } from "./types.ts";

export function filterSilkQueue(
  items: SilkQueueItem[],
  query: string,
): SilkQueueItem[] {
  const normalized = query.trim().toLowerCase();
  return items.filter((item) => {
    if (!normalized) return true;
    if (item.kind === "order_line") {
      const matchCustomer = item.salesOrder.customer.name
        .toLowerCase()
        .includes(normalized);
      const matchProduct = item.productName.toLowerCase().includes(normalized);
      return matchCustomer || matchProduct;
    }
    const matchSupplier = item.printJob.supplier.name
      .toLowerCase()
      .includes(normalized);
    const matchLines = item.printJob.lines.some((l) =>
      l.name.toLowerCase().includes(normalized),
    );
    return matchSupplier || matchLines;
  });
}

export const silkPurchaseCsvColumns: CsvColumn<SilkQueueItem>[] = [
  {
    header: labelFor("field", "date"),
    value: (item) => item.createdAt.slice(0, 10),
  },
  {
    header: labelFor("entity", "customer"),
    value: (item) => {
      if (item.kind === "order_line") {
        return externalName(
          item.salesOrder.customer.fullName,
          item.salesOrder.customer.name,
        );
      }
      const first = item.printJob.lines[0];
      return first?.customer
        ? externalName(first.customer.fullName, first.customer.name)
        : externalName(
            item.printJob.supplier.fullName,
            item.printJob.supplier.name,
          );
    },
  },
  {
    header: labelFor("entity", "product"),
    value: (item) =>
      item.kind === "order_line"
        ? externalName(item.productFullName, item.productName)
        : item.printJob.lines
            .map((line) => line.fullName ?? line.name)
            .join(", "),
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

export function SilkPurchaseExport({
  items,
  query,
}: {
  items: SilkQueueItem[];
  query: string;
}) {
  return (
    <ExportCsvButton
      testId="export-silk-purchase-csv"
      filename="gia-cong-in-lua.csv"
      rows={filterSilkQueue(items, query)}
      columns={silkPurchaseCsvColumns}
    />
  );
}

export function SilkPurchaseTab({
  items,
  query,
  selectedLineIds,
  onToggleLine,
  onSelectJob,
}: {
  items: SilkQueueItem[];
  query: string;
  selectedLineIds: Set<string>;
  onToggleLine: (line: SilkQueueOrderLine) => void;
  onSelectJob: (jobId: string) => void;
}) {
  const filtered = filterSilkQueue(items, query);

  const {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems,
  } = useTablePage(filtered.length, `silk:${query}`);
  const visible = filtered.slice(start, start + pageSize);

  return (
    <section className="catalog-section">
      <CatalogTable
        testId="silk-purchase-table"
        wrapRef={wrapRef}
        padY={padY}
        total={filtered.length}
        label={labelFor("print_type", "silk_screen")}
        headers={[
          <th scope="col" key="select" className="center">
            <span className="sr-only">Chọn</span>
          </th>,
          <th scope="col" key="date">
            {labelFor("field", "date")}
          </th>,
          <th scope="col" key="customer">
            {labelFor("entity", "customer")}
          </th>,
          <th scope="col" key="product">
            {labelFor("entity", "product")}
          </th>,
          <th scope="col" key="quantity" className="num">
            {labelFor("field", "quantity")}
          </th>,
          <th scope="col" key="unit-price" className="num">
            {labelFor("field", "unit_price")}
          </th>,
          <th scope="col" key="line-amount" className="num">
            {labelFor("money", "line_amount")}
          </th>,
          <th scope="col" key="status" className="center">
            {labelFor("field", "status")}
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "44px" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "16%" }} />
            <col style={{ width: "23%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "auto" }} />
          </colgroup>
        }
      >
        {visible.map((item) => {
          if (item.kind === "order_line") {
            const isSelected = selectedLineIds.has(item.salesOrderLineId);
            const showBrand =
              item.salesOrder.brand !== null &&
              item.salesOrder.brand.trim() !== "" &&
              !hasBrandInName(item.productName, item.salesOrder.brand);
            const productLabel = showBrand
              ? `${item.productName} · ${item.salesOrder.brand}`
              : item.productName;
            return (
              <tr
                key={`silk-line-${item.salesOrderLineId}`}
                className="catalog-table__row"
                data-testid={`silk-line-row-${item.salesOrderLineId}`}
                onClick={() => onToggleLine(item)}
              >
                <td className="center" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleLine(item)}
                    aria-label={`Chọn ${item.productName}`}
                  />
                </td>
                <td className="cell-muted">
                  <SmartDate at={item.createdAt} />
                </td>
                <td
                  className="cell-primary"
                  title={item.salesOrder.customer.name}
                >
                  {item.salesOrder.customer.name}
                </td>
                <td title={productLabel}>{productLabel}</td>
                <td className="num">
                  {formatNumber(item.quantity)} {labelFor("unit", item.unit)}
                </td>
                <td className="num">
                  {formatTableMoney(item.unitPrice) ?? (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="num">
                  {formatTableMoney(item.lineAmount) ?? (
                    <span className="cell-faint">—</span>
                  )}
                </td>
                <td className="center">
                  <span className="cell-faint">—</span>
                </td>
              </tr>
            );
          }

          const job = item.printJob;
          const totalSent = job.lines.reduce((acc, l) => acc + l.sent, 0);
          const totalReturned = job.lines.reduce(
            (acc, l) => acc + l.returned,
            0,
          );
          const customerName =
            job.lines[0]?.customer?.name ?? job.supplier.name;
          const unit = job.lines[0]?.unit ?? "piece";
          const productNames = job.lines
            .map((l) =>
              l.brand && !hasBrandInName(l.name, l.brand)
                ? `${l.name} · ${l.brand}`
                : l.name,
            )
            .join(", ");
          const unitLabel = labelFor("unit", unit);

          return (
            <tr
              key={`silk-job-${job.id}`}
              className="catalog-table__row"
              data-testid={`silk-job-row-${job.id}`}
              onClick={() => onSelectJob(job.id)}
            >
              <td className="center">
                <span className="cell-faint">—</span>
              </td>
              <td className="cell-muted">
                <SmartDate at={job.createdAt} />
              </td>
              <td className="cell-primary" title={customerName}>
                {customerName}
              </td>
              <td title={productNames}>{productNames}</td>
              <td className="num">
                {totalReturned > 0 ? (
                  <span
                    className="purchase-qty-inline"
                    title={`Đã trả ${formatNumber(totalReturned)} / ${formatNumber(totalSent)} ${unitLabel}`}
                  >
                    <span>
                      {formatNumber(totalSent)} {unitLabel}
                    </span>
                    <span className="inline-progress__bar">
                      <span
                        className={`inline-progress__fill${totalReturned >= totalSent ? " inline-progress__fill--complete" : ""}`}
                        style={{
                          width: `${Math.min(100, Math.round((totalReturned / Math.max(1, totalSent)) * 100))}%`,
                        }}
                      />
                    </span>
                  </span>
                ) : (
                  <>
                    {formatNumber(totalSent)} {unitLabel}
                  </>
                )}
              </td>
              <td className="num">
                {formatTableMoney(job.lines[0]?.unitPrice) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {formatTableMoney(job.amount) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="center">
                <span className={`pill pill--${printJobTone(job.state)}`}>
                  {labelFor("print_job_state", job.state)}
                </span>
              </td>
            </tr>
          );
        })}
      </CatalogTable>
      <Pagination
        testId="silk-purchase-pagination"
        safePage={safePage}
        pageCount={pageCount}
        pageItems={pageItems}
        onPageChange={setPage}
      />
    </section>
  );
}
