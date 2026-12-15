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
import type { PurchaseOrderView, StockUnitFilter } from "./types.ts";

export function filterStockOrders(
  orders: PurchaseOrderView[],
  query: string,
  unitFilter: StockUnitFilter,
): PurchaseOrderView[] {
  const normalized = query.trim().toLowerCase();
  return orders
    .filter((order) => {
      if (unitFilter === "van_phat") return order.unit === "van_phat";
      if (unitFilter === "may_thoi") return order.unit === "blowing_machine";
      return true;
    })
    .filter((order) => {
      if (!normalized) return true;
      const matchSupplier = order.supplier.name
        .toLowerCase()
        .includes(normalized);
      const matchLines = order.lines.some((l) =>
        l.name.toLowerCase().includes(normalized),
      );
      return matchSupplier || matchLines;
    });
}

export const stockPurchaseCsvColumns: CsvColumn<PurchaseOrderView>[] = [
  {
    header: labelFor("field", "date"),
    value: (order) => order.createdAt.slice(0, 10),
  },
  {
    header: labelFor("entity", "material"),
    value: (order) =>
      order.lines.map((line) => line.fullName ?? line.name).join(", "),
  },
  {
    header: labelFor("field", "quantity"),
    value: (order) => order.lines.reduce((sum, line) => sum + line.quantity, 0),
  },
  {
    header: labelFor("entity", "supplier"),
    value: (order) =>
      externalName(order.supplier.fullName, order.supplier.name),
  },
  {
    header: labelFor("field", "amount"),
    value: (order) => order.amount,
  },
  {
    header: labelFor("accounting_unit", "unit"),
    value: (order) =>
      order.unit === "blowing_machine"
        ? labelFor("accounting_unit", "blowing_machine")
        : labelFor("accounting_unit", "van_phat"),
  },
  {
    header: labelFor("field", "status"),
    value: (order) => labelFor("purchase_order_state", order.state),
  },
];

export function StockPurchaseExport({
  orders,
  query,
  unitFilter,
}: {
  orders: PurchaseOrderView[];
  query: string;
  unitFilter: StockUnitFilter;
}) {
  return (
    <ExportCsvButton
      testId="export-stock-purchase-csv"
      filename="mua-vat-tu-kho.csv"
      rows={filterStockOrders(orders, query, unitFilter)}
      columns={stockPurchaseCsvColumns}
    />
  );
}

export function StockPurchaseTab({
  orders,
  query,
  unitFilter,
  onSelectOrder,
}: {
  orders: PurchaseOrderView[];
  query: string;
  unitFilter: StockUnitFilter;
  onSelectOrder: (orderId: string) => void;
}) {
  const filtered = filterStockOrders(orders, query, unitFilter);

  const {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems,
  } = useTablePage(filtered.length, `stock:${unitFilter}:${query}`);
  const visible = filtered.slice(start, start + pageSize);

  return (
    <section className="catalog-section">
      <CatalogTable
        testId="stock-purchase-table"
        wrapRef={wrapRef}
        padY={padY}
        total={filtered.length}
        label={labelFor("entity", "material")}
        headers={[
          <th scope="col" key="date">
            {labelFor("field", "date")}
          </th>,
          <th scope="col" key="material">
            {labelFor("entity", "material")}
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
          <th scope="col" key="unit" className="center">
            {labelFor("accounting_unit", "unit")}
          </th>,
          <th scope="col" key="status" className="center">
            {labelFor("field", "status")}
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "9%" }} />
            <col style={{ width: "28%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "11%" }} />
          </colgroup>
        }
      >
        {visible.map((order) => {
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
          const unit = order.lines[0]?.unit ?? "kg";
          const materialNames = order.lines.map((l) => l.name).join(", ");
          const unitLabel = labelFor("unit", unit);

          return (
            <tr
              key={`stock-order-${order.id}`}
              className="catalog-table__row"
              data-testid={`stock-order-row-${order.id}`}
              onClick={() => onSelectOrder(order.id)}
            >
              <td className="cell-muted">
                <SmartDate at={order.createdAt} />
              </td>
              <td className="cell-primary" title={materialNames}>
                {materialNames}
              </td>
              <td className="num">
                <span
                  className="purchase-qty-inline"
                  title={`Đã nhận ${formatNumber(totalNetReceived)} / ${formatNumber(totalOrdered)} ${unitLabel}`}
                >
                  <span>
                    {formatNumber(totalOrdered)} {unitLabel}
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
                {order.unit === "blowing_machine"
                  ? labelFor("accounting_unit", "blowing_machine")
                  : labelFor("accounting_unit", "van_phat")}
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
        testId="stock-purchase-pagination"
        safePage={safePage}
        pageCount={pageCount}
        pageItems={pageItems}
        onPageChange={setPage}
      />
    </section>
  );
}
