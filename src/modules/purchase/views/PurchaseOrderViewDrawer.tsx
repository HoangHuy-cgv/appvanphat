import { Fragment, useRef, useState } from "react";
import { labelFor } from "../../../labels/index.ts";
import {
  Drawer,
  formatGroupedInput,
  InlineField,
  parseGroupedInput,
  PdfPreviewModal,
  useIsMobile,
  SmartDate,
  usePdfPreview,
} from "../../platform/public.ts";
import { PurchaseDesignThumb, PurchaseLedgerRows } from "./drawer-shared.tsx";
import {
  purchaseOrderPdfSpec,
  purchaseReceiptPdfSpec,
} from "./purchase-pdf-model.ts";
import { formatMoney, formatNumber, purchaseOrderTone } from "./format.ts";
import type { PurchaseOrderView } from "./types.ts";

export function PurchaseOrderViewDrawer({
  isOpen,
  order,
  onClose,
  onReceive,
  onOpenReturn,
  onCloseShort,
  onCancelOrder,
  onToggleInvoiced,
}: {
  isOpen: boolean;
  order: PurchaseOrderView | null;
  onClose: () => void;
  onReceive: (payload: {
    orderId: string;
    closeShort?: boolean;
    lines: Array<{ lineId: string; quantity: number }>;
  }) => Promise<void>;
  onOpenReturn: (orderId: string, receiptId?: string) => void;
  onCloseShort: (orderId: string) => Promise<void>;
  onCancelOrder: (orderId: string, reason: string) => Promise<void>;
  onToggleInvoiced?: (
    orderId: string,
    invoiced: boolean,
    invoiceNumber?: string | null | undefined,
  ) => Promise<void>;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [receiving, setReceiving] = useState(false);
  const [receiveLines, setReceiveLines] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [editingInvoice, setEditingInvoice] = useState(false);
  const [invoiceDraft, setInvoiceDraft] = useState("");
  const invoiceClosedRef = useRef(false);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(
    order?.id ?? null,
  );
  if ((order?.id ?? null) !== invoiceOrderId) {
    setInvoiceOrderId(order?.id ?? null);
    setEditingInvoice(false);
  }
  const pdfPreview = usePdfPreview();
  const isMobile = useIsMobile();

  function commitInvoice() {
    if (!order || !onToggleInvoiced || invoiceClosedRef.current) return;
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
    setPending(true);
    setErrorMsg("");
    void onToggleInvoiced(order.id, nextInvoiced, nextNumber)
      .then(() => setEditingInvoice(false))
      .catch((err: unknown) => {
        invoiceClosedRef.current = false;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : labelFor("refusal", "unknown_error"),
        );
      })
      .finally(() => setPending(false));
  }

  if (!isOpen || !order) {
    return (
      <PdfPreviewModal
        state={pdfPreview.state}
        onClose={pdfPreview.close}
        onDownload={pdfPreview.download}
        onPrint={pdfPreview.print}
      />
    );
  }

  const isOrderOrigin = order.origin === "order";

  const remainingLines = (): Record<string, string> => {
    const init: Record<string, string> = {};
    for (const l of order.lines) {
      init[l.id] = String(Math.max(0, l.quantity - l.netReceived));
    }
    return init;
  };

  const handleStartReceive = () => {
    setReceiveLines(remainingLines());
    setErrorMsg("");
    setReceiving(true);
  };

  const handleFillAllRemaining = () => {
    setReceiveLines(remainingLines());
  };

  const handleSubmitReceive = async (closeShort = false) => {
    const parsed = order.lines
      .map((l) => ({
        lineId: l.id,
        quantity: Number(receiveLines[l.id]) || 0,
      }))
      .filter((l) => l.quantity > 0);

    if (parsed.length === 0) {
      setErrorMsg(labelFor("error", "quantity_required"));
      return;
    }

    try {
      setPending(true);
      setErrorMsg("");
      await onReceive({
        orderId: order.id,
        closeShort,
        lines: parsed,
      });
      setReceiving(false);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setPending(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelReason.trim()) {
      setErrorMsg(labelFor("error", "missing_reason"));
      return;
    }
    try {
      setPending(true);
      setErrorMsg("");
      await onCancelOrder(order.id, cancelReason.trim());
      setCancelling(false);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setPending(false);
    }
  };

  const handleCloseShort = async () => {
    try {
      setPending(true);
      setErrorMsg("");
      await onCloseShort(order.id);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setPending(false);
    }
  };

  const hasAnyAction =
    order.actions.cancel ||
    order.actions.close ||
    order.actions.receive ||
    order.actions.return;

  const docCount = isOrderOrigin ? 2 : 1;

  return (
    <Fragment>
      <Drawer
        isOpen={isOpen}
        title={order.supplier.name}
        status={
          <span
            className={`pill pill--${purchaseOrderTone(order.state)}`}
            data-testid="po-view-status"
          >
            {labelFor("purchase_order_state", order.state)}
          </span>
        }
        subtitle={
          <div className="order-drawer-meta" data-testid="po-view-meta">
            {isOrderOrigin ? (
              <Fragment>
                {order.customer ? <span>{order.customer.name}</span> : null}
                {order.orderType ? (
                  <Fragment>
                    <span className="order-drawer-meta__sep" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`order-type-text order-type-text--${order.orderType}`}
                    >
                      {labelFor("order_type", order.orderType)}
                    </span>
                  </Fragment>
                ) : null}
                {order.route ? (
                  <Fragment>
                    <span className="order-drawer-meta__sep" aria-hidden="true">
                      ·
                    </span>
                    <span>{labelFor("route", order.route)}</span>
                  </Fragment>
                ) : null}
                {order.createdByName ? (
                  <Fragment>
                    <span className="order-drawer-meta__sep" aria-hidden="true">
                      ·
                    </span>
                    <span>{order.createdByName}</span>
                  </Fragment>
                ) : null}
              </Fragment>
            ) : (
              <Fragment>
                {order.createdByName ? (
                  <span>{order.createdByName}</span>
                ) : null}
              </Fragment>
            )}
          </div>
        }
        onPrint={
          isMobile
            ? undefined
            : () => {
                void pdfPreview.open(purchaseOrderPdfSpec(order));
              }
        }
        onClose={onClose}
      >
        <div className="purchase-drawer-body">
          <div className="table-scroll">
            <table className="purchase-drawer-lines-table">
              <thead>
                <tr>
                  <th scope="col">{labelFor("entity", "material")}</th>
                  <th scope="col" className="num">
                    {labelFor("field", "quantity")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("field", "unit_price")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("money", "line_amount")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map((line) => (
                  <tr key={line.id}>
                    <td>{line.name}</td>
                    <td className="num">{formatNumber(line.quantity)}</td>
                    <td className="num">{formatMoney(line.unitPrice)}</td>
                    <td className="num">{formatMoney(line.lineAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {order.note && order.note.trim() !== "" ? (
            <div className="order-note-inline" data-testid="po-note-strip">
              <strong>Ghi chú:</strong>
              <span>{order.note}</span>
            </div>
          ) : null}

          {isOrderOrigin ? (
            <div className="order-summary">
              <PurchaseDesignThumb designFileKey={order.designFileKey} />
              <div className="order-pay">
                <PurchaseLedgerRows
                  subtotal={order.subtotal}
                  vat={order.vat}
                  total={order.amount}
                  paid={order.paid}
                  isCancelled={order.state === "cancel"}
                  testPrefix="po"
                />
              </div>
            </div>
          ) : (
            <div className="order-pay-sheet order-pay-sheet--alone">
              <div className="order-pay">
                <PurchaseLedgerRows
                  subtotal={order.subtotal}
                  vat={order.vat}
                  total={order.amount}
                  paid={order.paid}
                  isCancelled={order.state === "cancel"}
                  testPrefix="po"
                />
              </div>
            </div>
          )}

          {receiving ? (
            <div
              className="purchase-inline-receive-panel"
              data-testid="inline-receive-panel"
            >
              <div className="purchase-inline-receive-header">
                <button
                  type="button"
                  className="button button--ghost table-action-btn"
                  onClick={handleFillAllRemaining}
                >
                  Nhận đủ
                </button>
              </div>
              <div className="table-scroll">
                <table className="purchase-drawer-lines-table">
                  <thead>
                    <tr>
                      <th scope="col">{labelFor("entity", "material")}</th>
                      <th scope="col" className="num">
                        {labelFor("field", "pending_qty")}
                      </th>
                      <th scope="col" className="num">
                        {labelFor("field", "received_qty")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.lines.map((line) => {
                      const rem = Math.max(0, line.quantity - line.netReceived);
                      return (
                        <tr key={`rcv-${line.id}`}>
                          <td>{line.name}</td>
                          <td className="num">{formatNumber(rem)}</td>
                          <td className="num purchase-cell--input">
                            <InlineField size="sm">
                              <input
                                type="text"
                                className="inline-field__input num"
                                inputMode="decimal"
                                value={formatGroupedInput(
                                  receiveLines[line.id] ?? "",
                                  true,
                                )}
                                onChange={(e) =>
                                  setReceiveLines((prev) => ({
                                    ...prev,
                                    [line.id]: parseGroupedInput(
                                      e.target.value,
                                      true,
                                    ),
                                  }))
                                }
                                data-testid={`receive-qty-input-${line.id}`}
                              />
                            </InlineField>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {order.receipts.length > 0 ? (
            <div className="purchase-receipts-list">
              {order.receipts.map((rcpt) => {
                const receivedQty = rcpt.lines.reduce(
                  (acc, l) => acc + l.quantity,
                  0,
                );
                return (
                  <div key={rcpt.id} className="purchase-receipt-row">
                    <span>
                      <strong>
                        <SmartDate at={rcpt.createdAt} />
                      </strong>{" "}
                      —{" "}
                      {rcpt.isReturn ? (
                        <span className="pill pill--danger">
                          {labelFor("entity", "receipt_return")}
                        </span>
                      ) : (
                        <span className="pill pill--success">
                          {labelFor("receipt_state", rcpt.state)}
                        </span>
                      )}{" "}
                      ({formatNumber(receivedQty)})
                    </span>
                    <div className="purchase-receipt-actions">
                      {rcpt.proofPhotoUrl ? (
                        <a
                          href={rcpt.proofPhotoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="pill pill--info"
                        >
                          Xem ảnh
                        </a>
                      ) : null}
                      {!isMobile &&
                      !rcpt.isReturn &&
                      rcpt.state === "receipt_done" ? (
                        <button
                          type="button"
                          className="button button--secondary table-action-btn"
                          data-testid={`po-receipt-print-${rcpt.id}`}
                          onClick={() => {
                            void pdfPreview.open(
                              purchaseReceiptPdfSpec(order, rcpt),
                            );
                          }}
                        >
                          In phiếu nhập
                        </button>
                      ) : null}
                      {!isMobile &&
                      !rcpt.isReturn &&
                      rcpt.state === "receipt_done" ? (
                        <button
                          type="button"
                          className="button button--secondary table-action-btn"
                          data-testid="po-return-open-btn"
                          onClick={() => onOpenReturn(order.id, rcpt.id)}
                        >
                          Trả hàng
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          <details
            key={order.id}
            className="sales-details"
            open={
              order.state !== "cancel" ||
              (isOrderOrigin && Boolean(order.salesOrderCode))
            }
            data-testid="po-view-docs"
          >
            <summary className="sales-details__title">
              Chứng từ liên quan ({docCount})
            </summary>
            <div className="purchase-docs-body">
              {isOrderOrigin && order.salesOrderCode ? (
                <div className="purchase-docs-row">
                  <span>Đơn hàng nguồn</span>
                  <span
                    className="purchase-docs-code"
                    data-testid="purchase-docs-code"
                  >
                    {order.salesOrderCode}
                  </span>
                </div>
              ) : null}
              {order.state !== "cancel" ? (
                <div
                  className="purchase-docs-row"
                  data-testid="po-invoiced-row"
                >
                  <span>Hóa đơn</span>
                  {editingInvoice && onToggleInvoiced && !isMobile ? (
                    <form
                      className="po-invoice-edit inline-field"
                      onSubmit={(event) => {
                        event.preventDefault();
                        commitInvoice();
                      }}
                    >
                      <input
                        type="text"
                        className="inline-field__input"
                        value={invoiceDraft}
                        onChange={(event) =>
                          setInvoiceDraft(event.target.value)
                        }
                        onBlur={commitInvoice}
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
                        data-testid="po-invoice-number-input"
                        disabled={pending}
                        autoFocus
                        onFocus={(event) => event.currentTarget.select()}
                      />
                    </form>
                  ) : onToggleInvoiced && !isMobile ? (
                    <button
                      type="button"
                      className={
                        order.invoiceNumber
                          ? "po-invoice-trigger is-issued"
                          : "po-invoice-trigger"
                      }
                      data-testid="po-toggle-invoiced"
                      onClick={() => {
                        invoiceClosedRef.current = false;
                        setInvoiceDraft(order.invoiceNumber ?? "");
                        setEditingInvoice(true);
                      }}
                      disabled={pending}
                    >
                      {order.invoiceNumber
                        ? `${labelFor("invoice", "received")} · ${order.invoiceNumber}`
                        : "Nhập hóa đơn"}
                    </button>
                  ) : (
                    <span>
                      {order.invoiceNumber
                        ? `${labelFor("invoice", "received")} · ${order.invoiceNumber}`
                        : labelFor("invoice", "not_received")}
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          </details>

          {errorMsg ? (
            <div className="pill pill--danger" role="alert">
              {errorMsg}
            </div>
          ) : null}

          {cancelling && !isMobile ? (
            <div className="purchase-cancel-box">
              <label className="inline-row">
                <span className="inline-row__label">Lý do hủy</span>
                <InlineField>
                  <input
                    type="text"
                    className="inline-field__input"
                    placeholder="Lý do hủy đơn..."
                    aria-label="Lý do hủy đơn"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    data-testid="po-cancel-reason-input"
                  />
                </InlineField>
              </label>
              <div className="purchase-cancel-actions">
                <button
                  type="button"
                  className="button button--danger"
                  data-testid="po-cancel-submit-btn"
                  onClick={handleConfirmCancel}
                  disabled={pending}
                >
                  Xác nhận hủy
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => setCancelling(false)}
                  disabled={pending}
                >
                  {labelFor("action", "cancel")}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {isMobile ? null : receiving ? (
          <div className="drawer-footer">
            <button
              type="button"
              className="button button--ghost"
              onClick={() => setReceiving(false)}
              disabled={pending}
            >
              {labelFor("action", "cancel")}
            </button>
            <div className="drawer-footer__actions">
              <button
                type="button"
                className="button button--secondary"
                data-testid="receive-close-submit-btn"
                onClick={() => void handleSubmitReceive(true)}
                disabled={pending}
              >
                {labelFor("action", "close_purchase_order")}
              </button>
              <button
                type="button"
                className="button button--primary"
                data-testid="receive-submit-btn"
                onClick={() => void handleSubmitReceive(false)}
                disabled={pending}
              >
                {labelFor("action", "desktop_receipt_post")}
              </button>
            </div>
          </div>
        ) : hasAnyAction && !cancelling ? (
          <div className="drawer-footer">
            {order.actions.cancel ? (
              <button
                type="button"
                className="button button--danger"
                data-testid="po-cancel-open-btn"
                onClick={() => setCancelling(true)}
                disabled={pending}
              >
                Hủy đơn
              </button>
            ) : null}

            <div className="drawer-footer__actions">
              {order.actions.close ? (
                <button
                  type="button"
                  className="button button--secondary"
                  data-testid="po-close-short-btn"
                  onClick={() => void handleCloseShort()}
                  disabled={pending}
                >
                  {labelFor("action", "close_purchase_order")}
                </button>
              ) : null}

              {order.actions.receive ? (
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="po-receive-open-btn"
                  onClick={handleStartReceive}
                  disabled={pending}
                >
                  {labelFor("action", "desktop_receipt_post")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Drawer>
      <PdfPreviewModal
        state={pdfPreview.state}
        onClose={pdfPreview.close}
        onDownload={pdfPreview.download}
        onPrint={pdfPreview.print}
      />
    </Fragment>
  );
}
