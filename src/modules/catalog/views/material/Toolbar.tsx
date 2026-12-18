import type { ReactNode } from "react";
import { CatalogToolbar, useCreateDrawer } from "../CatalogToolbar.tsx";
import { Drawer } from "../../../platform/public.ts";
import type { CatalogActionData } from "../catalog-action.ts";
import { TERM } from "../labels.ts";
import { MaterialForm } from "./Drawers.tsx";

export function MaterialToolbar({
  actionData,
  query,
  onQuery,
  canCreate,
  exportAction,
}: {
  actionData: CatalogActionData | undefined;
  query: string;
  onQuery: (query: string) => void;
  canCreate: boolean;
  exportAction?: ReactNode;
}) {
  const { open, openCreate, closeCreate } = useCreateDrawer(actionData);

  return (
    <CatalogToolbar
      searchLabel="Tìm kiếm vật tư"
      placeholder="Tìm vật tư..."
      query={query}
      onQuery={onQuery}
    >
      {exportAction}
      {canCreate ? (
        <button
          type="button"
          className="button button--primary"
          onClick={openCreate}
          data-testid="open-create-material"
        >
          {TERM.create_material}
        </button>
      ) : null}
      <Drawer isOpen={open} title={TERM.create_material} onClose={closeCreate}>
        <MaterialForm
          scope="create-material"
          intent="create_material"
          material={null}
          onCancel={closeCreate}
        />
      </Drawer>
    </CatalogToolbar>
  );
}
