import { labelFor } from "../../../labels/index.ts";
import {
  CatalogTable,
  ExportCsvButton,
  formatTableMoney,
  Pagination,
  SmartDate,
  useIsMobile,
  useTablePage,
} from "../../platform/public.ts";
import {
  rankFilmStockForWidth,
  toQuantity,
  type AvailableFilmStock,
} from "../../supply/public.ts";
import { formatNumber, purchaseOrderTone } from "./format.ts";
import { orderPurchaseCsvColumns } from "./csv-columns.ts";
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
  availableFilmStock = [],
  onSelectOrder,
  onCreateFromNeed,
}: {
  items: OrderQueueItem[];
  query: string;
  availableFilmStock?: AvailableFilmStock[];
  onSelectOrder: (orderId: string) => void;
  onCreateFromNeed: (need: OrderQueueNeed) => void;
}) {
  const isMobile = useIsMobile();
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
            const needsFilm = item.lines.some(
              (l) =>
                l.kind === "printed_film" ||
                l.productGroup === "laminated_pouch" ||
                l.productGroup === "laminated_roll",
            );
            const targetWidthMm =
              item.lines.find(
                (l) => l.webWidthMm !== null && l.webWidthMm !== undefined,
              )?.webWidthMm ?? 0;
            const rankedFilm =
              needsFilm && availableFilmStock.length > 0
                ? rankFilmStockForWidth(availableFilmStock, targetWidthMm)
                : [];
            const offcutMatch =
              rankedFilm.find((r) => r.priority === "offcut") ??
              (targetWidthMm === 0
                ? rankedFilm.find((r) => r.isOffcut)
                : undefined);
            const widerMatch = rankedFilm.find(
              (r) => r.priority === "exact" || r.priority === "slit",
            );
            const filmHint = offcutMatch
              ? `Cuộn dư ${offcutMatch.widthMm ? `${offcutMatch.widthMm}mm · ` : ""}${formatNumber(toQuantity(offcutMatch.quantityMicros))} m`
              : widerMatch
                ? `${widerMatch.priority === "exact" ? "Đủ khổ" : "Có thể chia"} ${widerMatch.widthMm}mm · ${formatNumber(toQuantity(widerMatch.quantityMicros))} m`
                : null;
            return (
              <tr
                key={`need-${item.salesOrder.id}`}
                className={isMissingRoute ? undefined : "catalog-table__row"}
                data-testid={`need-row-${item.salesOrder.id}`}
                onClick={
                  isMissingRoute || isMobile
                    ? undefined
                    : () => onCreateFromNeed(item)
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
                <td title={productNames}>
                  <div>{productNames}</div>
                  {filmHint ? (
                    <div
                      className="purchase-need-film-hint"
                      data-testid={`need-film-hint-${item.salesOrder.id}`}
                    >
                      <span
                        className={`pill ${offcutMatch ? "pill--warning" : "pill--info"}`}
                      >
                        {offcutMatch ? "Cuộn dư" : "Tồn màng"}
                      </span>{" "}
                      <span>{filmHint}</span>
                    </div>
                  ) : null}
                </td>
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
                  ) : isMobile ? (
                    <span className="cell-faint">—</span>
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
                  title={`Đã nhận ${formatNumber(totalNetReceived)} / ${formatNumber(totalOrdered)}${unit}`}
                >
                  {formatNumber(totalOrdered)}
                  {unit}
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
