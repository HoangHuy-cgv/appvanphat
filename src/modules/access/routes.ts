import type { ApiGateEntry, ApiRoute } from "../platform/public.ts";
import {
  handleAuth,
  isRecord,
  jsonResponse,
  readSession,
  routeParam,
} from "../platform/public.ts";
import { openDevSession } from "./service/dev-session.ts";
import {
  checkAction,
  listEmployees,
  readEmployeeByUserId,
  readMe,
} from "./service/employee.ts";
import {
  createEmployeeMaster,
  deactivateEmployeeMaster,
  employeeHistory,
  resetEmployeePassword,
  updateEmployeeRole,
} from "./service/employee-master.ts";
import {
  clearPasswordChangeRequired,
  passwordGuard,
  passwordTooWeak,
  WEAK_PASSWORD,
} from "./service/password.ts";
import { signIn } from "./service/sign-in.ts";
import { unlockAccount } from "./service/unlock.ts";

export const gates: ApiGateEntry[] = [
  { path: "/api/access/*", handler: passwordGuard },
];

export const routes: ApiRoute[] = [
  {
    method: "POST",
    path: "/api/auth/sign-in/phone-number",
    access: "public",
    handler: (c) => signIn(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/auth/change-password",
    access: "authenticated",
    handler: async (c) => {
      const actor = await readSession(c.env, c.req.raw);
      if (!actor) return handleAuth(c.env, c.req.raw);
      const active = await readEmployeeByUserId(c.env, actor.userId);
      if (!active) return jsonResponse({ error: "inactive_employee" }, 403);
      const raw = c.req.raw;
      let body: Record<string, unknown> | null = null;
      try {
        const parsed: unknown = await raw.clone().json();
        if (isRecord(parsed)) {
          body = parsed;
        }
      } catch {
        body = null;
      }
      if (passwordTooWeak(body?.newPassword)) {
        return jsonResponse({ error: WEAK_PASSWORD }, 400);
      }
      const authRequest =
        body === null
          ? raw
          : new Request(raw, {
              body: JSON.stringify({ ...body, revokeOtherSessions: true }),
            });
      const response = await handleAuth(c.env, authRequest);
      if (response.ok)
        await clearPasswordChangeRequired(c.env, actor.userId, actor);
      return response;
    },
  },
  {
    method: "GET",
    path: "/api/access/me",
    access: "authenticated",
    handler: (c) => readMe(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/dev/session",
    access: "public",
    handler: (c) => openDevSession(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/access/employees",
    access: "employee",
    handler: (c) => listEmployees(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/access/employees",
    access: "employee",
    handler: (c) => createEmployeeMaster(c.env, c.req.raw),
  },
  {
    method: "PATCH",
    path: "/api/access/employees/:id",
    access: "employee",
    handler: (c) => updateEmployeeRole(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/access/employees/:id/deactivate",
    access: "employee",
    handler: (c) =>
      deactivateEmployeeMaster(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/access/employees/:id/reset-password",
    access: "employee",
    handler: (c) =>
      resetEmployeePassword(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/access/employees/:id/history",
    access: "employee",
    handler: (c) => employeeHistory(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/access/check-action",
    access: "employee",
    handler: (c) => checkAction(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/access/unlock",
    access: "employee",
    handler: (c) => unlockAccount(c.env, c.req.raw),
  },
];
