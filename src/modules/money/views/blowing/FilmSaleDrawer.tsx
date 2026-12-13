import { useState } from "react";
import { Form } from "react-router";

import {
  Drawer,
  formatQuantityNumber,
  InlineField,
  SmartDate,
  pillClassName,
} from "../../../platform/public.ts";
import type { FilmSaleView } from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import type { MoneyCommand } from "../commands.ts";
import { InvoiceNumberCell } from "../InvoiceNumberCell.tsx";
import { formatDong, moneyErrorLabel } from "../labels.ts";

export function FilmSaleDrawer({
  sale,
  submitting,
  togglingInvoice = false,
  error,
  onClose,
  onToggleInvoice,
}: {
  sale: FilmSaleView;
  submitting: boolean;
  togglingInvoice?: boolean;
  error: string | null;
  onClose: () => void;
  onToggleInvoice?: (invoiced: boolean, invoiceNumber?: string | null) => void;
}) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [reason, setReason] = useState("");
  const command: MoneyCommand = {
    kind: "cancel-film-sale",
    saleId: sale.id,
    reason: reason.trim(),
  };
  return (
    <Drawer
      isOpen
      title={sale.code}
      status={
        <span className={pillClassName(sale.state)}>
          {labelFor("cash_voucher_state", sale.state)}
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
                {<SmartDate at={sale.createdAt} />}
              </dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "film_seller")}</dt>
              <dd>{labelFor("film_sale_buyer", sale.seller ?? sale.buyer)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("entity", "partner")}</dt>
              <dd>
                {sale.customerName ?? sale.partnerName ?? "Vạn Phát (nội bộ)"}
              </dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("entity", "material")}</dt>
              <dd>{sale.materialName}</dd>
            </div>
            {sale.note === null ? null : (
              <div className="money-spec-item">
                <dt>Ghi chú</dt>
                <dd>{sale.note}</dd>
              </div>
            )}
            <div className="money-spec-item">
              <dt>{labelFor("field", "quantity")}</dt>
              <dd className="num-tabular">
                {formatQuantityNumber(sale.quantity)} kg
              </dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "unit_price")}</dt>
              <dd className="num-tabular">{formatDong(sale.unitPrice)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("money", "goods_amount")}</dt>
              <dd className="num-tabular">{formatDong(sale.subtotal)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("money", "vat_amount")}</dt>
              <dd className="num-tabular">{formatDong(sale.vat)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("money", "grand_total")}</dt>
              <dd className="num-tabular">{formatDong(sale.total)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>Hóa đơn</dt>
              <dd>
                {sale.state === "posted" && onToggleInvoice ? (
                  <InvoiceNumberCell
                    id={sale.id}
                    invoiced={sale.invoiced}
                    invoiceNumber={sale.invoiceNumber}
                    emptyLabel="Nhập hóa đơn"
                    legacyIssuedLabel={labelFor("invoice", "issued")}
                    testIdPrefix="film-sale-drawer-invoice"
                    disabled={togglingInvoice}
                    onSave={onToggleInvoice}
                  />
                ) : sale.invoiceNumber ? (
                  `${labelFor("invoice", "issued")} · ${sale.invoiceNumber}`
                ) : sale.invoiced ? (
                  labelFor("invoice", "issued")
                ) : (
                  labelFor("invoice", "not_issued")
                )}
              </dd>
            </div>
          </dl>
          {error === null ? null : (
            <p className="strip strip--danger" role="alert">
              {moneyErrorLabel(error)}
            </p>
          )}
        </div>
        {sale.state !== "posted" ? null : (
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
                    aria-label="Lý do hủy phiếu bán màng"
                    placeholder="Nhập lý do hủy phiếu bán màng..."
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
                  {labelFor("action", "cancel_film_sale")}
                </button>
              </Form>
            ) : (
              <button
                type="button"
                className="button button--danger"
                disabled={submitting}
                onClick={() => setConfirmingCancel(true)}
              >
                {labelFor("action", "cancel_film_sale")}
              </button>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
