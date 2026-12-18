import type { ReactNode } from "react";
import { EMPLOYEE_LABEL } from "../../../access/public.ts";
import { CatalogToolbar, useCreateDrawer } from "../CatalogToolbar.tsx";
import { Drawer } from "../../../platform/public.ts";
import type { CatalogActionData } from "../catalog-action.ts";
import { EmployeeCreateForm } from "./Drawers.tsx";

export function EmployeeToolbar({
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
      searchLabel="Tìm kiếm nhân viên"
      placeholder="Tìm nhân viên, SĐT..."
      query={query}
      onQuery={onQuery}
    >
      {exportAction}
      {canCreate ? (
        <button
          type="button"
          className="button button--primary"
          onClick={openCreate}
          data-testid="open-create-employee"
        >
          {EMPLOYEE_LABEL.create_employee}
        </button>
      ) : null}
      <Drawer
        isOpen={open}
        title={EMPLOYEE_LABEL.create_employee}
        onClose={closeCreate}
      >
        <EmployeeCreateForm onCancel={closeCreate} />
      </Drawer>
    </CatalogToolbar>
  );
}
