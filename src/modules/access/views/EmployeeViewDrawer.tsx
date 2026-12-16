import type { EmployeeWithLockout } from "../model/employee.ts";
import { EMPLOYEE_LABEL, ROLE_LABEL } from "./labels.ts";

export function EmployeeViewDrawer({
  employee,
}: {
  employee: EmployeeWithLockout;
}) {
  return (
    <div className="drawer-view__body">
      <dl className="catalog-spec-grid">
        <dt>{EMPLOYEE_LABEL.phone_number}</dt>
        <dd className="num">{employee.phone}</dd>
        <dt>{EMPLOYEE_LABEL.role}</dt>
        <dd>{ROLE_LABEL[employee.role]}</dd>
        {employee.fullName ? (
          <>
            <dt>{EMPLOYEE_LABEL.employee_full_name}</dt>
            <dd>{employee.fullName}</dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}
