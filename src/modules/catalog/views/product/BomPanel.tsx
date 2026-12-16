import { useState } from "react";
import { Form } from "react-router";

import {
  formatGroupedInput,
  InlineField,
  parseGroupedInput,
} from "../../../platform/public.ts";
import type { MaterialRow } from "../../model/material.ts";
import { bomUnits, type BomLineRow } from "../../model/bom.ts";
import type { ProductRow } from "../../model/product.ts";
import { BOM_UNIT_LABEL, LABEL, TERM } from "../labels.ts";

type BomDraft = { materialId: string; quantity: string };

function bomDraft(lines: readonly BomLineRow[]): BomDraft[] {
  if (lines.length === 0) return [{ materialId: "", quantity: "" }];
  return lines.map((line) => ({
    materialId: line.materialId,
    quantity: line.quantity,
  }));
}

function bomSignature(lines: readonly BomLineRow[]): string {
  return lines
    .map((line) => `${line.materialId}:${line.quantityMicros}`)
    .join("|");
}

function bomUnitText(group: ProductRow["productGroup"]): string {
  const units = bomUnits(group);
  return `${BOM_UNIT_LABEL[units.quantity]}/${BOM_UNIT_LABEL[units.per]}`;
}

function BomLineList({ product }: { product: ProductRow }) {
  const unit = bomUnitText(product.productGroup);
  if (product.bom.length === 0) {
    return (
      <p className="bom-empty" data-testid="bom-empty">
        {TERM.bom_empty}
      </p>
    );
  }
  return (
    <ul className="bom-lines" data-testid="bom-lines">
      {product.bom.map((line) => (
        <li
          className="bom-line"
          key={line.materialId}
          data-testid="bom-line"
          data-material-code={line.code}
          data-quantity={line.quantity}
        >
          <span className="bom-line__name">
            <span>{line.name}</span>
            <code className="bom-line__code">{line.code}</code>
          </span>
          <span className="bom-line__qty">
            {formatGroupedInput(line.quantity, true)} {unit}
          </span>
        </li>
      ))}
    </ul>
  );
}

function BomEditor({
  product,
  materials,
}: {
  product: ProductRow;
  materials: MaterialRow[];
}) {
  const [lines, setLines] = useState<BomDraft[]>(() => bomDraft(product.bom));
  const unit = bomUnitText(product.productGroup);
  const update = (index: number, patch: Partial<BomDraft>) =>
    setLines((current) =>
      current.map((line, at) => (at === index ? { ...line, ...patch } : line)),
    );
  const stored = lines.filter((line) => line.materialId !== "");
  return (
    <Form method="post" className="bom-editor" data-testid="bom-editor">
      <input type="hidden" name="intent" value="save_bom" />
      <input type="hidden" name="id" value={product.id} />
      <input type="hidden" name="bom" value={JSON.stringify(stored)} />
      {lines.map((line, index) => (
        <div className="bom-editor__row" key={index}>
          <InlineField size="sm">
            <select
              className="inline-field__select"
              name={`material-${index}`}
              value={line.materialId}
              aria-label={LABEL.material}
              onChange={(event) =>
                update(index, { materialId: event.target.value })
              }
              data-testid={`bom-material-${index}`}
            >
              <option value="">Chọn vật tư…</option>
              {materials.map((material) => (
                <option key={material.id} value={material.id}>
                  {material.name}
                </option>
              ))}
            </select>
          </InlineField>
          <InlineField size="sm" suffix={unit}>
            <input
              className="inline-field__input num"
              name={`quantity-${index}`}
              value={formatGroupedInput(line.quantity, true)}
              inputMode="decimal"
              placeholder="0"
              aria-label={TERM.bom_quantity}
              onChange={(event) =>
                update(index, {
                  quantity: parseGroupedInput(event.target.value, true),
                })
              }
              data-testid={`bom-quantity-${index}`}
            />
          </InlineField>
          <button
            className="catalog-remove-btn"
            type="button"
            aria-label={TERM.bom_remove_line}
            title={TERM.bom_remove_line}
            onClick={() =>
              setLines((current) =>
                current.length === 1
                  ? [{ materialId: "", quantity: "" }]
                  : current.filter((_, at) => at !== index),
              )
            }
            data-testid={`bom-remove-${index}`}
          >
            ×
          </button>
        </div>
      ))}
      <div className="bom-editor__actions">
        <button
          className="button button--ghost"
          type="button"
          onClick={() =>
            setLines((current) => [
              ...current,
              { materialId: "", quantity: "" },
            ])
          }
          data-testid="bom-add-line"
        >
          + {TERM.bom_add_line}
        </button>
        <button
          className="button button--secondary"
          type="submit"
          data-testid="bom-save"
        >
          {TERM.bom_save}
        </button>
      </div>
    </Form>
  );
}

export function BomPanel({
  product,
  materials,
  canEditProduct,
}: {
  product: ProductRow;
  materials: MaterialRow[];
  canEditProduct: boolean;
}) {
  return (
    <div className="bom" data-testid="bom-panel">
      <h3 className="bom__title">{TERM.bom}</h3>
      <BomLineList product={product} />
      {canEditProduct ? (
        <BomEditor
          key={`${product.id}:${bomSignature(product.bom)}`}
          product={product}
          materials={materials}
        />
      ) : null}
    </div>
  );
}
