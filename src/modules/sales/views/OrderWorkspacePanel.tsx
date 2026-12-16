import { useRef, useState } from "react";
import { Form, Link } from "react-router";

import { ROUTES, type OrderView, type Route } from "../model/order.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  InlineField,
  SmartDate,
  formatGroupedInput,
  formatSmartDate,
  parseGroupedInput,
  pillClassName,
} from "../../platform/public.ts";
import { formatAmount } from "./frame.ts";
import { ACCOUNT_LABEL, ROUTE_LABEL } from "./labels.ts";
import type { OrderVoucherRow, OrderWorkspaceBody } from "./types.ts";

export type DrawerSubView =
  | null
  | { kind: "allocate-pt" }
  | { kind: "voucher-view"; voucher: OrderVoucherRow };

const VOUCHER_STATE_LABEL: Record<OrderVoucherRow["state"], string> = {
  draft: labelFor("cash_voucher_state", "draft"),
  posted: labelFor("cash_voucher_state", "posted"),
  cancel: labelFor("cash_voucher_state", "cancel"),
};

type AccountCode = keyof typeof ACCOUNT_LABEL;

function isAccountCode(account: string): account is AccountCode {
  return account in ACCOUNT_LABEL;
}

function accountLabel(account: string): string {
  if (isAccountCode(account)) {
    return ACCOUNT_LABEL[account];
  }
  return account;
}

function formatViInt(raw: string): string {
  return formatGroupedInput(raw, false);
}

function parseViInt(input: string): string {
  return parseGroupedInput(input, false);
}

export function OrderWorkspacePanel({
  order,
  workspace,
  subView,
  receiptOpen,
  pending,
  onSubView,
}: {
  order: OrderView;
  workspace: OrderWorkspaceBody | null;
  subView: DrawerSubView;
  receiptOpen: boolean;
  pending: boolean;
  onSubView: (view: DrawerSubView) => void;
}) {
  const defaultCollectAmount =
    order.state === "draft"
      ? order.requiredDeposit !== null &&
        order.orderPaid < order.requiredDeposit
        ? Math.max(0, order.requiredDeposit - order.orderPaid)
        : Math.max(0, order.orderTotal - order.orderPaid)
      : order.orderReceivable;
  const [account, setAccount] = useState<AccountCode>("sacom");
  const [amount, setAmount] = useState(() =>
    defaultCollectAmount > 0 ? String(defaultCollectAmount) : "",
  );
  const [allocVoucherId, setAllocVoucherId] = useState("");
  const [allocAmount, setAllocAmount] = useState("");
  const [reasonText, setReasonText] = useState("");
  const [editingVoucherId, setEditingVoucherId] = useState("");
  const [editingInvoice, setEditingInvoice] = useState(false);
  const [invoiceDraft, setInvoiceDraft] = useState("");
  const invoiceFormRef = useRef<HTMLFormElement>(null);
  const invoiceClosedRef = useRef(false);

  if (workspace === null) {
    return null;
  }

  const { permissions, vouchers, unallocatedReceipts } = workspace;

  if (subView?.kind === "allocate-pt") {
    const selected =
      unallocatedReceipts.find((entry) => entry.id === allocVoucherId) ??
      unallocatedReceipts[0] ??
      null;
    const dueCap =
      order.state === "draft"
        ? Math.max(order.orderTotal - order.orderPaid, 0)
        : order.orderReceivable;
    const suggested = selected
      ? Math.min(
          selected.unallocatedAmount,
          dueCap || selected.unallocatedAmount,
        )
      : 0;
    const currentAmount = allocAmount === "" ? String(suggested) : allocAmount;

    return (
      <div
        className="sales-actions-minimal"
        data-testid="sales-subview-allocate-pt"
      >
        <div className="sales-subview-head">
          <button
            type="button"
            className="button button--ghost"
            onClick={() => onSubView(null)}
            data-testid="sales-subview-back"
          >
            ← Quay lại
          </button>
        </div>
        {selected === null ? (
          <p className="sales-hint">
            Khách hàng chưa có phiếu thu đã ghi sổ còn dư.
          </p>
        ) : (
          <Form method="post" className="order-create">
            <input type="hidden" name="intent" value="allocate-pt" />
            <input type="hidden" name="id" value={selected.id} />
            <input type="hidden" name="orderId" value={order.id} />
            <div className="inline-form">
              <label className="inline-row">
                <span className="inline-row__label">Phiếu thu</span>
                <InlineField>
                  <select
                    className="inline-field__select"
                    aria-label="Phiếu thu còn dư"
                    data-testid="sales-alloc-voucher"
                    value={selected.id}
                    onChange={(event) => {
                      setAllocVoucherId(event.target.value);
                      setAllocAmount("");
                    }}
                  >
                    {unallocatedReceipts.map((receipt) => (
                      <option key={receipt.id} value={receipt.id}>
                        {formatSmartDate(receipt.createdAt)} ·{" "}
                        {accountLabel(receipt.account)} — Dư{" "}
                        {formatAmount(receipt.unallocatedAmount)}
                      </option>
                    ))}
                  </select>
                </InlineField>
              </label>
              <label className="inline-row">
                <span className="inline-row__label">Số tiền phân bổ</span>
                <InlineField suffix="đ">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Số tiền phân bổ"
                    placeholder="Số tiền phân bổ (đ)"
                    data-testid="sales-alloc-amount"
                    className="inline-field__input num"
                    value={formatViInt(currentAmount)}
                    onChange={(event) =>
                      setAllocAmount(parseViInt(event.target.value))
                    }
                  />
                </InlineField>
              </label>
            </div>
            <input type="hidden" name="allocatedAmount" value={currentAmount} />
            <div className="drawer-footer">
              <button
                type="button"
                className="button button--ghost"
                onClick={() => onSubView(null)}
              >
                {labelFor("action", "cancel")}
              </button>
              <button
                type="submit"
                data-testid="sales-alloc-submit"
                className="button button--primary"
                disabled={pending || Number(currentAmount) <= 0}
              >
                Phân bổ vào đơn
              </button>
            </div>
          </Form>
        )}
      </div>
    );
  }

  if (subView?.kind === "voucher-view") {
    const voucher = subView.voucher;
    return (
      <div
        className="sales-actions-minimal"
        data-testid="sales-subview-voucher-view"
      >
        <div className="sales-subview-head">
          <button
            type="button"
            className="button button--ghost"
            onClick={() => onSubView(null)}
            data-testid="sales-subview-back"
          >
            ← Quay lại
          </button>
        </div>
        <dl className="property-list">
          <div className="property-item">
            <dt>{labelFor("field", "date")}</dt>
            <dd>
              <SmartDate at={voucher.createdAt} />
            </dd>
          </div>
          <div className="property-item">
            <dt>{labelFor("field", "status")}</dt>
            <dd>{VOUCHER_STATE_LABEL[voucher.state]}</dd>
          </div>
          <div className="property-item">
            <dt>{labelFor("field", "account")}</dt>
            <dd>{accountLabel(voucher.account)}</dd>
          </div>
          <div className="property-item">
            <dt>Tổng phiếu thu</dt>
            <dd className="num">{formatAmount(voucher.amount)}</dd>
          </div>
          <div className="property-item">
            <dt>Phân bổ vào đơn</dt>
            <dd className="num">{formatAmount(voucher.allocatedAmount)}</dd>
          </div>
          {voucher.note ? (
            <div className="property-item">
              <dt>Ghi chú</dt>
              <dd>{voucher.note}</dd>
            </div>
          ) : null}
        </dl>
      </div>
    );
  }

  const canCollectMoney =
    order.state !== "cancel" &&
    permissions.canRecordReceipt &&
    (order.state === "draft"
      ? order.orderPaid < order.orderTotal
      : order.orderReceivable > 0);
  const canShowAllocate =
    order.state !== "cancel" &&
    permissions.canAllocateAdvance &&
    unallocatedReceipts.length > 0 &&
    (order.state === "draft" || order.orderReceivable > 0);
  const showRouteCard =
    order.state === "sale" &&
    order.productGroup === "laminated_pouch" &&
    permissions.canSelectRoute &&
    !order.hasLiveChildren;
  const showReceiptInline = canCollectMoney && receiptOpen;
  const remainingFull =
    order.state === "draft"
      ? Math.max(0, order.orderTotal - order.orderPaid)
      : order.orderReceivable;
  const depositNeeded =
    order.requiredDeposit !== null && order.orderPaid < order.requiredDeposit
      ? Math.max(0, order.requiredDeposit - order.orderPaid)
      : Math.round(remainingFull / 2);

  return (
    <>
      {showReceiptInline ||
      (canShowAllocate && receiptOpen) ||
      showRouteCard ? (
        <div className="sales-actions-minimal" data-testid="sales-next-step">
          {showRouteCard ? (
            <div className="sales-route-block" data-testid="sales-route-block">
              <div
                className="order-choices"
                role="group"
                aria-label="Chọn tuyến"
              >
                {ROUTES.map((routeKey: Route) => (
                  <Form method="post" key={routeKey}>
                    <input type="hidden" name="intent" value="route" />
                    <input type="hidden" name="id" value={order.id} />
                    <input type="hidden" name="orderId" value={order.id} />
                    <input type="hidden" name="route" value={routeKey} />
                    <button
                      type="submit"
                      data-testid={`sales-route-${routeKey}`}
                      className={order.route === routeKey ? "is-on" : ""}
                      disabled={pending}
                    >
                      {ROUTE_LABEL[routeKey]}
                    </button>
                  </Form>
                ))}
              </div>
            </div>
          ) : null}

          {showReceiptInline ? (
            <Form
              method="post"
              className="sales-receipt-inline"
              data-testid="sales-receipt-inline"
            >
              <input type="hidden" name="intent" value="record-pt" />
              <input type="hidden" name="id" value="" />
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="partnerId" value={order.customer.id} />
              <input type="hidden" name="account" value={account} />
              <input type="hidden" name="amount" value={amount} />
              <input type="hidden" name="note" value="" />
              <div
                className="order-choices sales-account-chips"
                role="group"
                aria-label={labelFor("field", "counter_account")}
              >
                {Object.keys(ACCOUNT_LABEL)
                  .filter(isAccountCode)
                  .map((code) => (
                    <button
                      key={code}
                      type="button"
                      data-testid={`sales-pt-account-${code}`}
                      className={account === code ? "is-on" : ""}
                      onClick={() => setAccount(code)}
                    >
                      {ACCOUNT_LABEL[code]}
                    </button>
                  ))}
                {canShowAllocate ? (
                  <button
                    type="button"
                    className="sales-advance-chip"
                    data-testid="sales-open-allocate-pt"
                    onClick={() => onSubView({ kind: "allocate-pt" })}
                  >
                    Dùng ứng trước ({unallocatedReceipts.length})
                  </button>
                ) : null}
              </div>
              <div className="sales-receipt-inline__row">
                <div className="sales-quick-fills">
                  {depositNeeded > 0 && depositNeeded < remainingFull ? (
                    <button
                      type="button"
                      className={`sales-quick-pill${Number(amount) === depositNeeded ? " is-on" : ""}`}
                      onClick={() => setAmount(String(depositNeeded))}
                    >
                      Cọc 50%
                    </button>
                  ) : null}
                  {remainingFull > 0 ? (
                    <button
                      type="button"
                      className={`sales-quick-pill${Number(amount) === remainingFull ? " is-on" : ""}`}
                      onClick={() => setAmount(String(remainingFull))}
                    >
                      Thu đủ
                    </button>
                  ) : null}
                </div>
                <InlineField suffix="đ">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Số tiền thu"
                    data-testid="sales-pt-amount"
                    className="inline-field__input num"
                    placeholder="Số tiền thu"
                    value={formatViInt(amount)}
                    onChange={(event) =>
                      setAmount(parseViInt(event.target.value))
                    }
                  />
                </InlineField>
                <button
                  type="submit"
                  data-testid="sales-pt-submit"
                  className="button button--primary"
                  disabled={pending || Number(amount) <= 0}
                >
                  {labelFor("action", "create_receive_voucher")}
                </button>
              </div>
            </Form>
          ) : canShowAllocate && receiptOpen ? (
            <div className="order-choices sales-account-chips">
              <button
                type="button"
                className="sales-advance-chip"
                data-testid="sales-open-allocate-pt"
                onClick={() => onSubView({ kind: "allocate-pt" })}
              >
                Dùng ứng trước ({unallocatedReceipts.length})
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <details
        key={order.id}
        className="sales-details"
        open={
          order.state === "sale" ||
          vouchers.length > 0 ||
          Boolean(order.quotationId)
        }
        data-testid="sales-linked-docs"
      >
        <summary className="sales-details__title">
          Chứng từ liên quan ({vouchers.length + (order.quotationId ? 1 : 0)})
        </summary>

        {order.quotationId ? (
          <div className="sales-doc-row">
            <span>{labelFor("entity", "quotation")} nguồn</span>
            <Link to="/quotations" className="sales-inline-link">
              Mở {labelFor("screen", "quotations")}
            </Link>
          </div>
        ) : null}

        {order.state === "sale" ? (
          <div className="sales-doc-row" data-testid="sales-invoiced-row">
            <span>Hóa đơn GTGT</span>
            {editingInvoice && permissions.canToggleInvoiced ? (
              <Form
                ref={invoiceFormRef}
                method="post"
                className="sales-invoice-edit inline-field"
                onSubmit={(event) => {
                  invoiceClosedRef.current = true;
                  const trimmed = invoiceDraft.trim();
                  const nextNumber = trimmed === "" ? null : trimmed;
                  const nextInvoiced = nextNumber !== null;
                  if (
                    nextInvoiced === order.invoiced &&
                    nextNumber === (order.invoiceNumber ?? null)
                  ) {
                    event.preventDefault();
                  }
                  setEditingInvoice(false);
                }}
              >
                <input type="hidden" name="intent" value="invoiced" />
                <input type="hidden" name="id" value={order.id} />
                <input type="hidden" name="orderId" value={order.id} />
                <input
                  type="hidden"
                  name="invoiced"
                  value={invoiceDraft.trim() === "" ? "false" : "true"}
                />
                <input
                  type="hidden"
                  name="invoiceNumber"
                  value={invoiceDraft.trim()}
                />
                <input
                  type="text"
                  className="inline-field__input"
                  value={invoiceDraft}
                  onChange={(event) => setInvoiceDraft(event.target.value)}
                  onBlur={() => {
                    if (invoiceClosedRef.current) return;
                    invoiceClosedRef.current = true;
                    const trimmed = invoiceDraft.trim();
                    const nextNumber = trimmed === "" ? null : trimmed;
                    const nextInvoiced = nextNumber !== null;
                    if (
                      nextInvoiced === order.invoiced &&
                      nextNumber === (order.invoiceNumber ?? null)
                    ) {
                      setEditingInvoice(false);
                      return;
                    }
                    invoiceFormRef.current?.requestSubmit();
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      invoiceClosedRef.current = true;
                      setEditingInvoice(false);
                    }
                  }}
                  placeholder={labelFor("invoice", "invoice_number")}
                  aria-label={labelFor("invoice", "invoice_number")}
                  data-testid="sales-invoice-number-input"
                  disabled={pending}
                  autoFocus
                  onFocus={(event) => event.currentTarget.select()}
                />
              </Form>
            ) : permissions.canToggleInvoiced ? (
              <button
                type="button"
                className={
                  order.invoiceNumber
                    ? "sales-invoice-pill is-issued"
                    : "sales-invoice-pill"
                }
                data-testid="sales-invoice-pill"
                onClick={() => {
                  invoiceClosedRef.current = false;
                  setInvoiceDraft(order.invoiceNumber ?? "");
                  setEditingInvoice(true);
                }}
                disabled={pending}
              >
                {order.invoiceNumber
                  ? `Đã xuất · ${order.invoiceNumber}`
                  : "Nhập hóa đơn"}
              </button>
            ) : (
              <span>
                <strong>
                  {order.invoiceNumber
                    ? labelFor("money", "invoiced")
                    : labelFor("invoice", "not_issued")}
                </strong>
                {order.invoiceNumber ? ` · ${order.invoiceNumber}` : null}
              </span>
            )}
          </div>
        ) : null}

        {vouchers.length === 0 ? (
          <p className="sales-hint">Chưa có phiếu thu gắn vào đơn này.</p>
        ) : (
          <ul className="sales-voucher-list">
            {vouchers.map((voucher) => {
              const canCancelDraftPt =
                voucher.state === "draft" &&
                (permissions.canApproveReceipt ||
                  voucher.createdBy === permissions.employeeId);
              const canEditDraftPt =
                voucher.state === "draft" &&
                voucher.lineCount <= 1 &&
                voucher.createdBy === permissions.employeeId;
              const canUnlink =
                voucher.state === "posted" &&
                order.state === "draft" &&
                permissions.canUnlinkAllocation;
              return (
                <li
                  key={voucher.lineId}
                  className="sales-voucher-row"
                  data-testid={`sales-voucher-row-${voucher.code}`}
                >
                  <div className="sales-voucher-row__main">
                    <button
                      type="button"
                      className="sales-voucher-link"
                      onClick={() =>
                        onSubView({ kind: "voucher-view", voucher })
                      }
                    >
                      {accountLabel(voucher.account)} ·{" "}
                      <SmartDate at={voucher.createdAt} />
                    </button>
                    <span className={pillClassName(voucher.state)}>
                      {VOUCHER_STATE_LABEL[voucher.state]}
                    </span>
                    <span className="num">
                      {formatAmount(voucher.allocatedAmount)}
                    </span>
                  </div>
                  <div className="sales-voucher-row__actions">
                    {voucher.state === "draft" &&
                    permissions.canApproveReceipt ? (
                      <Form method="post">
                        <input type="hidden" name="intent" value="approve-pt" />
                        <input type="hidden" name="id" value={voucher.id} />
                        <input type="hidden" name="orderId" value={order.id} />
                        <button
                          type="submit"
                          className="button button--primary"
                          data-testid={`sales-pt-approve-${voucher.code}`}
                          disabled={pending}
                        >
                          Ghi sổ
                        </button>
                      </Form>
                    ) : null}
                    {canCancelDraftPt ? (
                      <Form method="post">
                        <input type="hidden" name="intent" value="cancel-pt" />
                        <input type="hidden" name="id" value={voucher.id} />
                        <input type="hidden" name="orderId" value={order.id} />
                        <input
                          type="hidden"
                          name="reason"
                          value="Hủy phiếu thu nháp"
                        />
                        <button
                          type="submit"
                          className="button button--ghost"
                          data-testid={`sales-pt-cancel-${voucher.code}`}
                          disabled={pending}
                        >
                          {labelFor("action", "cancel_voucher")}
                        </button>
                      </Form>
                    ) : null}
                    {canEditDraftPt ? (
                      editingVoucherId === voucher.id ? (
                        <SalesPtEditForm
                          voucher={voucher}
                          orderId={order.id}
                          pending={pending}
                          onClose={() => setEditingVoucherId("")}
                        />
                      ) : (
                        <button
                          type="button"
                          className="button button--secondary"
                          data-testid={`sales-pt-edit-${voucher.code}`}
                          disabled={pending}
                          onClick={() => setEditingVoucherId(voucher.id)}
                        >
                          Sửa
                        </button>
                      )
                    ) : null}
                    {canUnlink ? (
                      <Form method="post" className="sales-inline-form">
                        <input type="hidden" name="intent" value="unlink-pt" />
                        <input type="hidden" name="id" value={voucher.lineId} />
                        <input type="hidden" name="orderId" value={order.id} />
                        <InlineField>
                          <input
                            type="text"
                            name="reason"
                            aria-label="Lý do gỡ phân bổ"
                            placeholder="Lý do gỡ"
                            className="inline-field__input"
                            value={reasonText}
                            onChange={(event) =>
                              setReasonText(event.target.value)
                            }
                          />
                        </InlineField>
                        <button
                          type="submit"
                          className="button button--ghost"
                          data-testid={`sales-pt-unlink-${voucher.code}`}
                          disabled={pending}
                        >
                          Gỡ phân bổ
                        </button>
                      </Form>
                    ) : null}
                    {voucher.state === "posted" &&
                    order.state === "draft" &&
                    !permissions.canUnlinkAllocation ? (
                      <p
                        className="sales-hint"
                        data-testid={`sales-pt-release-${voucher.code}`}
                      >
                        {labelFor("refusal", "ask_accountant_release_deposit")}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </details>
    </>
  );
}

function SalesPtEditForm({
  voucher,
  orderId,
  pending,
  onClose,
}: {
  voucher: OrderVoucherRow;
  orderId: string;
  pending: boolean;
  onClose: () => void;
}) {
  const [editAccount, setEditAccount] = useState(voucher.account);
  const [editAmount, setEditAmount] = useState(String(voucher.amount));
  const [editAllocated, setEditAllocated] = useState(
    String(voucher.allocatedAmount),
  );
  const [editNote, setEditNote] = useState(voucher.note ?? "");
  const amountValue = Number(editAmount);
  const allocatedValue = Number(editAllocated);
  const ready =
    Number.isSafeInteger(amountValue) &&
    amountValue > 0 &&
    Number.isSafeInteger(allocatedValue) &&
    allocatedValue > 0 &&
    allocatedValue <= amountValue;
  return (
    <Form method="post" className="sales-inline-form">
      <input type="hidden" name="intent" value="edit-pt" />
      <input type="hidden" name="id" value={voucher.id} />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="updatedAt" value={voucher.updatedAt} />
      <InlineField>
        <select
          aria-label="Tài khoản"
          name="account"
          className="inline-field__select"
          value={editAccount}
          onChange={(event) => setEditAccount(event.target.value)}
        >
          {Object.entries(ACCOUNT_LABEL).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </InlineField>
      <InlineField>
        <input
          type="text"
          inputMode="numeric"
          name="amount"
          aria-label="Tổng phiếu thu"
          placeholder="Tổng phiếu thu"
          className="inline-field__input num"
          data-testid="sales-pt-edit-amount"
          value={editAmount}
          onChange={(event) =>
            setEditAmount(event.target.value.replace(/[^0-9]/g, ""))
          }
        />
      </InlineField>
      <InlineField>
        <input
          type="text"
          inputMode="numeric"
          name="allocatedAmount"
          aria-label="Phân bổ vào đơn"
          placeholder="Phân bổ vào đơn"
          className="inline-field__input num"
          data-testid="sales-pt-edit-allocated"
          value={editAllocated}
          onChange={(event) =>
            setEditAllocated(event.target.value.replace(/[^0-9]/g, ""))
          }
        />
      </InlineField>
      <InlineField>
        <input
          type="text"
          name="note"
          aria-label="Ghi chú"
          placeholder="Ghi chú"
          className="inline-field__input"
          data-testid="sales-pt-edit-note"
          value={editNote}
          onChange={(event) => setEditNote(event.target.value)}
        />
      </InlineField>
      <button
        type="submit"
        className="button button--primary"
        data-testid="sales-pt-edit-submit"
        disabled={pending || !ready}
      >
        Lưu
      </button>
      <button
        type="button"
        className="button button--ghost"
        disabled={pending}
        onClick={onClose}
      >
        Hủy sửa
      </button>
    </Form>
  );
}
