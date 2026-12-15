import { labelFor } from "../../../labels/index.ts";
import { externalName } from "../../catalog/public.ts";
import {
  CatalogTable,
  ExportCsvButton,
  formatTableMoney,
  Pagination,
  SmartDate,
  useTablePage,
  type CsvColumn,
} from "../../platform/public.ts";
import { formatNumber, purchaseOrderTone } from "./format.ts";
import type { OrderQueueItem, OrderQueueNeed } from "./types.ts";

export function filterOrderQueue(
  items: OrderQueueItem[],
  query: string,
): OrderQueueItem[] {
  const normalized = query.trim().toLowerCase();
  return items.filter((item) => {
    if (!normalized) return true;
    if (item.kind === "need") {
      const matchCustomer = item.salesOrder.customer.name
        .toLowerCase()
        .includes(normalized);
      const matchLines = item.lines.some((l) =>
        l.name.toLowerCase().includes(normalized),
      );
      return matchCustomer || matchLines;
    }
    const matchSupplier = item.order.supplier.name
      .toLowerCase()
      .includes(normalized);
    const matchCustomer =
      item.order.customer?.name.toLowerCase().includes(normalized) ?? false;
    const matchLines = item.order.lines.some((l) =>
      l.name.toLowerCase().includes(normalized),
    );
    return matchSupplier || matchCustomer || matchLines;
  });
}

export const orderPurchaseCsvColumns: CsvColumn<OrderQueueItem>[] = [
  {
    header: labelFor("field", "date"),
    value: (item) => item.createdAt.slice(0, 10),
  },
  {
    header: labelFor("entity", "customer"),
    value: (item) =>
      item.kind === "need"
        ? externalName(
            item.salesOrder.customer.fullName,
            item.salesOrder.customer.name,
          )
        : item.order.customer === null
          ? null
          : externalName(
              item.order.customer.fullName,
              item.order.customer.name,
            ),
  },
  {
    header: labelFor("entity", "product"),
    value: (item) =>
      item.kind === "need"
        ? item.lines.map((line) => line.fullName ?? line.name).join(", ")
        : item.order.lines.map((line) => line.fullName ?? line.name).join(", "),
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
    value: (item) =>
      item.kind === "need"
        ? null
        : externalName(item.order.supplier.fullName, item.order.supplier.name),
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

export function OrderPurchaseExport({
  items,
  query,
}: {
  items: OrderQueueItem[];
  query: string;
}) {
  return (
    <ExportCsvButton
      testId="export-order-purchase-csv"
      filename="mua-theo-don.csv"
      rows={filterOrderQueue(items, query)}
      columns={orderPurchaseCsvColumns}
    />
  );
}

export function OrderPurchaseTab({
  items,
  query,
  onSelectOrder,
  onCreateFromNeed,
}: {
  items: OrderQueueItem[];
  query: string;
  onSelectOrder: (orderId: string) => void;
  onCreateFromNeed: (need: OrderQueueNeed) => void;
}) {
  const filtered = filterOrderQueue(items, query);

  const {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems,
  } = useTablePage(filtered.length, `order:${query}`);
  const visible = filtered.slice(start, start + pageSize);

  return (
    <section className="catalog-section">
      <CatalogTable
        testId="order-purchase-table"
        wrapRef={wrapRef}
        padY={padY}
        total={filtered.length}
        label={labelFor("entity", "purchase_order")}
        headers={[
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
          <th scope="col" key="supplier">
            {labelFor("entity", "supplier")}
          </th>,
          <th scope="col" key="amount" className="num">
            {labelFor("field", "amount")}
          </th>,
          <th scope="col" key="status" className="center">
            {labelFor("field", "status")}
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "9%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "24%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "11%" }} />
          </colgroup>
        }
      >
        {visible.map((item) => {
          if (item.kind === "need") {
            const totalQty = item.lines.reduce((acc, l) => acc + l.quantity, 0);
            const unit = item.lines[0]?.unit
              ? ` ${labelFor("unit", item.lines[0].unit)}`
              : "";
            const productNames = item.lines.map((l) => l.name).join(", ");
            const isMissingRoute = item.blockedBy === "missing_route";
            return (
              <tr
                key={`need-${item.salesOrder.id}`}
                className={isMissingRoute ? undefined : "catalog-table__row"}
                data-testid={`need-row-${item.salesOrder.id}`}
                onClick={
                  isMissingRoute ? undefined : () => onCreateFromNeed(item)
                }
              >
                <td className="cell-muted">
                  <SmartDate at={item.createdAt} />
                </td>
                <td
                  className="cell-primary"
                  title={item.salesOrder.customer.name}
                >
                  {item.salesOrder.customer.name}
                </td>
                <td title={productNames}>{productNames}</td>
                <td className="num">
                  {formatNumber(totalQty)}
                  {unit}
                </td>
                <td>
                  <span className="cell-faint">—</span>
                </td>
                <td className="num">
                  <span className="cell-faint">—</span>
                </td>
                <td className="center">
                  {isMissingRoute ? (
                    <span className="pill pill--warning">
                      {labelFor("error", "missing_route")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="button button--secondary table-action-btn"
                      data-testid="need-create-po-btn"
                      onClick={(event) => {
                        event.stopPropagation();
                        onCreateFromNeed(item);
                      }}
                    >
                      {labelFor("action", "create_purchase_order")}
                    </button>
                  )}
                </td>
              </tr>
            );
          }

          const order = item.order;
          const totalOrdered = order.lines.reduce(
            (acc, l) => acc + l.quantity,
            0,
          );
          const totalNetReceived = order.lines.reduce(
            (acc, l) => acc + l.netReceived,
            0,
          );
          const ratio =
            totalOrdered > 0
              ? Math.min(
                  100,
                  Math.round((totalNetReceived / totalOrdered) * 100),
                )
              : 0;
          const unit = order.lines[0]?.unit
            ? ` ${labelFor("unit", order.lines[0].unit)}`
            : "";
          const productNames = order.lines.map((l) => l.name).join(", ");

          return (
            <tr
              key={`po-${order.id}`}
              className="catalog-table__row"
              data-testid={`po-row-${order.id}`}
              onClick={() => onSelectOrder(order.id)}
            >
              <td className="cell-muted">
                <SmartDate at={order.createdAt} />
              </td>
              <td
                className="cell-primary"
                title={order.customer?.name || undefined}
              >
                {order.customer?.name ?? <span className="cell-faint">—</span>}
              </td>
              <td title={productNames}>{productNames}</td>
              <td className="num">
                <span
                  className="purchase-qty-inline"
                  title={`Đã nhận ${formatNumber(totalNetReceived)} / ${formatNumber(totalOrdered)}${unit}`}
                >
                  <span>
                    {formatNumber(totalOrdered)}
                    {unit}
                  </span>
                  <span className="inline-progress__bar">
                    <span
                      className={`inline-progress__fill${ratio >= 100 ? " inline-progress__fill--complete" : ""}`}
                      style={{ width: `${ratio}%` }}
                    />
                  </span>
                </span>
              </td>
              <td title={order.supplier.name}>{order.supplier.name}</td>
              <td className="num">
                {formatTableMoney(order.amount) ?? (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="center">
                <span
                  className={`pill pill--${purchaseOrderTone(order.state)}`}
                >
                  {labelFor("purchase_order_state", order.state)}
                </span>
              </td>
            </tr>
          );
        })}
      </CatalogTable>
      <Pagination
        testId="order-purchase-pagination"
        safePage={safePage}
        pageCount={pageCount}
        pageItems={pageItems}
        onPageChange={setPage}
      />
    </section>
  );
}
