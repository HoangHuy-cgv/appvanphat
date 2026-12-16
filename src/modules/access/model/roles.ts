import { labelMap } from "../../../labels/index.ts";

export const ROLE_CODES = [
  "director",
  "workshop_manager",
  "accountant",
  "sales",
] as const;

export type Role = (typeof ROLE_CODES)[number];

export function parseRoleCode(value: unknown): Role {
  const found = ROLE_CODES.find((role) => role === value);
  if (found === undefined) throw new Error(`${String(value)} is not a role`);
  return found;
}

export const FACTORY_ROLE_CODES = ["technician", "worker"] as const;

export type FactoryRole = (typeof FACTORY_ROLE_CODES)[number];

export type EmployeeRole = Role | FactoryRole;

export function isFactoryRole(value: unknown): value is FactoryRole {
  return (FACTORY_ROLE_CODES as readonly unknown[]).includes(value);
}

export function parseEmployeeRoleCode(value: unknown): EmployeeRole {
  if (isFactoryRole(value)) return value;
  return parseRoleCode(value);
}

export const ASSIGNABLE_ROLES: readonly Role[] = [
  "workshop_manager",
  "accountant",
  "sales",
];

export const ROLE_RANK: Record<Role, number> = {
  director: 1,
  workshop_manager: 2,
  accountant: 3,
  sales: 4,
};

export const ROLE_LABEL: Record<EmployeeRole, string> = labelMap("role");

export const SCREEN_CODES = [
  "catalog",
  "quotations",
  "sales",
  "purchase",
  "inventory",
  "delivery",
  "production",
  "money",
  "blowing",
] as const;

export type ScreenCode = (typeof SCREEN_CODES)[number];

export const SCREEN_LABEL: Record<ScreenCode, string> = labelMap("screen");

export const SCREEN_ACCESS: Record<ScreenCode, readonly Role[]> = {
  catalog: ["director", "workshop_manager", "accountant", "sales"],
  quotations: ["director", "workshop_manager", "sales", "accountant"],
  sales: ["director", "workshop_manager", "sales", "accountant"],
  purchase: ["director", "accountant"],
  inventory: ["director", "accountant"],
  delivery: ["director", "accountant"],
  production: ["director", "workshop_manager", "accountant"],
  money: ["director", "accountant"],
  blowing: ["director", "accountant"],
};

export function canOpenScreen(role: Role, screen: ScreenCode): boolean {
  return (SCREEN_ACCESS[screen] as readonly Role[]).includes(role);
}
