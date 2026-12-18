import type { ReactNode } from "react";
import type { PartnerRow } from "../../model/partner.ts";
import { CatalogToolbar, useCreateDrawer } from "../CatalogToolbar.tsx";
import { Drawer } from "../../../platform/public.ts";
import type { CatalogActionData } from "../catalog-action.ts";
import { TERM } from "../labels.ts";
import { PrintToolForm, printToolCustomers } from "./Drawers.tsx";

export function PrintToolToolbar({
  actionData,
  query,
  onQuery,
  canCreate,
  exportAction,
  partners,
}: {
  actionData: CatalogActionData | undefined;
  query: string;
  onQuery: (query: string) => void;
  canCreate: boolean;
  exportAction?: ReactNode;
  partners: PartnerRow[];
}) {
  const { open, openCreate, closeCreate } = useCreateDrawer(actionData);

  return (
    <CatalogToolbar
      searchLabel="Tìm kiếm trục in"
      placeholder={`Tìm ${TERM.print_tool_code.toLowerCase()}...`}
      query={query}
      onQuery={onQuery}
    >
      {exportAction}
      {canCreate ? (
        <button
          type="button"
          className="button button--primary"
          onClick={openCreate}
          data-testid="open-create-print-tool"
        >
          {TERM.create_print_tool}
        </button>
      ) : null}
      <Drawer
        isOpen={open}
        title={TERM.create_print_tool}
        onClose={closeCreate}
      >
        <PrintToolForm
          scope="create-print-tool"
          intent="create_print_tool"
          tool={null}
          customers={printToolCustomers(partners, null)}
          onCancel={closeCreate}
        />
      </Drawer>
    </CatalogToolbar>
  );
}
