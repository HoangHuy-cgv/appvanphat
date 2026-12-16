import { useState } from "react";
import { labelFor } from "../../../labels/index.ts";
import {
  Drawer,
  formatGroupedInput,
  formatSmartDate,
  InlineField,
  parseGroupedInput,
} from "../../platform/public.ts";
import { errorText, formatQuantity } from "./format.ts";
import type { ProductionOptionsData } from "./types.ts";

export type CreatePayload = {
  origin: "sales" | "stock";
  salesOrderLineId?: string;
  productId?: string;
  quantity: number;
  laminateTargetMeters?: number;
  note?: string;
  reworkOfId?: string;
};

export type ReworkTarget = {
  orderId: string;
  salesOrderLineId: string;
  productName: string;
  quantity: number;
  unit: string;
  createdAt: string;
};

export function CreateWorkOrderDrawer({
  isOpen,
  options,
  rework,
  onClose,
  onCreate,
}: {
  isOpen: boolean;
  options: ProductionOptionsData;
  rework: ReworkTarget | null;
  onClose: () => void;
  onCreate: (payload: CreatePayload) => Promise<void>;
}) {
  const [origin, setOrigin] = useState<"sales" | "stock">("sales");
  const [lineId, setLineId] = useState(rework?.salesOrderLineId ?? "");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [laminateTarget, setLaminateTarget] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const lines = options.salesOrders.flatMap((order) =>
    order.lines.map((line) => ({ order, line })),
  );
  const selectedLine =
    lines.find((entry) => entry.line.id === lineId)?.line ?? null;
  const isRework = rework !== null;
  const showLaminate =
    isRework || selectedLine?.productGroup === "laminated_roll";
  const reasonMissing = isRework && note.trim() === "";
  const noteLabel = labelFor(
    "field",
    isRework ? "rework_reason" : "work_order_note",
  );

  const pickLine = (value: string) => {
    setLineId(value);
    const found = lines.find((entry) => entry.line.id === value);
    setQuantity(found === undefined ? "" : String(found.line.quantity));
    setLaminateTarget(
      found?.line.laminateTargetSuggestion === undefined ||
        found?.line.laminateTargetSuggestion === null
        ? ""
        : String(found.line.laminateTargetSuggestion),
    );
  };

  const submit = async () => {
    const amount = Number(parseGroupedInput(quantity, true));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(labelFor("error", "quantity_required"));
      return;
    }
    if (reasonMissing) {
      setError(labelFor("error", "missing_reason"));
      return;
    }
    if (!isRework && origin === "sales" && lineId === "") {
      setError(labelFor("error", "line_not_found"));
      return;
    }
    if (!isRework && origin === "stock" && productId === "") {
      setError(labelFor("error", "product_not_found"));
      return;
    }
    try {
      setPending(true);
      setError("");
      const laminateText = parseGroupedInput(laminateTarget, true).trim();
      await onCreate({
        origin,
        ...(origin === "sales" ? { salesOrderLineId: lineId } : { productId }),
        quantity: amount,
        ...(showLaminate && laminateText !== ""
          ? { laminateTargetMeters: Number(laminateText) }
          : {}),
        ...(note.trim() === "" ? {} : { note: note.trim() }),
        ...(rework === null ? {} : { reworkOfId: rework.orderId }),
      });
    } catch (failure) {
      setError(errorText(failure instanceof Error ? failure.message : ""));
    } finally {
      setPending(false);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      title={
        isRework
          ? labelFor("action", "rework")
          : labelFor("action", "create_work_order")
      }
      onClose={onClose}
    >
      <div className="drawer-view">
        <div className="drawer-view__body">
          {isRework ? (
            <div className="production-group">
              <dl className="property-list">
                <div className="property-item">
                  <dt>{labelFor("entity", "work_order")}</dt>
                  <dd data-testid="production-prior">
                    {`${formatSmartDate(rework.createdAt)} · ${formatQuantity(rework.quantity, rework.unit)}`}
                  </dd>
                </div>
                <div className="property-item">
                  <dt>{labelFor("entity", "product")}</dt>
                  <dd>{rework.productName}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="production-group">
              <div className="production-chip-row">
                <button
                  type="button"
                  className={`production-chip${origin === "sales" ? " is-on" : ""}`}
                  data-testid="production-create-origin-sales"
                  onClick={() => setOrigin("sales")}
                >
                  {labelFor("work_order_origin", "sales")}
                </button>
                <button
                  type="button"
                  className={`production-chip${origin === "stock" ? " is-on" : ""}`}
                  data-testid="production-create-origin-stock"
                  onClick={() => setOrigin("stock")}
                >
                  {labelFor("work_order_origin", "stock")}
                </button>
              </div>
            </div>
          )}
          <div className="production-group">
            <div className="inline-form">
              {isRework ? null : origin === "sales" ? (
                <label className="inline-row">
                  <span className="inline-row__label">
                    {labelFor("entity", "sales_order_line")}
                  </span>
                  <InlineField>
                    <select
                      className="inline-field__select"
                      data-testid="production-line-select"
                      aria-label={labelFor("entity", "sales_order_line")}
                      value={lineId}
                      onChange={(event) => pickLine(event.target.value)}
                    >
                      <option value="">
                        {labelFor("action", "pick_sales_line")}
                      </option>
                      {lines.map((entry) => (
                        <option key={entry.line.id} value={entry.line.id}>
                          {`${entry.order.customerName} · ${entry.line.productName} · ${formatQuantity(entry.line.quantity, entry.line.unit)}`}
                        </option>
                      ))}
                    </select>
                  </InlineField>
                </label>
              ) : (
                <label className="inline-row">
                  <span className="inline-row__label">
                    {labelFor("entity", "product")}
                  </span>
                  <InlineField>
                    <select
                      className="inline-field__select"
                      data-testid="production-product-select"
                      aria-label={labelFor("entity", "product")}
                      value={productId}
                      onChange={(event) => setProductId(event.target.value)}
                    >
                      <option value="">
                        {labelFor("action", "pick_product")}
                      </option>
                      {options.stockProducts.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name}
                        </option>
                      ))}
                    </select>
                  </InlineField>
                </label>
              )}
              <label className="inline-row">
                <span className="inline-row__label">
                  {labelFor("field", "quantity")}
                </span>
                <InlineField>
                  <input
                    className="inline-field__input num"
                    data-testid="production-quantity"
                    aria-label={labelFor("field", "quantity")}
                    placeholder={labelFor("field", "quantity")}
                    inputMode="decimal"
                    value={formatGroupedInput(quantity, true)}
                    onChange={(event) =>
                      setQuantity(parseGroupedInput(event.target.value, true))
                    }
                  />
                </InlineField>
              </label>
              {showLaminate ? (
                <label className="inline-row">
                  <span className="inline-row__label">
                    {labelFor("field", "laminate_target")}
                  </span>
                  <InlineField>
                    <input
                      className="inline-field__input num"
                      data-testid="production-create-laminate"
                      aria-label={labelFor("field", "laminate_target")}
                      placeholder={labelFor("field", "laminate_target")}
                      inputMode="decimal"
                      value={formatGroupedInput(laminateTarget, true)}
                      onChange={(event) =>
                        setLaminateTarget(
                          parseGroupedInput(event.target.value, true),
                        )
                      }
                    />
                  </InlineField>
                </label>
              ) : null}
              <label className="inline-row inline-row--top">
                <span className="inline-row__label">{noteLabel}</span>
                <InlineField className="inline-field--multiline">
                  <textarea
                    className="inline-field__textarea"
                    data-testid="production-note"
                    aria-label={noteLabel}
                    placeholder={noteLabel}
                    rows={2}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </InlineField>
              </label>
            </div>
            {error === "" ? null : (
              <p
                role="alert"
                className="production-alert"
                data-testid="production-alert"
              >
                {error}
              </p>
            )}
          </div>
        </div>
        <div className="drawer-footer">
          <button
            type="button"
            className="button button--secondary"
            onClick={onClose}
          >
            {labelFor("action", "cancel")}
          </button>
          <button
            type="button"
            className="button button--primary"
            data-testid="production-create-save"
            disabled={pending || reasonMissing}
            onClick={submit}
          >
            {labelFor("action", "save")}
          </button>
        </div>
      </div>
    </Drawer>
  );
}
