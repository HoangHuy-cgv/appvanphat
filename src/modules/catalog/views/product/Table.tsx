import type { RefObject } from "react";

import type { ProductRow } from "../../model/product.ts";
import { labelFor } from "../../../../labels/index.ts";
import { CatalogTable } from "../../../platform/public.ts";
import {
  ACCESSORY_STEP_LABEL,
  LABEL,
  PRODUCT_GROUP_LABEL,
  TERM,
} from "../labels.ts";

export function ProductTable({
  products,
  total,
  wrapRef,
  padY,
  onSelect,
}: {
  products: ProductRow[];
  total: number;
  wrapRef: RefObject<HTMLDivElement | null>;
  padY: number;
  onSelect: (product: ProductRow) => void;
}) {
  return (
    <CatalogTable
      testId="product-list"
      wrapRef={wrapRef}
      padY={padY}
      total={total}
      label="Danh sách sản phẩm"
      headers={[
        <th scope="col" key="product">
          {LABEL.product}
        </th>,
        <th scope="col" key="product-group">
          {TERM.product_group}
        </th>,
        <th scope="col" key="lanes" className="center">
          {labelFor("field", "lanes")}
        </th>,
        <th scope="col" key="accessory-step">
          Bước phụ kiện
        </th>,
      ]}
      colgroup={
        <colgroup>
          <col style={{ width: "38%" }} />
          <col style={{ width: "22%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "28%" }} />
        </colgroup>
      }
    >
      {products.map((product) => {
        const stepsLabel =
          product.accessorySteps.length === 0
            ? null
            : product.accessorySteps
                .map((step) => ACCESSORY_STEP_LABEL[step])
                .join(", ");
        return (
          <tr
            key={product.id}
            className="catalog-table__row"
            data-testid="product-row"
            data-product-code={product.code}
            data-product-id={product.id}
            data-product-group={product.productGroup}
            data-lanes={product.lanes ?? ""}
            data-accessory-steps={product.accessorySteps.join(",")}
            onClick={() => onSelect(product)}
          >
            <td title={product.name}>
              <span className="cell-primary">{product.name}</span>
            </td>
            <td>{PRODUCT_GROUP_LABEL[product.productGroup]}</td>
            <td className="center">
              <span
                data-testid="product-lanes"
                className={product.lanes == null ? "cell-faint" : undefined}
              >
                {product.lanes ?? "—"}
              </span>
            </td>
            <td title={stepsLabel ?? undefined}>
              <span
                data-testid="product-accessory-steps"
                className={stepsLabel === null ? "cell-faint" : undefined}
              >
                {stepsLabel ?? "—"}
              </span>
            </td>
          </tr>
        );
      })}
    </CatalogTable>
  );
}
