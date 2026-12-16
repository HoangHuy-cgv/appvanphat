import type { EmployeeRole } from "./roles.ts";

export const EMPLOYEE_STATUSES = ["active", "inactive"] as const;

export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export function parseEmployeeStatus(value: unknown): EmployeeStatus {
  if (value === "active" || value === "inactive") return value;
  throw new Error(
    `an employee status is active or inactive, not ${String(value)}`,
  );
}

export type EmployeeWithLockout = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  phone: string;
  role: EmployeeRole;
  status: EmployeeStatus;
  isLocked: boolean;
};
