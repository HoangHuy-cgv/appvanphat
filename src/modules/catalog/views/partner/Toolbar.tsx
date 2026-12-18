import type { ReactNode } from "react";
import { CatalogToolbar, useCreateDrawer } from "../CatalogToolbar.tsx";
import { Drawer } from "../../../platform/public.ts";
import type { CatalogActionData } from "../catalog-action.ts";
import { TERM } from "../labels.ts";
import { PartnerForm } from "./Form.tsx";

export function PartnerToolbar({
  actionData,
  query,
  onQuery,
  canCreate,
  exportAction,
  canEditCustomer = true,
  canEditSupplier = true,
  isSales = false,
  salespeople,
}: {
  actionData: CatalogActionData | undefined;
  query: string;
  onQuery: (query: string) => void;
  canCreate: boolean;
  exportAction?: ReactNode;
  canEditCustomer?: boolean;
  canEditSupplier?: boolean;
  isSales?: boolean;
  salespeople: { id: string; name: string }[];
}) {
  const { open, openCreate, closeCreate } = useCreateDrawer(actionData);

  return (
    <CatalogToolbar
      searchLabel="Tìm kiếm đối tác"
      placeholder="Tìm đối tác, mã, MST..."
      query={query}
      onQuery={onQuery}
    >
      {exportAction}
      {canCreate ? (
        <button
          type="button"
          className="button button--primary"
          onClick={openCreate}
          data-testid="open-create-partner"
        >
          {TERM.create_partner}
        </button>
      ) : null}
      <Drawer isOpen={open} title={TERM.create_partner} onClose={closeCreate}>
        <PartnerForm
          scope="create-partner"
          intent="create_partner"
          partner={null}
          salespeople={salespeople}
          canEditCustomer={canEditCustomer}
          canEditSupplier={canEditSupplier}
          isSales={isSales}
          onCancel={closeCreate}
        />
      </Drawer>
    </CatalogToolbar>
  );
}
