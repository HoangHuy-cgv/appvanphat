import { useState } from "react";
import { Form } from "react-router";

import { labelFor } from "../../../labels/index.ts";
import { InlineField, pillClassName } from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";
import type { ToolChargeView } from "../model/tool-charge.ts";
import { formatAmount } from "./frame.ts";
import { TOOL_CHARGE_STATE_LABEL } from "./labels.ts";
import type { OrderWorkspaceBody } from "./types.ts";

function chargeLabel(charge: ToolChargeView): string {
  return charge.printToolCode !== ""
    ? `${charge.printToolCode} · ${charge.printToolProduct}`
    : charge.printToolProduct;
}

export function ToolChargeDrawer({
  order,
  workspace,
  pending,
}: {
  order: OrderView;
  workspace: OrderWorkspaceBody | null;
  pending: boolean;
}) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  if (workspace === null) return null;
  const { permissions } = workspace;
  const charges = order.toolCharges;
  if (charges.length === 0) {
    return null;
  }

  return (
    <section className="sales-tool-charges" data-testid="tool-charge-panel">
      <div className="sales-tool-charges__head">
        <h3>{labelFor("entity", "sales_tool_charge")}</h3>
      </div>

      <ul className="sales-tool-charge-list">
        {charges.map((charge) => (
          <li
            key={charge.id}
            className="sales-tool-charge-row"
            data-testid={`tool-charge-row-${charge.code}`}
          >
            <div className="sales-tool-charge-row__main">
              <strong>{charge.code}</strong>
              <span>{chargeLabel(charge)}</span>
              <span className="num">{formatAmount(charge.amount)}</span>
              <span className={pillClassName(charge.state)}>
                {TOOL_CHARGE_STATE_LABEL[charge.state]}
              </span>
              {charge.note ? (
                <span className="sales-hint">{charge.note}</span>
              ) : null}
            </div>
            <div className="sales-tool-charge-row__actions">
              {charge.state === "draft" &&
              permissions.canApproveToolCharge &&
              charge.createdBy !== permissions.employeeId ? (
                <Form method="post">
                  <input
                    type="hidden"
                    name="intent"
                    value="approve-tool-charge"
                  />
                  <input type="hidden" name="id" value={charge.id} />
                  <input type="hidden" name="orderId" value={order.id} />
                  <button
                    type="submit"
                    className="button button--primary"
                    data-testid={`tool-charge-approve-${charge.code}`}
                    disabled={pending}
                  >
                    Duyệt
                  </button>
                </Form>
              ) : null}
              {charge.state === "draft" && permissions.canCreateToolCharge ? (
                cancellingId === charge.id ? (
                  <Form method="post" className="sales-inline-form">
                    <input
                      type="hidden"
                      name="intent"
                      value="cancel-tool-charge"
                    />
                    <input type="hidden" name="id" value={charge.id} />
                    <input type="hidden" name="orderId" value={order.id} />
                    <InlineField>
                      <input
                        type="text"
                        name="reason"
                        required
                        aria-label="Lý do hủy phí trục"
                        placeholder="Lý do hủy"
                        className="inline-field__input"
                      />
                    </InlineField>
                    <button
                      type="submit"
                      className="button button--danger"
                      data-testid={`tool-charge-cancel-confirm-${charge.code}`}
                      disabled={pending}
                    >
                      Xác nhận hủy
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      onClick={() => setCancellingId(null)}
                      disabled={pending}
                    >
                      {labelFor("action", "cancel")}
                    </button>
                  </Form>
                ) : (
                  <button
                    type="button"
                    className="button button--ghost"
                    data-testid={`tool-charge-cancel-${charge.code}`}
                    onClick={() => setCancellingId(charge.id)}
                    disabled={pending}
                  >
                    Hủy nháp
                  </button>
                )
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
