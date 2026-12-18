import { useState } from "react";

import {
  EMPLOYEE_LABEL,
  EmployeePanel,
  type EmployeeWithLockout,
} from "../../../access/public.ts";
import {
  Drawer,
  Pagination,
  matchesQuery,
  pillClassName,
  useTablePage,
} from "../../../platform/public.ts";
import { EmployeeManageDrawer, EmployeeRoleForm } from "./Drawers.tsx";

export function filterEmployees(
  employees: EmployeeWithLockout[],
  query: string,
): EmployeeWithLockout[] {
  return employees.filter((employee) =>
    matchesQuery(query, [employee.name, employee.fullName, employee.phone]),
  );
}

export function EmployeePage({
  employees,
  query,
  canEdit,
  canUnlock,
  canResetPassword,
}: {
  employees: EmployeeWithLockout[];
  query: string;
  canEdit: boolean;
  canUnlock: boolean;
  canResetPassword: boolean;
}) {
  const [drawer, setDrawer] = useState<{
    mode: "view" | "edit";
    employee: EmployeeWithLockout;
  } | null>(null);
  const visible = filterEmployees(employees, query);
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
  const view =
    drawer === null
      ? null
      : employees.find((employee) => employee.id === drawer.employee.id);

  return (
    <>
      <EmployeePanel
        employees={visible.slice(start, start + pageSize)}
        total={visible.length}
        wrapRef={wrapRef}
        padY={padY}
        pagination={
          <Pagination
            safePage={safePage}
            pageCount={pageCount}
            pageItems={pageItems}
            onPageChange={setPage}
          />
        }
        onSelect={(employee) => setDrawer({ mode: "view", employee })}
        canUnlock={canUnlock}
        canResetPassword={canResetPassword}
      />

      <Drawer
        isOpen={drawer !== null}
        title={drawer === null ? "" : drawer.employee.name}
        status={
          drawer?.mode === "view" ? (
            <span
              className={pillClassName(
                drawer.employee.isLocked
                  ? "locked"
                  : drawer.employee.status !== "active"
                    ? "inactive"
                    : "active",
              )}
            >
              {drawer.employee.isLocked
                ? EMPLOYEE_LABEL.locked
                : drawer.employee.status !== "active"
                  ? EMPLOYEE_LABEL.inactive
                  : EMPLOYEE_LABEL.active}
            </span>
          ) : undefined
        }
        onClose={() => setDrawer(null)}
      >
        {drawer?.mode === "edit" && view ? (
          <EmployeeRoleForm
            employee={view}
            onCancel={() =>
              setDrawer({ mode: "view", employee: drawer.employee })
            }
          />
        ) : drawer?.mode === "view" ? (
          <EmployeeManageDrawer
            employee={drawer.employee}
            canEdit={canEdit}
            canResetPassword={canResetPassword}
            onEdit={() =>
              setDrawer({ mode: "edit", employee: drawer.employee })
            }
          />
        ) : null}
      </Drawer>
    </>
  );
}
