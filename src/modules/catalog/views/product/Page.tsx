import { useState } from "react";

import type { MaterialRow } from "../../model/material.ts";
import type { PartnerRow } from "../../model/partner.ts";
import type { ProductRow } from "../../model/product.ts";
import {
  Drawer,
  Pagination,
  matchesQuery,
  useTablePage,
} from "../../../platform/public.ts";
import { ProductViewDrawer } from "./Drawers.tsx";
import { ProductForm } from "./Form.tsx";
import { ProductTable } from "./Table.tsx";

export function filterProducts(
  products: ProductRow[],
  query: string,
): ProductRow[] {
  return products.filter((product) =>
    matchesQuery(query, [product.name, product.code]),
  );
}

export function ProductPage({
  products,
  materials,
  partners = [],
  query,
  canEdit,
}: {
  products: ProductRow[];
  materials: MaterialRow[];
  partners?: readonly PartnerRow[];
  query: string;
  canEdit: boolean;
}) {
  const [drawer, setDrawer] = useState<{
    mode: "view" | "edit";
    product: ProductRow;
  } | null>(null);
  const visible = filterProducts(products, query);
  const {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems,
  } = useTablePage(visible.length, query);
  const current =
    drawer === null
      ? null
      : (products.find((product) => product.id === drawer.product.id) ??
        drawer.product);

  return (
    <>
      <section className="catalog-section" data-testid="product-section">
        <ProductTable
          products={visible.slice(start, start + pageSize)}
          total={visible.length}
          wrapRef={wrapRef}
          padY={padY}
          onSelect={(product) => setDrawer({ mode: "view", product })}
        />
        <Pagination
          safePage={safePage}
          pageCount={pageCount}
          pageItems={pageItems}
          onPageChange={setPage}
        />
      </section>

      <Drawer
        isOpen={drawer !== null}
        title={drawer === null ? "" : drawer.product.name}
        onClose={() => setDrawer(null)}
      >
        {current !== null && drawer?.mode === "edit" ? (
          <ProductForm
            scope="edit-product"
            intent="update_product"
            product={current}
            partners={partners}
            onCancel={() =>
              setDrawer({ mode: "view", product: drawer.product })
            }
          />
        ) : current !== null && drawer?.mode === "view" ? (
          <ProductViewDrawer
            product={current}
            materials={materials}
            partners={partners}
            canEditProduct={canEdit}
            onEdit={() => setDrawer({ mode: "edit", product: drawer.product })}
          />
        ) : null}
      </Drawer>
    </>
  );
}
