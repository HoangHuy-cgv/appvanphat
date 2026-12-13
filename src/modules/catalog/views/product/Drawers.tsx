import type { MaterialRow } from "../../model/material.ts";
import type { PartnerRow } from "../../model/partner.ts";
import type { ProductRow } from "../../model/product.ts";
import { labelFor } from "../../../../labels/index.ts";
import {
  ACCESSORY_STEP_LABEL,
  LABEL,
  POUCH_STYLE_LABEL,
  PRINT_TYPE_LABEL,
  PRODUCT_GROUP_LABEL,
  TERM,
} from "../labels.ts";
import { BomPanel } from "./BomPanel.tsx";
import { formatDong } from "../../../platform/public.ts";

export function ProductViewDrawer({
  product,
  materials,
  partners = [],
  canEditProduct,
  onEdit,
}: {
  product: ProductRow;
  materials: MaterialRow[];
  partners?: readonly PartnerRow[];
  canEditProduct: boolean;
  onEdit: () => void;
}) {
  const owner = product.customerId
    ? partners.find((entry) => entry.id === product.customerId)
    : undefined;
  return (
    <div className="drawer-view">
      <div className="drawer-view__body">
        <div className="catalog-spec-tiers">
          <dl className="catalog-spec-grid">
            <dt>{TERM.selling_price}</dt>
            <dd className="num">
              {product.sellingPrice !== null &&
              product.sellingPrice !== undefined
                ? formatDong(product.sellingPrice)
                : "—"}
            </dd>
            {product.customerId ? (
              <>
                <dt>{LABEL.customer}</dt>
                <dd>{owner ? owner.name : product.customerId}</dd>
              </>
            ) : null}
            {product.pendingPlateFee > 0 ? (
              <>
                <dt>Phí khuôn</dt>
                <dd className="num">{formatDong(product.pendingPlateFee)}</dd>
              </>
            ) : null}
          </dl>

          <hr className="catalog-spec-divider" />

          <dl className="catalog-spec-grid">
            <dt>{TERM.product_name}</dt>
            <dd>{product.name}</dd>
            <dt>{TERM.print_type}</dt>
            <dd>{PRINT_TYPE_LABEL[product.printType]}</dd>
            <dt>{TERM.pouch_style}</dt>
            <dd>
              {product.pouchStyle ? POUCH_STYLE_LABEL[product.pouchStyle] : "—"}
            </dd>
            {product.materialSpec && product.bom.length === 0 ? (
              <>
                <dt>{TERM.material_spec_product_ref}</dt>
                <dd>{product.materialSpec}</dd>
              </>
            ) : null}
            {product.webWidthMm !== null || product.finishedWidthMm !== null ? (
              <>
                <dt>Khổ màng / TP</dt>
                <dd className="num">
                  {product.webWidthMm ?? "—"} / {product.finishedWidthMm ?? "—"}{" "}
                  mm
                </dd>
              </>
            ) : null}
            {product.lanes !== null && product.lanes !== undefined ? (
              <>
                <dt>{labelFor("field", "lanes")}</dt>
                <dd className="num">{product.lanes}</dd>
              </>
            ) : null}
            {product.accessorySteps.length > 0 ? (
              <>
                <dt>Bước phụ kiện</dt>
                <dd>
                  {product.accessorySteps
                    .map((step) => ACCESSORY_STEP_LABEL[step])
                    .join(", ")}
                </dd>
              </>
            ) : null}
            <dt>{TERM.product_group}</dt>
            <dd>{PRODUCT_GROUP_LABEL[product.productGroup]}</dd>
          </dl>
        </div>

        <BomPanel
          product={product}
          materials={materials}
          canEditProduct={canEditProduct}
        />
      </div>

      {canEditProduct ? (
        <div className="drawer-footer">
          <button
            type="button"
            className="button button--primary"
            onClick={onEdit}
          >
            Sửa thông số
          </button>
        </div>
      ) : null}
    </div>
  );
}
