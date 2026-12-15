import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Env } from "../../platform/public.ts";
import {
  isRecord,
  jsonResponse as json,
  readRequestJson,
  readSession,
  unauthorizedResponse as unauthorized,
} from "../../platform/public.ts";
import { ACTION_MATRIX, can, type ActionCode } from "../model/permissions.ts";
import {
  isFactoryRole,
  parseEmployeeRoleCode,
  parseRoleCode,
  ROLE_LABEL,
  SCREEN_ACCESS,
  SCREEN_CODES,
  type EmployeeRole,
  type Role,
} from "../model/roles.ts";
import { maySeeEmployees } from "./employee-master.ts";
import { employee } from "../schema.ts";
import {
  parseEmployeeStatus,
  type EmployeeWithLockout,
} from "../model/employee.ts";
import { lockedPhonesInWindow, normalizePhone } from "./attempt.ts";
import { guardedAuthOf } from "./request-auth.ts";
import { resolveEmployeeSession } from "./session.ts";

type EmployeeRef = { id: string; name: string; role: Role };

type EmployeeNameRef = { id: string; name: string; role: EmployeeRole };

const UNLOCK_ACTION: ActionCode = "unlock_locked_account";

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { employee } });
}

export async function readMe(env: Env, request: Request): Promise<Response> {
  const guarded = guardedAuthOf(request);
  let row: { name: string; role: string; status: string } | undefined;
  if (guarded !== undefined) {
    if (guarded.actor === null || guarded.employee === null)
      return unauthorized();
    row = guarded.employee;
  } else {
    const actor = await readSession(env, request);
    if (!actor) return unauthorized();
    row = await dbFor(env)
      .select()
      .from(employee)
      .where(eq(employee.userId, actor.userId))
      .get();
    if (!row) return unauthorized();
  }
  if (row.status !== "active") return json({ error: "inactive_employee" }, 403);
  if (isFactoryRole(row.role)) return json({ error: "no_permission" }, 403);
  const role = parseRoleCode(row.role);
  const screens = SCREEN_CODES.filter((screen) =>
    (SCREEN_ACCESS[screen] as readonly Role[]).includes(role),
  );
  const actions = (Object.keys(ACTION_MATRIX) as ActionCode[]).filter(
    (action) => can(role, action) === "allow",
  );
  return json(
    {
      employee: {
        name: row.name,
        role,
        roleLabel: ROLE_LABEL[role],
      },
      screens,
      actions,
    },
    200,
  );
}

export async function readEmployeeByUserId(
  env: Env,
  userId: string,
): Promise<EmployeeRef | null> {
  const row = await dbFor(env)
    .select({
      id: employee.id,
      name: employee.name,
      role: employee.role,
      status: employee.status,
    })
    .from(employee)
    .where(eq(employee.userId, userId))
    .get();
  if (row === undefined) return null;
  if (row.status !== "active") return null;
  if (isFactoryRole(row.role)) return null;
  return { ...row, role: parseRoleCode(row.role) };
}

export async function readEmployeeById(
  env: Env,
  employeeId: string,
): Promise<EmployeeNameRef | null> {
  const row = await dbFor(env)
    .select({
      id: employee.id,
      name: employee.name,
      role: employee.role,
    })
    .from(employee)
    .where(eq(employee.id, employeeId))
    .get();
  if (row === undefined) return null;
  return { ...row, role: parseEmployeeRoleCode(row.role) };
}

export async function listSalespeople(
  env: Env,
): Promise<{ id: string; name: string }[]> {
  return dbFor(env)
    .select({ id: employee.id, name: employee.name })
    .from(employee)
    .where(and(eq(employee.role, "sales"), eq(employee.status, "active")))
    .orderBy(employee.name);
}

export function listSalespeopleStatement(env: Env): D1PreparedStatement {
  return env.DB.prepare(
    "select id, name from employee where role = 'sales' and status = 'active' order by name",
  );
}

export async function listEmployeeNames(
  env: Env,
): Promise<{ id: string; name: string }[]> {
  return dbFor(env)
    .select({ id: employee.id, name: employee.name })
    .from(employee)
    .orderBy(employee.name);
}

function isActionCode(value: unknown): value is ActionCode {
  return typeof value === "string" && Object.hasOwn(ACTION_MATRIX, value);
}

export async function checkAction(
  env: Env,
  request: Request,
): Promise<Response> {
  const body = await readRequestJson(request);
  const action = isRecord(body) ? body.action : null;
  if (!isActionCode(action)) {
    return json({ error: "unknown_intent" }, 400);
  }
  const session = await resolveEmployeeSession(env, request);
  if (!session) return unauthorized();
  if (can(session.role, action) === "allow") {
    return json({ ok: true, action }, 200);
  }
  return json({ error: "no_permission", action }, 403);
}

async function listEmployeesWithLockout(
  env: Env,
): Promise<EmployeeWithLockout[]> {
  const [rows, lockedPhones] = await Promise.all([
    dbFor(env)
      .select({
        id: employee.id,
        code: employee.code,
        name: employee.name,
        fullName: employee.fullName,
        phone: employee.phone,
        role: employee.role,
        status: employee.status,
      })
      .from(employee)
      .orderBy(employee.name)
      .all(),
    lockedPhonesInWindow(env),
  ]);

  return rows.map((row) => ({
    ...row,
    status: parseEmployeeStatus(row.status),
    role: parseEmployeeRoleCode(row.role),
    isLocked: lockedPhones.has(normalizePhone(row.phone)),
  }));
}

export async function listEmployees(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await resolveEmployeeSession(env, request);
  if (!session) return unauthorized();
  if (!maySeeEmployees(session.role)) {
    return json({ error: "no_permission", action: UNLOCK_ACTION }, 403);
  }
  const employees = await listEmployeesWithLockout(env);
  return json({ employees }, 200);
}
