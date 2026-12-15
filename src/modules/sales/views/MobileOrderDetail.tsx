import { Fragment } from "react";

import { labelFor } from "../../../labels/index.ts";
import { formatNumber, SmartDate } from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";
import { formatAmount, quantityLabel } from "./frame.ts";
import { ORDER_TYPE_LABEL, PAYMENT_LABEL, ROUTE_LABEL } from "./labels.ts";
import { DesignUploadFrame } from "./MediaThumb.tsx";

export function MobileOrderDetail({
  order,
  onZoom,
}: {
  order: OrderView;
  onZoom: (key: string) => void;
}) {
  const moneyRows = [
    {
      label: labelFor("money", "amount_to_collect"),
      value: formatAmount(order.amountToCollect),
      strong: true,
      testId: "sales-money-total",
    },
    {
      label: labelFor("money", "order_paid"),
      value: formatAmount(order.orderPaid),
      strong: false,
      testId: "sales-money-paid",
    },
    {
      label: labelFor("money", "order_receivable"),
      value: formatAmount(order.orderReceivable),
      strong: true,
      testId: "sales-money-receivable",
    },
  ];

  return (
    <div
      className="drawer-view mobile-order-detail"
      data-testid="mobile-order-detail"
    >
      <div className="drawer-view__body order-drawer">
        <div className="mobile-order-meta" data-testid="mobile-order-meta">
          <span>
            <SmartDate at={order.createdAt} />
          </span>
          {order.route ? <span>{ROUTE_LABEL[order.route]}</span> : null}
          {order.orderType ? (
            <span>{ORDER_TYPE_LABEL[order.orderType]}</span>
          ) : null}
          <span>{PAYMENT_LABEL[order.paymentMode]}</span>
          <span>{order.salesperson ?? "—"}</span>
        </div>

        <section className="mobile-order-section">
          <h3 className="mobile-order-section__title">
            {labelFor("entity", "product")}
          </h3>
          <ul className="mobile-order-lines" data-testid="sales-view-lines">
            {order.lines.map((line) => (
              <li
                key={line.id}
                className="mobile-order-line"
                data-testid={`mobile-sales-line-${line.id}`}
              >
                <span className="mobile-order-line__name">
                  {line.productName}
                </span>
                <span className="mobile-order-line__details">
                  <span>{labelFor("field", "quantity")}</span>
                  <span className="num-tabular">
                    {quantityLabel(line.ledger.settled, line.productGroup)}
                  </span>
                  <span>{labelFor("field", "unit_price")}</span>
                  <span className="num-tabular">
                    {line.unitPrice !== null
                      ? formatAmount(line.unitPrice)
                      : "—"}
                  </span>
                  <span className="is-strong">
                    {labelFor("money", "line_amount")}
                  </span>
                  <span className="num-tabular is-strong">
                    {formatAmount(line.lineAmount)}
                  </span>
                </span>
              </li>
            ))}
            {order.toolAmount > 0 ? (
              <li
                className="mobile-order-line"
                data-testid="sales-view-tool-row"
              >
                <span className="mobile-order-line__name">
                  {order.printType === "offset"
                    ? labelFor("work_tool", "plate")
                    : labelFor("entity", "print_tool")}
                </span>
                <span className="mobile-order-line__details">
                  <span>{labelFor("field", "quantity")}</span>
                  <span className="num-tabular">
                    {order.printType !== "offset" &&
                    order.tool.cylinderQuantity > 0
                      ? `${formatNumber(order.tool.cylinderQuantity)} trục`
                      : "—"}
                  </span>
                  <span>{labelFor("field", "unit_price")}</span>
                  <span className="num-tabular">
                    {order.printType !== "offset" &&
                    order.tool.cylinderUnitPrice > 0
                      ? formatAmount(order.tool.cylinderUnitPrice)
                      : "—"}
                  </span>
                  <span className="is-strong">
                    {labelFor("money", "line_amount")}
                  </span>
                  <span className="num-tabular is-strong">
                    {formatAmount(order.toolAmount)}
                  </span>
                </span>
              </li>
            ) : null}
          </ul>
        </section>

        <section className="mobile-order-pay" data-testid="mobile-order-pay">
          {moneyRows.map((row) => (
            <Fragment key={row.testId}>
              <span
                className={
                  row.strong
                    ? "mobile-order-pay__label is-strong"
                    : "mobile-order-pay__label"
                }
              >
                {row.label}
              </span>
              <span
                className={
                  row.strong
                    ? "mobile-order-pay__value num-tabular is-strong"
                    : "mobile-order-pay__value num-tabular"
                }
                data-testid={row.testId}
              >
                {row.value}
              </span>
            </Fragment>
          ))}
        </section>

        {order.printed && order.designFileKey ? (
          <section
            className="mobile-order-section mobile-order-design"
            data-testid="mobile-order-design"
          >
            <DesignUploadFrame
              key={order.id}
              designFileKey={order.designFileKey}
              editable={false}
              uploading={false}
              uploadError={null}
              disabled
              onFile={() => undefined}
              onZoom={onZoom}
            />
          </section>
        ) : null}

        {order.note ? (
          <div className="order-note-inline" data-testid="sales-order-note">
            <strong>{labelFor("field", "general_note")}:</strong>
            <span>{order.note}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
