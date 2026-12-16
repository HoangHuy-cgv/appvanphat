import { apiFetch, readJson } from "../../platform/public.ts";

import type { EmployeeWithLockout } from "../model/employee.ts";

const EMPLOYEES_ROUTE = "/api/access/employees";

export async function loadEmployees(): Promise<EmployeeWithLockout[]> {
  const response = await apiFetch(EMPLOYEES_ROUTE);
  const body = await readJson<{ employees: EmployeeWithLockout[] }>(response);
  return body.employees;
}
