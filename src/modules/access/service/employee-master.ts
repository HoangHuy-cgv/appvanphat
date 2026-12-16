import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import type { Env } from "../../platform/public.ts";
import {
  allocateCode,
  createCredentialUser,
  isOneOf,
  isRecord,
  jsonResponse as json,
  listChanges,
  readRequestJson,
  recordChange,
  resetCredentialPassword,
  revokeUserSessions,
  unauthorizedResponse as unauthorized,
  user,
} from "../../platform/public.ts";
import { can, type ActionCode } from "../model/permissions.ts";
import { parseEmployeeStatus, type EmployeeStatus } from "../model/employee.ts";
import {
  ASSIGNABLE_ROLES,
  isFactoryRole,
  parseEmployeeRoleCode,
  ROLE_RANK,
  type EmployeeRole,
  type Role,
} from "../model/roles.ts";
import { employee } from "../schema.ts";
import { normalizePhone } from "./attempt.ts";
import { resolveEmployeeSession } from "./session.ts";

const TEMP_PASSWORD_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const TEMP_PASSWORD_LENGTH = 12;

export function generateTempPassword(): string {
  const picks = new Uint32Array(TEMP_PASSWORD_LENGTH);
  crypto.getRandomValues(picks);
  let password = "";
  for (const pick of picks)
    password += TEMP_PASSWORD_ALPHABET[pick % TEMP_PASSWORD_ALPHABET.length];
  return password;
}

const CREATE_ACTION: ActionCode = "create_employee";
const ROLE_ACTION: ActionCode = "change_employee_role";
const DEACTIVATE_ACTION: ActionCode = "deactivate_employee";
const RESET_PASSWORD_ACTION: ActionCode = "reset_employee_password";

type EmployeeRow = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  phone: string;
  role: EmployeeRole;
  status: EmployeeStatus;
};

function forbidden(action: ActionCode): Response {
  return json({ error: "no_permission", action }, 403);
}

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { employee, user } });
}

async function actorRole(env: Env, request: Request) {
  const session = await resolveEmployeeSession(env, request);
  return session
    ? {
        actor: session.actor,
        role: session.role,
        employeeId: session.employeeId,
      }
    : null;
}

function rankOf(role: EmployeeRole): number {
  if (isFactoryRole(role)) return Math.max(...Object.values(ROLE_RANK)) + 1;
  return ROLE_RANK[role];
}

function toRow(row: typeof employee.$inferSelect): EmployeeRow {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    fullName: row.fullName,
    phone: row.phone,
    role: parseEmployeeRoleCode(row.role),
    status: parseEmployeeStatus(row.status),
  };
}

function readText(input: unknown, field: string): string | null {
  if (!isRecord(input)) return null;
  if (!(field in input)) return null;
  const value = input[field];
  return typeof value === "string" ? value : null;
}

function parseName(input: unknown): string | null {
  const raw = readText(input, "name");
  if (raw === null) return null;
  const name = raw.trim().replace(/\s+/g, " ");
  if (name === "" || name.length > 200) return null;
  return name;
}

function parsePhone(input: unknown): string | null {
  const raw = readText(input, "phone");
  if (raw === null) return null;
  const phone = raw.trim();
  return phone === "" ? null : normalizePhone(phone);
}

function parseRole(input: unknown): { role: Role } | { error: string } {
  if (isRecord(input)) {
    if (Array.isArray(input.roles) || typeof input.secondRole === "string") {
      return { error: "second_role" };
    }
  }
  const raw = readText(input, "role");
  if (raw === null) return { error: "invalid_role" };
  if (raw === "director") return { error: "director_not_assignable" };
  if (!isOneOf(ASSIGNABLE_ROLES, raw)) return { error: "invalid_role" };
  return { role: raw };
}

async function phoneTaken(
  env: Env,
  phone: string,
  exceptId: string | null,
): Promise<boolean> {
  const db = dbFor(env);
  const inEmployees = await db
    .select({ id: employee.id })
    .from(employee)
    .where(eq(employee.phone, phone))
    .get();
  if (inEmployees && inEmployees.id !== exceptId) return true;
  const inUsers = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.phoneNumber, phone))
    .get();
  return inUsers !== null && inUsers !== undefined;
}

export function maySeeEmployees(role: Role): boolean {
  return (
    can(role, "unlock_locked_account") === "allow" ||
    can(role, CREATE_ACTION) === "allow"
  );
}

export async function createEmployeeMaster(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await actorRole(env, request);
  if (!session) return unauthorized();
  if (can(session.role, CREATE_ACTION) !== "allow")
    return forbidden(CREATE_ACTION);
  const input = await readRequestJson(request);
  const name = parseName(input);
  if (name === null) return json({ error: "invalid_employee_name" }, 400);
  const phone = parsePhone(input);
  if (phone === null) return json({ error: "invalid_employee_phone" }, 400);
  const parsedRole = parseRole(input);
  if ("error" in parsedRole) return json({ error: parsedRole.error }, 400);
  if (ROLE_RANK[parsedRole.role] <= ROLE_RANK[session.role])
    return forbidden(CREATE_ACTION);
  const fullRaw = readText(input, "fullName");
  const fullValue = fullRaw === null ? "" : fullRaw.trim().replace(/\s+/g, " ");
  if (fullValue.length > 200)
    return json({ error: "invalid_employee_name" }, 400);
  const fullName = fullValue === "" ? null : fullValue;
  if (await phoneTaken(env, phone, null))
    return json({ error: "duplicate_phone" }, 409);
  const id = crypto.randomUUID();
  const tempPassword = generateTempPassword();
  const { userId } = await createCredentialUser(env, {
    name,
    email: `${phone}@baobivanphat.invalid`,
    password: tempPassword,
    phone,
  });
  const allocated = await allocateCode(env, {
    request: { kind: "master", prefix: "NV" },
    requestId: `employee:${id}`,
  });
  const db = dbFor(env);
  await db.insert(employee).values({
    id,
    code: allocated.code,
    name,
    fullName,
    phone,
    role: parsedRole.role,
    status: "active",
    mustChangePassword: true,
    createdAt: new Date(),
    userId,
  });
  const row = await db.select().from(employee).where(eq(employee.id, id)).get();
  if (!row) return json({ error: "employee_not_found" }, 404);
  await recordChange(env, session.actor, {
    entity: "employee",
    entityId: id,
    field: "role",
    before: null,
    after: parsedRole.role,
  });
  return json(
    session.role === "director"
      ? { employee: toRow(row), tempPassword }
      : { employee: toRow(row) },
    201,
  );
}

export async function updateEmployeeRole(
  env: Env,
  request: Request,
  employeeId: string,
): Promise<Response> {
  const session = await actorRole(env, request);
  if (!session) return unauthorized();
  if (can(session.role, ROLE_ACTION) !== "allow") return forbidden(ROLE_ACTION);
  const db = dbFor(env);
  const current = await db
    .select()
    .from(employee)
    .where(eq(employee.id, employeeId))
    .get();
  if (!current || current.status !== "active")
    return json({ error: "employee_not_found" }, 404);
  const input = await readRequestJson(request);
  const parsedRole = parseRole(input);
  if ("error" in parsedRole) return json({ error: parsedRole.error }, 400);
  if (employeeId === session.employeeId) return forbidden(ROLE_ACTION);
  if (rankOf(parseEmployeeRoleCode(current.role)) <= ROLE_RANK[session.role])
    return forbidden(ROLE_ACTION);
  if (ROLE_RANK[parsedRole.role] <= ROLE_RANK[session.role])
    return forbidden(ROLE_ACTION);
  if (parsedRole.role === current.role)
    return json({ employee: toRow(current), changed: 0 }, 200);
  await db
    .update(employee)
    .set({ role: parsedRole.role })
    .where(eq(employee.id, employeeId));
  await recordChange(env, session.actor, {
    entity: "employee",
    entityId: employeeId,
    field: "role",
    before: current.role,
    after: parsedRole.role,
  });
  const updated = await db
    .select()
    .from(employee)
    .where(eq(employee.id, employeeId))
    .get();
  return json({ employee: updated ? toRow(updated) : null, changed: 1 }, 200);
}

export async function deactivateEmployeeMaster(
  env: Env,
  request: Request,
  employeeId: string,
): Promise<Response> {
  const session = await actorRole(env, request);
  if (!session) return unauthorized();
  if (can(session.role, DEACTIVATE_ACTION) !== "allow")
    return forbidden(DEACTIVATE_ACTION);
  const db = dbFor(env);
  const current = await db
    .select()
    .from(employee)
    .where(eq(employee.id, employeeId))
    .get();
  if (!current) return json({ error: "employee_not_found" }, 404);
  if (employeeId === session.employeeId) return forbidden(DEACTIVATE_ACTION);
  if (rankOf(parseEmployeeRoleCode(current.role)) <= ROLE_RANK[session.role])
    return forbidden(DEACTIVATE_ACTION);
  if (current.status !== "active")
    return json({ employee: toRow(current), changed: 0 }, 200);
  await db
    .update(employee)
    .set({ status: "inactive" })
    .where(eq(employee.id, employeeId));
  await revokeUserSessions(env, current.userId);
  await recordChange(env, session.actor, {
    entity: "employee",
    entityId: employeeId,
    field: "status",
    before: "active",
    after: "inactive",
  });
  const updated = await db
    .select()
    .from(employee)
    .where(eq(employee.id, employeeId))
    .get();
  return json({ employee: updated ? toRow(updated) : null, changed: 1 }, 200);
}

export async function resetEmployeePassword(
  env: Env,
  request: Request,
  employeeId: string,
): Promise<Response> {
  const session = await actorRole(env, request);
  if (!session) return unauthorized();
  if (can(session.role, RESET_PASSWORD_ACTION) !== "allow")
    return forbidden(RESET_PASSWORD_ACTION);
  const db = dbFor(env);
  const current = await db
    .select()
    .from(employee)
    .where(eq(employee.id, employeeId))
    .get();
  if (!current || current.status !== "active")
    return json({ error: "employee_not_found" }, 404);
  if (employeeId === session.employeeId)
    return forbidden(RESET_PASSWORD_ACTION);
  if (rankOf(parseEmployeeRoleCode(current.role)) <= ROLE_RANK[session.role])
    return forbidden(RESET_PASSWORD_ACTION);
  const tempPassword = generateTempPassword();
  await resetCredentialPassword(env, {
    userId: current.userId,
    password: tempPassword,
  });
  await db
    .update(employee)
    .set({ mustChangePassword: true })
    .where(eq(employee.id, employeeId));
  await revokeUserSessions(env, current.userId);
  await recordChange(env, session.actor, {
    entity: "employee",
    entityId: employeeId,
    field: "password_reset",
    before: null,
    after: "reset",
  });
  return json(
    { employee: toRow(current), tempPassword, passwordReset: true },
    200,
  );
}

export async function employeeHistory(
  env: Env,
  request: Request,
  employeeId: string,
): Promise<Response> {
  const session = await actorRole(env, request);
  if (!session) return unauthorized();
  if (!maySeeEmployees(session.role)) return forbidden(CREATE_ACTION);
  return json({ history: await listChanges(env, "employee", employeeId) }, 200);
}
