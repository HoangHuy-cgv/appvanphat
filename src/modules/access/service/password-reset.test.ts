import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Actor, Env } from "../../platform/public.ts";
import { listChanges } from "../../platform/public.ts";
import type { Role } from "../model/roles.ts";

const holders = vi.hoisted(() => ({
  session: null as Actor | null,
  passwordsByPhone: {} as Record<string, string>,
  phoneByUserId: {} as Record<string, string>,
  resetCalls: [] as { userId: string; password: string }[],
}));

vi.mock("../../platform/public.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../../platform/public.ts")
  >("../../platform/public.ts");
  return {
    ...actual,
    readSession: async () => holders.session,
    resetCredentialPassword: async (
      _env: unknown,
      input: { userId: string; password: string },
    ) => {
      holders.resetCalls.push(input);
      const phone = holders.phoneByUserId[input.userId];
      if (phone !== undefined) holders.passwordsByPhone[phone] = input.password;
    },
    handleAuth: async (_env: unknown, request: Request) => {
      const body = (await request
        .clone()
        .json()
        .catch(() => null)) as {
        phoneNumber?: unknown;
        password?: unknown;
      } | null;
      const ok =
        typeof body?.phoneNumber === "string" &&
        holders.passwordsByPhone[body.phoneNumber] === body.password;
      return new Response(JSON.stringify({ ok }), {
        status: ok ? 200 : 401,
        headers: { "content-type": "application/json" },
      });
    },
  };
});

import { resetEmployeePassword } from "./employee-master.ts";
import { signIn } from "./sign-in.ts";

const OLD_PASSWORD = "old-password-1";

function signInAs(userId: string): void {
  holders.session = { userId, phone: null, name: userId };
}

function insertEmployee(
  db: DatabaseSync,
  row: {
    id: string;
    code: string;
    name: string;
    phone: string;
    role: Role;
    status?: string;
  },
): void {
  db.exec(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('user-${row.id}', '${row.name}', '${row.id}@x.invalid', 0, 0, 0)`,
  );
  db.exec(
    "insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values (" +
      `'${row.id}', '${row.code}', '${row.name}', '${row.phone}', '${row.role}', 0, 'user-${row.id}', '${row.status ?? "active"}', 0)`,
  );
  holders.phoneByUserId[`user-${row.id}`] = row.phone;
}

function insertSession(db: DatabaseSync, id: string, userId: string): void {
  db.exec(
    `insert into session (id, expires_at, token, created_at, updated_at, user_id) values ('${id}', 9999999999, 'token-${id}', 0, 0, '${userId}')`,
  );
}

function sessionCount(db: DatabaseSync, userId: string): number {
  const row = db
    .prepare("select count(*) as total from session where user_id = ?")
    .get(userId) as { total: number };
  return Number(row.total);
}

function attemptSignIn(
  env: Env,
  phone: string,
  password: string,
): Promise<Response> {
  return signIn(
    env,
    new Request("http://local/api/auth/sign-in/phone-number", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phoneNumber: phone, password }),
    }),
  );
}

function resetRequest(): Request {
  return new Request(
    "http://local/api/access/employees/target/reset-password",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    },
  );
}

describe("director password reset", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    holders.passwordsByPhone = { "0901000010": OLD_PASSWORD };
    holders.phoneByUserId = {};
    holders.resetCalls = [];
    ({ db, env } = freshDatabase("v3-password-reset-"));
    db.exec("pragma foreign_keys = off");
    insertEmployee(db, {
      id: "director",
      code: "NV-00001",
      name: "Giam doc",
      phone: "0901000003",
      role: "director",
    });
    insertEmployee(db, {
      id: "director2",
      code: "NV-00011",
      name: "Giam doc hai",
      phone: "0901000011",
      role: "director",
    });
    insertEmployee(db, {
      id: "accountant",
      code: "NV-00002",
      name: "Ke toan",
      phone: "0901000002",
      role: "accountant",
    });
    insertEmployee(db, {
      id: "manager",
      code: "NV-00005",
      name: "Quan ly",
      phone: "0901000005",
      role: "workshop_manager",
    });
    insertEmployee(db, {
      id: "sales",
      code: "NV-00004",
      name: "Kinh doanh",
      phone: "0901000004",
      role: "sales",
    });
    insertEmployee(db, {
      id: "target",
      code: "NV-00010",
      name: "Tho viec",
      phone: "0901000010",
      role: "sales",
    });
    insertEmployee(db, {
      id: "inactive",
      code: "NV-00012",
      name: "Da nghi",
      phone: "0901000012",
      role: "sales",
      status: "inactive",
    });
    insertSession(db, "s-target-1", "user-target");
    insertSession(db, "s-target-2", "user-target");
    insertSession(db, "s-director-1", "user-director");
  });

  it("the director resets a forgotten password: temp sign-in works, the old one fails, sessions die, one log row without the secret", async () => {
    signInAs("user-director");
    const response = await resetEmployeePassword(env, resetRequest(), "target");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      employee: { id: string; code: string };
      tempPassword: string;
      passwordReset: boolean;
    };
    expect(body.employee).toEqual(
      expect.objectContaining({ id: "target", code: "NV-00010" }),
    );
    expect(body.passwordReset).toBe(true);
    expect(body.tempPassword.length).toBe(12);
    expect(body.tempPassword).not.toBe(OLD_PASSWORD);
    expect(holders.resetCalls).toEqual([
      { userId: "user-target", password: body.tempPassword },
    ]);
    const stored = db
      .prepare("select must_change_password from employee where id = 'target'")
      .get() as { must_change_password: number };
    expect(stored.must_change_password).toBe(1);
    expect(sessionCount(db, "user-target")).toBe(0);
    expect(sessionCount(db, "user-director")).toBe(1);

    expect((await attemptSignIn(env, "0901000010", OLD_PASSWORD)).status).toBe(
      401,
    );
    expect(
      (await attemptSignIn(env, "0901000010", body.tempPassword)).status,
    ).toBe(200);

    const changes = await listChanges(env, "employee", "target");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      entity: "employee",
      field: "password_reset",
      before: null,
      after: "reset",
      actorId: "user-director",
    });
    expect(JSON.stringify(changes)).not.toContain(body.tempPassword);
    const rawRows = db
      .prepare(
        "select field, before, after, reason from change_log where entity_id = 'target'",
      )
      .all() as Record<string, unknown>[];
    expect(JSON.stringify(rawRows)).not.toContain(body.tempPassword);
  });

  it("non-directors get 403 and no password changes", async () => {
    for (const userId of ["user-accountant", "user-manager", "user-sales"]) {
      signInAs(userId);
      const response = await resetEmployeePassword(
        env,
        resetRequest(),
        "target",
      );
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: "no_permission",
        action: "reset_employee_password",
      });
    }
    expect(holders.resetCalls).toHaveLength(0);
    expect(sessionCount(db, "user-target")).toBe(2);
    expect(await listChanges(env, "employee", "target")).toHaveLength(0);
    expect((await attemptSignIn(env, "0901000010", OLD_PASSWORD)).status).toBe(
      200,
    );
  });

  it("the director cannot reset their own password or another director's", async () => {
    signInAs("user-director");
    const self = await resetEmployeePassword(env, resetRequest(), "director");
    expect(self.status).toBe(403);
    const peer = await resetEmployeePassword(env, resetRequest(), "director2");
    expect(peer.status).toBe(403);
    expect(holders.resetCalls).toHaveLength(0);
  });

  it("refuses a missing or inactive employee and an anonymous caller", async () => {
    signInAs("user-director");
    const missing = await resetEmployeePassword(env, resetRequest(), "gone");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "employee_not_found" });
    const inactive = await resetEmployeePassword(
      env,
      resetRequest(),
      "inactive",
    );
    expect(inactive.status).toBe(404);
    holders.session = null;
    const anonymous = await resetEmployeePassword(
      env,
      resetRequest(),
      "target",
    );
    expect(anonymous.status).toBe(401);
    expect(holders.resetCalls).toHaveLength(0);
  });
});
