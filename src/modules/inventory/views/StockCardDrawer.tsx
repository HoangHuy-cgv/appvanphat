import { useState } from "react";

import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  Drawer,
  formatGroupedInput,
  formatNumber,
  InlineField,
  parseGroupedInput,
  SmartDate,
  tryReadJson,
} from "../../platform/public.ts";
import type { StockCardView } from "./shapes.ts";

export function stockErrorLabel(code: string): string {
  switch (code) {
    case "item_not_found":
      return labelFor("error", "stock_item_not_found");
    case "invalid_warehouse":
      return labelFor("error", "invalid_warehouse");
    case "invalid_window":
      return labelFor("error", "invalid_stock_window");
    case "no_change":
      return labelFor("error", "no_stock_change");
    case "item_unit_missing":
      return labelFor("error", "item_unit_missing");
    case "negative_book_balance":
      return labelFor("error", "negative_book_balance");
    case "invalid_blowing_output":
      return labelFor("error", "invalid_blowing_output");
    case "settled_month_locked":
      return labelFor("error", "settled_month_locked");
    case "invalid_quantity":
      return labelFor("error", "invalid_count_quantity");
    case "missing_reason":
      return labelFor("error", "missing_reason");
    case "invalid_voucher_state":
      return labelFor("error", "invalid_voucher_state");
    case "not_scrap_material":
      return labelFor("error", "not_scrap_material");
    case "scrap_sale_not_found":
      return labelFor("error", "scrap_sale_not_found");
    case "scrap_sale_linked":
      return labelFor("error", "scrap_sale_linked");
    case "no_permission":
      return labelFor("error", "no_permission");
    case "unauthorized":
      return labelFor("error", "unauthorized");
    default:
      return labelFor("refusal", "unknown_error");
  }
}

function parseCount(input: string): number {
  const wire = parseGroupedInput(input, true);
  if (wire === "") return Number.NaN;
  return Number(wire);
}

function signed(value: number): string {
  return `${value > 0 ? "+" : ""}${formatNumber(value)}`;
}

export function StockCardDrawer({
  card,
  bookQuantity,
  canAdjust,
  onClose,
  onAdjusted,
}: {
  card: StockCardView;
  bookQuantity: number;
  canAdjust: boolean;
  onClose: () => void;
  onAdjusted: () => Promise<void>;
}) {
  const [counting, setCounting] = useState(false);
  const [actual, setActual] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const unit = card.item.unit;
  const unitLabel = labelFor("unit", unit);
  const warehouseLabel =
    card.warehouse === "blowing_machine"
      ? labelFor("accounting_unit", "blowing_machine")
      : labelFor("accounting_unit", "van_phat");

  const typed = parseCount(actual);
  const delta =
    actual.trim() === "" || Number.isNaN(typed) ? null : typed - bookQuantity;

  const startCounting = () => {
    setActual("");
    setNote("");
    setError(null);
    setSaved(false);
    setCounting(true);
  };

  const cancelCounting = () => {
    setCounting(false);
    setError(null);
  };

  const save = async () => {
    if (actual.trim() === "" || Number.isNaN(typed)) {
      setError("invalid_quantity");
      return;
    }
    setPending(true);
    setError(null);
    const response = await apiFetch("/api/inventory/adjust", {
      method: "POST",
      json: {
        itemId: card.item.id,
        warehouse: card.warehouse,
        actualQuantity: typed,
        note: note.trim() === "" ? undefined : note.trim(),
      },
    });
    const body = await tryReadJson<{ error?: string }>(response);
    if (!response.ok) {
      setError(body?.error ?? "unknown_error");
      setPending(false);
      return;
    }
    setPending(false);
    setCounting(false);
    await onAdjusted();
    setSaved(true);
  };

  return (
    <Drawer
      isOpen
      title={card.item.name}
      status={<span className="pill pill--muted">{warehouseLabel}</span>}
      onClose={onClose}
    >
      <div className="drawer-view">
        <div className="drawer-view__body">
          {error === null ? null : (
            <p
              className="strip strip--danger"
              role="alert"
              data-testid="inventory-card-error"
            >
              {stockErrorLabel(error)}
            </p>
          )}
          {saved ? (
            <p
              className="strip strip--success"
              role="status"
              data-testid="inventory-adjust-success"
            >
              {labelFor("refusal", "stock_count_saved")}
            </p>
          ) : null}
          {counting ? (
            <>
              <dl className="property-list inventory-count-summary">
                <div className="property-item">
                  <dt>{labelFor("field", "book_quantity")}</dt>
                  <dd className="num">
                    {formatNumber(bookQuantity)} {unitLabel}
                  </dd>
                </div>
                <div className="property-item">
                  <dt>{labelFor("field", "delta")}</dt>
                  <dd className="num">
                    {delta === null ? "—" : `${signed(delta)} ${unitLabel}`}
                  </dd>
                </div>
              </dl>
              <div className="inline-form">
                <label className="inline-row">
                  <span className="inline-row__label">
                    {labelFor("field", "actual_quantity")}
                  </span>
                  <InlineField suffix={unitLabel}>
                    <input
                      type="text"
                      className="inline-field__input num"
                      inputMode="decimal"
                      value={formatGroupedInput(actual, true)}
                      placeholder={labelFor("field", "actual_quantity")}
                      aria-label={labelFor("field", "actual_quantity")}
                      data-testid="inventory-adjust-input"
                      onChange={(event) =>
                        setActual(parseGroupedInput(event.target.value, true))
                      }
                    />
                  </InlineField>
                </label>
                <label className="inline-row">
                  <span className="inline-row__label">
                    {labelFor("field", "note")}
                  </span>
                  <InlineField>
                    <input
                      type="text"
                      className="inline-field__input"
                      value={note}
                      placeholder={labelFor("field", "note")}
                      aria-label={labelFor("field", "note")}
                      data-testid="inventory-adjust-note"
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </InlineField>
                </label>
              </div>
            </>
          ) : null}
          <div className="table-scroll">
            <table
              className="catalog-table inventory-card-table"
              data-testid="inventory-card-table"
            >
              <thead>
                <tr>
                  <th scope="col">{labelFor("field", "date")}</th>
                  <th scope="col">{labelFor("field", "stock_move")}</th>
                  <th scope="col" className="num">
                    {labelFor("field", "quantity")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("field", "running_balance")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {card.rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="catalog-table__empty">
                      {labelFor("empty", "list")}
                    </td>
                  </tr>
                ) : (
                  card.rows.map((row) => (
                    <tr
                      key={`${row.createdAt}-${row.referenceCode}-${String(row.quantity)}`}
                      data-testid="inventory-card-row"
                    >
                      <td>
                        <SmartDate at={row.createdAt} />
                      </td>
                      <td>
                        {labelFor("stock_move", row.move)}
                        {row.note ? (
                          <div>
                            {row.referenceCode} · {row.note}
                          </div>
                        ) : null}
                      </td>
                      <td className="num">
                        <span
                          className={
                            row.quantity > 0
                              ? "inventory-qty--in"
                              : "inventory-qty--out"
                          }
                        >
                          {signed(row.quantity)}
                        </span>
                      </td>
                      <td className="num">
                        {formatNumber(row.runningBalance)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        {counting ? (
          <div className="drawer-footer">
            <button
              type="button"
              className="button button--ghost"
              data-testid="inventory-adjust-cancel"
              onClick={cancelCounting}
            >
              {labelFor("action", "cancel")}
            </button>
            <button
              type="button"
              className="button button--primary"
              data-testid="inventory-adjust-save"
              disabled={pending}
              onClick={() => {
                void save();
              }}
            >
              {labelFor("action", "save")}
            </button>
          </div>
        ) : canAdjust && card.item.active !== false ? (
          <div className="drawer-footer">
            <div className="drawer-footer__actions">
              <button
                type="button"
                className="button button--secondary"
                data-testid="inventory-adjust-open"
                onClick={startCounting}
              >
                {labelFor("action", "stock_count")}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
