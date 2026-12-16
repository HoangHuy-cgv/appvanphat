import { Form } from "react-router";

import type { PartnerRow } from "../../model/partner.ts";
import type { ProductRow } from "../../model/product.ts";
import { DrawerFooter } from "../../../platform/public.ts";
import { TERM } from "../labels.ts";
import { ProductFields } from "./Fields.tsx";

export function ProductForm({
  scope,
  intent,
  product,
  partners = [],
  onCancel,
}: {
  scope: string;
  intent: "create_product" | "update_product";
  product: ProductRow | null;
  partners?: readonly PartnerRow[];
  onCancel?: () => void;
}) {
  const creating = product === null;
  return (
    <Form method="post" className="partner-drawer-form" data-testid={scope}>
      <input type="hidden" name="intent" value={intent} />
      {product === null ? null : (
        <input type="hidden" name="id" value={product.id} />
      )}
      {product === null ? null : (
        <input type="hidden" name="updatedAt" value={product.updatedAt} />
      )}
      <div className="drawer-form__body">
        <ProductFields scope={scope} product={product} partners={partners} />
      </div>
      <DrawerFooter
        onCancel={onCancel}
        submitLabel={creating ? TERM.create_product : TERM.save}
        submitTestId={creating ? "create-product-submit" : "save-product"}
      />
    </Form>
  );
}
