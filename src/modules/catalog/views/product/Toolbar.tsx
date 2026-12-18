import type { ReactNode } from "react";
import type { PartnerRow } from "../../model/partner.ts";
import { CatalogToolbar, useCreateDrawer } from "../CatalogToolbar.tsx";
import { Drawer } from "../../../platform/public.ts";
import type { CatalogActionData } from "../catalog-action.ts";
import { TERM } from "../labels.ts";
import { ProductForm } from "./Form.tsx";

export function ProductToolbar({
  actionData,
  query,
  onQuery,
  canCreate,
  exportAction,
  partners = [],
}: {
  actionData: CatalogActionData | undefined;
  query: string;
  onQuery: (query: string) => void;
  canCreate: boolean;
  exportAction?: ReactNode;
  partners?: readonly PartnerRow[];
}) {
  const { open, openCreate, closeCreate } = useCreateDrawer(actionData);

  return (
    <CatalogToolbar
      searchLabel="Tìm kiếm sản phẩm"
      placeholder="Tìm sản phẩm..."
      query={query}
      onQuery={onQuery}
    >
      {exportAction}
      {canCreate ? (
        <button
          type="button"
          className="button button--primary"
          onClick={openCreate}
          data-testid="open-create-product"
        >
          {TERM.create_product}
        </button>
      ) : null}
      <Drawer isOpen={open} title={TERM.create_product} onClose={closeCreate}>
        <ProductForm
          scope="create-product"
          intent="create_product"
          product={null}
          partners={partners}
          onCancel={closeCreate}
        />
      </Drawer>
    </CatalogToolbar>
  );
}
