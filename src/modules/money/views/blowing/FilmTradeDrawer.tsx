import { useState } from "react";
import { Form } from "react-router";

import {
  Drawer,
  formatQuantityNumber,
  InlineField,
  SmartDate,
  pillClassName,
  useIsMobile,
} from "../../../platform/public.ts";
import type { FilmTradeView } from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import type { MoneyCommand } from "../commands.ts";
import { formatDong, moneyErrorLabel } from "../labels.ts";

export function FilmTradeDrawer({
  trade,
  submitting,
  error,
  onClose,
}: {
  trade: FilmTradeView;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [reason, setReason] = useState("");
  const isMobile = useIsMobile();
  const command: MoneyCommand = {
    kind: "cancel-film-purchase",
    purchaseId: trade.id,
    reason: reason.trim(),
  };
  return (
    <Drawer
      isOpen
      title={trade.code}
      status={
        <span className={pillClassName(trade.state)}>
          {labelFor("cash_voucher_state", trade.state)}
        </span>
      }
      onClose={onClose}
    >
      <div className="drawer-view">
        <div className="drawer-view__body">
          <dl className="money-spec-grid">
            <div className="money-spec-item">
              <dt>{labelFor("field", "date")}</dt>
              <dd className="num-tabular">
                {<SmartDate at={trade.createdAt} />}
              </dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "film_seller")}</dt>
              <dd>{labelFor("film_purchase_seller", trade.seller)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("entity", "partner")}</dt>
              <dd>{trade.partnerName ?? "—"}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("entity", "material")}</dt>
              <dd>{trade.materialName}</dd>
            </div>
            {trade.note === null ? null : (
              <div className="money-spec-item">
                <dt>Ghi chú</dt>
                <dd>{trade.note}</dd>
              </div>
            )}
            <div className="money-spec-item">
              <dt>{labelFor("field", "quantity")}</dt>
              <dd className="num-tabular">
                {formatQuantityNumber(trade.quantity)} kg
              </dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "unit_price")}</dt>
              <dd className="num-tabular">{formatDong(trade.unitPrice)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("money", "goods_amount")}</dt>
              <dd className="num-tabular">{formatDong(trade.subtotal)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("money", "vat_amount")}</dt>
              <dd className="num-tabular">{formatDong(trade.vat)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("money", "grand_total")}</dt>
              <dd className="num-tabular">{formatDong(trade.total)}</dd>
            </div>
          </dl>
          {error === null ? null : (
            <p className="strip strip--danger" role="alert">
              {moneyErrorLabel(error)}
            </p>
          )}
        </div>
        {isMobile || trade.state !== "posted" ? null : (
          <div className="drawer-footer">
            {confirmingCancel ? (
              <Form method="post" className="money-cancel-bar">
                {reason.trim() === "" ? null : (
                  <input
                    type="hidden"
                    name="command"
                    value={JSON.stringify(command)}
                  />
                )}
                <InlineField className="money-cancel-bar__field">
                  <input
                    className="inline-field__input"
                    aria-label="Lý do hủy chứng từ màng"
                    placeholder="Nhập lý do hủy chứng từ màng..."
                    value={reason}
                    required
                    autoFocus
                    onChange={(event) => setReason(event.target.value)}
                  />
                </InlineField>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => setConfirmingCancel(false)}
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  className="button button--danger"
                  disabled={submitting || reason.trim() === ""}
                >
                  {labelFor("action", "cancel_film_purchase")}
                </button>
              </Form>
            ) : (
              <button
                type="button"
                className="button button--danger"
                disabled={submitting}
                onClick={() => setConfirmingCancel(true)}
              >
                {labelFor("action", "cancel_film_purchase")}
              </button>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
