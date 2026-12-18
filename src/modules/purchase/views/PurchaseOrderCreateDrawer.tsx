import { Fragment, useState } from "react";
import { labelFor } from "../../../labels/index.ts";
import {
  Drawer,
  formatGroupedInput,
  InlineField,
  parseGroupedInput,
} from "../../platform/public.ts";
import {
  rankFilmStockForWidth,
  toQuantity,
  type AvailableFilmStock,
} from "../../supply/public.ts";
import { PurchaseDesignThumb, PurchaseLedgerRows } from "./drawer-shared.tsx";
import { formatMoney, formatNumber } from "./format.ts";
import {
  materialsForSupplier,
  orderFilmSuppliers,
  stockMaterialSuppliers,
} from "./supplier-groups.ts";
import type { MaterialOption, SupplierOption } from "./types.ts";

type CreateOrderLineItem = {
  materialId: string;
  quantity: string;
  unitPrice: string;
  name?: string | undefined;
  kind?: "printed_film" | "plain_film" | "accessory" | "pouch" | undefined;
  salesOrderLineId?: string | undefined;
  productId?: string | undefined;
};

export function PurchaseOrderCreateDrawer({
  isOpen,
  origin,
  salesOrderId,
  customerName,
  orderType,
  route,
  designFileKey,
  webWidthMm,
  initialLines,
  suppliers,
  materials,
  availableFilmStock = [],
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  origin: "order" | "stock";
  salesOrderId?: string | undefined;
  customerName?: string | undefined;
  orderType?: "new_print" | "reprint" | "reprint_edit" | null | undefined;
  route?: "in_house" | "combine" | "trading" | null | undefined;
  designFileKey?: string | null | undefined;
  webWidthMm?: number | null | undefined;
  initialLines?:
    | Array<{
        materialId?: string | null | undefined;
        quantity: string;
        unitPrice: string;
        name?: string | undefined;
        kind?:
          "printed_film" | "plain_film" | "accessory" | "pouch" | undefined;
        salesOrderLineId?: string | undefined;
        productId?: string | undefined;
      }>
    | undefined;
  suppliers: SupplierOption[];
  materials: MaterialOption[];
  availableFilmStock?: AvailableFilmStock[];
  onClose: () => void;
  onSubmit: (payload: {
    origin: "order" | "stock";
    salesOrderId?: string | undefined;
    supplierId: string;
    unit?: "van_phat" | "blowing_machine" | undefined;
    note?: string | undefined;
    lines: Array<{
      kind: "printed_film" | "plain_film" | "accessory" | "pouch";
      materialId?: string | null | undefined;
      salesOrderLineId?: string | null | undefined;
      quantity: number;
      unitPrice: number;
      unit?: "meter" | "kg" | "piece" | "roll" | undefined;
    }>;
  }) => Promise<void>;
}) {
  const chips =
    origin === "order"
      ? orderFilmSuppliers(suppliers)
      : stockMaterialSuppliers(suppliers);
  const [supplierId, setSupplierId] = useState(chips[0]?.id ?? "");
  const [supplierLocked, setSupplierLocked] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const activeSupplier =
    chips.find((supplier) => supplier.id === supplierId) ?? null;
  const scopedMaterials =
    origin === "stock" && activeSupplier !== null
      ? materialsForSupplier(activeSupplier.name, materials)
      : materials;

  const buildInitialLines = (): CreateOrderLineItem[] => {
    if (initialLines && initialLines.length > 0) {
      return initialLines.map((l) => ({
        materialId: l.materialId ?? "",
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        name: l.name,
        kind: l.kind,
        salesOrderLineId: l.salesOrderLineId,
        productId: l.productId,
      }));
    }
    const firstMat = scopedMaterials[0];
    return firstMat
      ? [
          {
            materialId: firstMat.id,
            quantity: "1000",
            unitPrice: "50000",
            name: firstMat.name,
          },
        ]
      : [];
  };

  const [lines, setLines] = useState<CreateOrderLineItem[]>(buildInitialLines);

  if (!isOpen) return null;

  const lockSupplier = () => {
    if (origin === "stock") setSupplierLocked(true);
  };

  const handleSelectSupplier = (id: string) => {
    if (supplierLocked) return;
    setSupplierId(id);
    if (origin === "stock") {
      const next = suppliers.find((supplier) => supplier.id === id) ?? null;
      const scoped =
        next === null ? materials : materialsForSupplier(next.name, materials);
      const firstMat = scoped[0];
      setLines(
        firstMat
          ? [
              {
                materialId: firstMat.id,
                quantity: "1000",
                unitPrice: "50000",
                name: firstMat.name,
              },
            ]
          : [],
      );
    }
  };

  const handleAddLine = () => {
    const firstMat = scopedMaterials[0];
    if (!firstMat) return;
    lockSupplier();
    setLines((prev) => [
      ...prev,
      {
        materialId: firstMat.id,
        quantity: "1000",
        unitPrice: "50000",
        name: firstMat.name,
      },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleLineChange = (
    index: number,
    key: "materialId" | "quantity" | "unitPrice",
    value: string,
  ) => {
    lockSupplier();
    setLines((prev) =>
      prev.map((line, idx) => {
        if (idx !== index) return line;
        if (key === "materialId") {
          const mat = materials.find((m) => m.id === value);
          return { ...line, materialId: value, name: mat?.name ?? "" };
        }
        return { ...line, [key]: parseGroupedInput(value, true) };
      }),
    );
  };

  const handleSubmit = async () => {
    if (!supplierId) {
      setErrorMsg(labelFor("error", "supplier_required"));
      return;
    }
    if (lines.length === 0) {
      setErrorMsg(labelFor("error", "purchase_lines_required"));
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg("");

      const payloadLines = lines.map((l) => {
        const mat = materials.find((m) => m.id === l.materialId);
        const qty = Number(l.quantity);
        const price = Number(l.unitPrice);

        if (origin === "order") {
          return {
            kind: l.kind ?? ("printed_film" as const),
            salesOrderLineId: l.salesOrderLineId ?? null,
            productId: l.productId ?? null,
            materialId: l.kind === "pouch" ? null : l.materialId || null,
            quantity: qty,
            unitPrice: price,
          };
        }

        const isFilm = mat?.group === "film";
        const kind = isFilm ? ("plain_film" as const) : ("accessory" as const);
        return {
          kind,
          materialId: l.materialId,
          unit: mat?.unit ?? "kg",
          quantity: qty,
          unitPrice: price,
        };
      });

      await onSubmit({
        origin,
        salesOrderId: origin === "order" ? salesOrderId : undefined,
        supplierId,
        unit: origin === "order" ? "van_phat" : undefined,
        note: note.trim() || undefined,
        lines: payloadLines,
      });
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error");
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const goodsTotal = lines.reduce(
    (acc, l) => acc + Number(l.quantity) * Number(l.unitPrice),
    0,
  );
  const vatTotal = Math.round(goodsTotal * 0.08);
  const grandTotal = goodsTotal + vatTotal;
  const showFilmStock =
    (origin === "order" || lines.some((l) => l.kind === "printed_film")) &&
    availableFilmStock.length > 0;
  const rankedFilmStock = showFilmStock
    ? rankFilmStockForWidth(availableFilmStock, webWidthMm ?? 0)
    : [];

  return (
    <Drawer
      isOpen={isOpen}
      title={labelFor("action", "create_purchase_order")}
      status={
        origin === "order" && customerName ? (
          <span className="pill pill--info">{customerName}</span>
        ) : null
      }
      subtitle={
        origin === "order" && (orderType || route) ? (
          <div className="order-drawer-meta" data-testid="po-create-meta">
            {orderType ? (
              <Fragment>
                <span
                  className={`order-type-text order-type-text--${orderType}`}
                >
                  {labelFor("order_type", orderType)}
                </span>
                {route ? (
                  <span className="order-drawer-meta__sep" aria-hidden="true">
                    ·
                  </span>
                ) : null}
              </Fragment>
            ) : null}
            {route ? <span>{labelFor("route", route)}</span> : null}
          </div>
        ) : undefined
      }
      onClose={onClose}
    >
      <div className="purchase-drawer-body">
        <div
          className={
            origin === "order"
              ? "quote-chips-3"
              : "quote-chips-4 purchase-supplier-chips"
          }
          role="group"
          aria-label={labelFor("entity", "supplier")}
        >
          {chips.map((supplier) => {
            const selected = supplier.id === supplierId;
            const locked = supplierLocked && !selected;
            return (
              <button
                key={supplier.id}
                type="button"
                data-testid={`po-supplier-chip-${supplier.id}`}
                className={`quote-chip${selected ? " is-on" : ""}${locked ? " is-locked" : ""}`}
                disabled={locked ? true : undefined}
                onClick={() => handleSelectSupplier(supplier.id)}
                title={supplier.name}
              >
                {supplier.name}
              </button>
            );
          })}
        </div>
        {supplierLocked ? (
          <div className="purchase-supplier-unlock">
            <button
              type="button"
              className="purchase-unlock-link"
              data-testid="po-unlock-supplier"
              onClick={() => setSupplierLocked(false)}
            >
              Đổi NCC
            </button>
          </div>
        ) : null}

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
                {origin === "stock" && lines.length > 1 ? (
                  <th scope="col"></th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => {
                const qtyNum = Number(line.quantity);
                const priceNum = Number(line.unitPrice);
                const lineTotal = qtyNum * priceNum;
                return (
                  <tr key={`line-${idx}`}>
                    <td>
                      {origin === "order" ? (
                        <span className="purchase-line-name">
                          {line.name ||
                            (materials.find((m) => m.id === line.materialId)
                              ?.name ??
                              labelFor("entity", "sales_order_line"))}
                        </span>
                      ) : (
                        <InlineField size="sm">
                          <select
                            className="inline-field__select"
                            value={line.materialId}
                            onChange={(e) =>
                              handleLineChange(
                                idx,
                                "materialId",
                                e.target.value,
                              )
                            }
                            aria-label={labelFor("entity", "material")}
                            data-testid={`po-line-material-${idx}`}
                          >
                            {scopedMaterials.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </InlineField>
                      )}
                    </td>
                    <td className="num purchase-cell--input-sm">
                      <InlineField size="sm">
                        <input
                          type="text"
                          className="inline-field__input num"
                          inputMode="decimal"
                          placeholder={labelFor("field", "quantity")}
                          aria-label={labelFor("field", "quantity")}
                          value={formatGroupedInput(line.quantity, true)}
                          onChange={(e) =>
                            handleLineChange(idx, "quantity", e.target.value)
                          }
                          data-testid={`po-line-qty-${idx}`}
                        />
                      </InlineField>
                    </td>
                    <td className="num purchase-cell--input">
                      <InlineField size="sm">
                        <input
                          type="text"
                          className="inline-field__input num"
                          inputMode="decimal"
                          placeholder={labelFor("field", "unit_price")}
                          aria-label={labelFor("field", "unit_price")}
                          value={formatGroupedInput(line.unitPrice, true)}
                          onChange={(e) =>
                            handleLineChange(idx, "unitPrice", e.target.value)
                          }
                          data-testid={`po-line-price-${idx}`}
                        />
                      </InlineField>
                    </td>
                    <td className="num">{formatMoney(lineTotal)}</td>
                    {origin === "stock" && lines.length > 1 ? (
                      <td>
                        <button
                          type="button"
                          className="button button--ghost"
                          onClick={() => handleRemoveLine(idx)}
                          aria-label={labelFor("action", "bom_remove_line")}
                        >
                          ×
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {origin === "stock" ? (
          <button
            type="button"
            className="button button--ghost purchase-btn-inline purchase-btn--add"
            onClick={handleAddLine}
          >
            + {labelFor("action", "bom_add_line")}
          </button>
        ) : null}

        {showFilmStock ? (
          <section
            className="purchase-film-stock"
            data-testid="po-film-stock-panel"
          >
            <div className="purchase-film-stock__head">
              <span>Tồn màng nguyên liệu (van_phat)</span>
              {webWidthMm ? (
                <span className="purchase-film-stock__target">
                  Khổ cần: {webWidthMm}mm
                </span>
              ) : null}
            </div>
            <ul className="purchase-film-stock__list">
              {rankedFilmStock.map((item) => (
                <li
                  key={`${item.id}-${item.unit}`}
                  className={`purchase-film-stock__row${item.priority === "offcut" ? " is-offcut" : ""}`}
                >
                  <div className="purchase-film-stock__name">
                    <span>{item.name}</span>
                    {item.widthMm !== null ? (
                      <span className="purchase-film-stock__spec">
                        {item.widthMm}mm
                        {item.thicknessMic !== null
                          ? ` · ${item.thicknessMic}mic`
                          : ""}
                      </span>
                    ) : null}
                  </div>
                  <div className="purchase-film-stock__meta">
                    {item.priority === "offcut" ? (
                      <>
                        <span className="pill pill--warning">Cuộn dư</span>
                        <span className="pill pill--success">Ưu tiên dùng</span>
                      </>
                    ) : item.priority === "exact" ? (
                      <span className="pill pill--info">Đủ khổ</span>
                    ) : item.priority === "slit" ? (
                      <span className="pill pill--neutral">Có thể chia</span>
                    ) : item.isOffcut ? (
                      <span className="pill pill--warning">Cuộn dư</span>
                    ) : null}
                    <span className="purchase-film-stock__qty">
                      {formatNumber(toQuantity(item.quantityMicros))} m
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {origin === "order" ? (
          <div className="order-summary">
            <PurchaseDesignThumb designFileKey={designFileKey ?? null} />
            <div className="order-pay">
              <PurchaseLedgerRows
                subtotal={goodsTotal}
                vat={vatTotal}
                total={grandTotal}
                testPrefix="po-create"
              />
            </div>
          </div>
        ) : (
          <div className="order-pay-sheet order-pay-sheet--alone">
            <div className="order-pay">
              <PurchaseLedgerRows
                subtotal={goodsTotal}
                vat={vatTotal}
                total={grandTotal}
                testPrefix="po-create"
              />
            </div>
          </div>
        )}

        <label
          className="inline-row purchase-drawer-note"
          data-testid="po-note-strip"
        >
          <span className="inline-row__label">Ghi chú</span>
          <InlineField>
            <input
              type="text"
              className="inline-field__input"
              placeholder="Chỉ ghi ngoại lệ"
              aria-label="Ghi chú đơn mua"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </InlineField>
        </label>

        {errorMsg ? (
          <div className="strip strip--danger" role="alert">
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
          className="button button--primary"
          data-testid="po-create-submit-btn"
          onClick={handleSubmit}
          disabled={submitting}
        >
          {labelFor("action", "create_purchase_order")}
        </button>
      </div>
    </Drawer>
  );
}
