import type { CatalogIntentTable } from "../catalog-intent.ts";

function employeePayload(form: FormData): string {
  return JSON.stringify({
    name: String(form.get("name") ?? ""),
    fullName: String(form.get("fullName") ?? ""),
    phone: String(form.get("phone") ?? ""),
    role: String(form.get("role") ?? ""),
  });
}

export const employeeIntents: CatalogIntentTable = {
  unlock: {
    method: "POST",
    path: () => "/api/access/unlock",
    body: (form) => JSON.stringify({ phone: String(form.get("phone") ?? "") }),
  },
  create_employee: {
    method: "POST",
    path: () => "/api/access/employees",
    historyBase: "/api/access/employees",
    body: employeePayload,
  },
  update_employee_role: {
    method: "PATCH",
    path: (id) => `/api/access/employees/${id}`,
    historyBase: "/api/access/employees",
    body: (form) => JSON.stringify({ role: String(form.get("role") ?? "") }),
  },
  deactivate_employee: {
    method: "POST",
    path: (id) => `/api/access/employees/${id}/deactivate`,
    historyBase: "/api/access/employees",
  },
  reset_password: {
    method: "POST",
    path: (id) => `/api/access/employees/${id}/reset-password`,
    historyBase: "/api/access/employees",
  },
};
