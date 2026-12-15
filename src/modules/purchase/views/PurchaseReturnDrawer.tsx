import { useState, type ChangeEvent } from "react";
import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  Drawer,
  formatGroupedInput,
  formatSmartDate,
  InlineField,
  parseGroupedInput,
  readJson,
  SmartDate,
  tryReadJson,
} from "../../platform/public.ts";
import { formatNumber } from "./format.ts";
import type { PurchaseOrderView } from "./types.ts";

export function PurchaseReturnDrawer({
  isOpen,
  order,
  initialReceiptId,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  order: PurchaseOrderView | null;
  initialReceiptId?: string | undefined;
  onClose: () => void;
  onSubmit: (payload: {
    receiptId: string;
    reason: "wrong_spec" | "damaged" | "print_error";
    proofPhotoKey: string;
    note?: string | undefined;
    lines: Array<{ lineId: string; quantity: number }>;
    draft: boolean;
  }) => Promise<void>;
}) {
  const availableReceipts = (order?.receipts ?? []).filter(
    (r) => !r.isReturn && r.state === "receipt_done",
  );

  const [receiptId, setReceiptId] = useState(
    initialReceiptId ?? availableReceipts[0]?.id ?? "",
  );
  const [reason, setReason] = useState<
    "wrong_spec" | "damaged" | "print_error"
  >("wrong_spec");
  const [photoKey, setPhotoKey] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const activeReceipt =
    availableReceipts.find((r) => r.id === receiptId) ?? availableReceipts[0];

  const [quantities, setQuantities] = useState<Record<string, string>>(() => {
    if (!activeReceipt) return {};
    const init: Record<string, string> = {};
    for (const l of activeReceipt.lines) {
      init[l.purchaseOrderLineId] = String(l.quantity);
    }
    return init;
  });

  if (!isOpen || !order || availableReceipts.length === 0) return null;

  const handleReceiptChange = (newId: string) => {
    setReceiptId(newId);
    const rcpt = availableReceipts.find((r) => r.id === newId);
    if (rcpt) {
      const init: Record<string, string> = {};
      for (const l of rcpt.lines) {
        init[l.purchaseOrderLineId] = String(l.quantity);
      }
      setQuantities(init);
    }
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setUploading(true);
      setErrorMsg("");

      const response = await apiFetch("/api/purchase/uploads/return-photo", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: await file.arrayBuffer(),
      });

      if (!response.ok) {
        const data = await tryReadJson<{ error?: string }>(response);
        throw new Error(
          data?.error ?? labelFor("error", "photo_upload_failed"),
        );
      }

      const body = await readJson<{ key: string; url: string }>(response);
      setPhotoKey(body.key);
      setPhotoUrl(body.url);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("error", "photo_upload_failed"),
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (draft: boolean) => {
    if (!activeReceipt) return;
    if (!draft && !photoKey) {
      setErrorMsg(labelFor("error", "photo_required"));
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg("");

      const lines = order.lines
        .map((line) => {
          const qty =
            Number(parseGroupedInput(quantities[line.id] ?? "", true)) || 0;
          return { lineId: line.id, quantity: qty };
        })
        .filter((l) => l.quantity > 0);

      if (lines.length === 0) {
        setErrorMsg(labelFor("error", "quantity_required"));
        return;
      }

      await onSubmit({
        receiptId: activeReceipt.id,
        reason,
        proofPhotoKey: photoKey,
        note: note.trim() || undefined,
        lines,
        draft,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const totalReceiptQty = activeReceipt
    ? activeReceipt.lines.reduce((acc, l) => acc + l.quantity, 0)
    : 0;

  return (
    <Drawer
      isOpen={isOpen}
      title={`${labelFor("entity", "receipt_return")} · ${order.supplier.name}`}
      onClose={onClose}
    >
      <div className="purchase-drawer-body">
        {activeReceipt ? (
          <div className="purchase-return-context">
            <span>
              Đợt nhận: <SmartDate at={activeReceipt.createdAt} /> (
              {formatNumber(totalReceiptQty)})
            </span>
          </div>
        ) : null}

        {availableReceipts.length > 1 ? (
          <label className="inline-row">
            <span className="inline-row__label">Đợt nhận</span>
            <InlineField>
              <select
                className="inline-field__select"
                value={activeReceipt?.id ?? ""}
                onChange={(e) => handleReceiptChange(e.target.value)}
                aria-label={labelFor("entity", "receipt")}
                data-testid="return-receipt-select"
              >
                {availableReceipts.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    Đợt nhận {idx + 1} ({formatSmartDate(r.createdAt)})
                  </option>
                ))}
              </select>
            </InlineField>
          </label>
        ) : null}

        <div
          className="purchase-chips"
          role="group"
          aria-label={labelFor("field", "return_reason")}
        >
          <button
            type="button"
            className={`purchase-chip${reason === "wrong_spec" ? " purchase-chip--active" : ""}`}
            onClick={() => setReason("wrong_spec")}
            data-testid="return-reason-wrong-spec"
          >
            {labelFor("return_reason", "wrong_spec")}
          </button>
          <button
            type="button"
            className={`purchase-chip${reason === "damaged" ? " purchase-chip--active" : ""}`}
            onClick={() => setReason("damaged")}
            data-testid="return-reason-damaged"
          >
            {labelFor("return_reason", "damaged")}
          </button>
          <button
            type="button"
            className={`purchase-chip${reason === "print_error" ? " purchase-chip--active" : ""}`}
            onClick={() => setReason("print_error")}
            data-testid="return-reason-print-error"
          >
            {labelFor("return_reason", "print_error")}
          </button>
        </div>

        <div className="table-scroll">
          <table className="purchase-drawer-lines-table">
            <thead>
              <tr>
                <th scope="col">{labelFor("entity", "material")}</th>
                <th scope="col" className="num">
                  {labelFor("receipt_state", "receipt_done")}
                </th>
                <th scope="col" className="num">
                  Số lượng trả
                </th>
              </tr>
            </thead>
            <tbody>
              {order.lines.map((line) => {
                const rcptLine = activeReceipt?.lines.find(
                  (l) => l.purchaseOrderLineId === line.id,
                );
                if (!rcptLine) return null;
                return (
                  <tr key={line.id}>
                    <td>{line.name}</td>
                    <td className="num">{formatNumber(rcptLine.quantity)}</td>
                    <td className="num purchase-cell--input">
                      <InlineField size="sm">
                        <input
                          type="text"
                          className="inline-field__input num"
                          inputMode="decimal"
                          value={formatGroupedInput(
                            quantities[line.id] ?? "",
                            true,
                          )}
                          onChange={(e) =>
                            setQuantities((prev) => ({
                              ...prev,
                              [line.id]: parseGroupedInput(
                                e.target.value,
                                true,
                              ),
                            }))
                          }
                          data-testid={`return-qty-input-${line.id}`}
                        />
                      </InlineField>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="purchase-photo-box">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileUpload}
            disabled={uploading}
            data-testid="return-photo-file-input"
          />
          {photoUrl ? (
            <img
              src={photoUrl}
              alt="Ảnh chứng minh trả hàng"
              className="purchase-photo-thumb"
              data-testid="return-photo-preview"
            />
          ) : null}
        </div>

        <label className="inline-row">
          <span className="inline-row__label">Ghi chú</span>
          <InlineField>
            <input
              type="text"
              className="inline-field__input"
              placeholder="Ghi chú trả hàng..."
              aria-label="Ghi chú trả hàng"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </InlineField>
        </label>

        {errorMsg ? (
          <div className="pill pill--danger" role="alert">
            {errorMsg}
          </div>
        ) : null}
      </div>

      <div className="drawer-footer">
        <button
          type="button"
          className="button button--ghost"
          onClick={onClose}
          disabled={submitting}
        >
          {labelFor("action", "cancel")}
        </button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => handleSubmit(true)}
          disabled={submitting || uploading}
          data-testid="return-draft-btn"
        >
          {labelFor("action", "save_return_draft")}
        </button>
        <button
          type="button"
          className="button button--primary"
          onClick={() => handleSubmit(false)}
          disabled={submitting || uploading}
          data-testid="return-submit-btn"
        >
          Xác nhận trả hàng
        </button>
      </div>
    </Drawer>
  );
}
