import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as Actor | null,
  handleAuthCalled: 0,
  capturedBody: null as Record<string, unknown> | null,
}));

vi.mock("../../platform/public.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../../platform/public.ts")
  >("../../platform/public.ts");
  return {
    ...actual,
    readSession: async () => holders.session,
    handleAuth: async (_env: unknown, request: Request) => {
      holders.handleAuthCalled += 1;
      try {
        holders.capturedBody = (await request.json()) as Record<
          string,
          unknown
        >;
      } catch {
        holders.capturedBody = null;
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  };
});

import { routes } from "../routes.ts";
import { readEmployeeByUserId, readMe } from "./employee.ts";
import { deactivateEmployeeMaster } from "./employee-master.ts";
import { resolveEmployeeSession } from "./session.ts";

function signIn(userId: string): void {
  holders.session = { userId, phone: null, name: userId };
}

function insertEmployee(
  db: DatabaseSync,
  row: {
    id: string;
    name: string;
    phone: string;
    role: string;
    status?: string;
  },
): void {
  db.exec(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('user-${row.id}', '${row.name}', '${row.id}@x.invalid', 0, 0, 0)`,
  );
  db.exec(
    "insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values (" +
      `'${row.id}', 'NV-${row.id}', '${row.name}', '${row.phone}', '${row.role}', 0, 'user-${row.id}', '${row.status ?? "active"}', 0)`,
  );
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

function changePasswordRoute() {
  const route = routes.find(
    (candidate) => candidate.path === "/api/auth/change-password",
  );
  if (!route) throw new Error("change-password route missing");
  return route;
}

describe("SEC-02 inactive sessions stay invalid", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    holders.handleAuthCalled = 0;
    holders.capturedBody = null;
    ({ db, env } = freshDatabase("v3-session-revocation-"));
    db.exec("pragma foreign_keys = off");
    insertEmployee(db, {
      id: "director",
      name: "Giam doc",
      phone: "0901000003",
      role: "director",
    });
    insertEmployee(db, {
      id: "gone",
      name: "Da nghi",
      phone: "0901000099",
      role: "sales",
      status: "inactive",
    });
  });

  it("readEmployeeByUserId returns null for an inactive employee", async () => {
    expect(await readEmployeeByUserId(env, "user-gone")).toBeNull();
    expect(await readEmployeeByUserId(env, "user-director")).not.toBeNull();
  });

  it("resolveEmployeeSession returns null for an inactive cookie", async () => {
    signIn("user-gone");
    expect(
      await resolveEmployeeSession(env, { url: "http://local/x" } as Request),
    ).toBeNull();
    signIn("user-director");
    expect(
      await resolveEmployeeSession(env, { url: "http://local/x" } as Request),
    ).not.toBeNull();
  });

  it("readMe refuses an inactive employee with 403", async () => {
    signIn("user-gone");
    const refused = await readMe(env, {
      url: "http://local/api/access/me",
    } as Request);
    expect(refused.status).toBe(403);
    expect((await refused.json()) as { error: string }).toEqual({
      error: "inactive_employee",
    });
    signIn("user-director");
    const seen = await readMe(env, {
      url: "http://local/api/access/me",
    } as Request);
    expect(seen.status).toBe(200);
  });

  it("change-password refuses an inactive employee before handleAuth", async () => {
    signIn("user-gone");
    const handler = changePasswordRoute().handler;
    const response = await handler({
      env,
      req: {
        raw: new Request("http://local/api/auth/change-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            currentPassword: "a",
            newPassword: "b",
            revokeOtherSessions: false,
          }),
        }),
      },
    } as never);
    expect(response.status).toBe(403);
    expect(holders.handleAuthCalled).toBe(0);
  });
});

describe("SEC-03 session revocation", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    holders.handleAuthCalled = 0;
    holders.capturedBody = null;
    ({ db, env } = freshDatabase("v3-session-revocation-"));
    db.exec("pragma foreign_keys = off");
    insertEmployee(db, {
      id: "director",
      name: "Giam doc",
      phone: "0901000003",
      role: "director",
    });
    insertEmployee(db, {
      id: "target",
      name: "Tho viec",
      phone: "0901000010",
      role: "sales",
    });
    insertSession(db, "s-target-1", "user-target");
    insertSession(db, "s-target-2", "user-target");
    insertSession(db, "s-director-1", "user-director");
  });

  it("change-password forces revokeOtherSessions true even when the client sends false", async () => {
    signIn("user-director");
    const handler = changePasswordRoute().handler;
    const response = await handler({
      env,
      req: {
        raw: new Request("http://local/api/auth/change-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            currentPassword: "mat-khau-cu-123",
            newPassword: "mat-khau-moi-123",
            revokeOtherSessions: false,
          }),
        }),
      },
    } as never);
    expect(response.status).toBe(200);
    expect(holders.handleAuthCalled).toBe(1);
    expect(holders.capturedBody?.revokeOtherSessions).toBe(true);
  });

  it("change-password refuses a short new password with 400 before handleAuth", async () => {
    signIn("user-director");
    const handler = changePasswordRoute().handler;
    const response = await handler({
      env,
      req: {
        raw: new Request("http://local/api/auth/change-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            currentPassword: "mat-khau-cu-123",
            newPassword: "ngan",
            revokeOtherSessions: true,
          }),
        }),
      },
    } as never);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "weak_password" });
    expect(holders.handleAuthCalled).toBe(0);
  });

  it("change-password accepts an 8-character new password", async () => {
    signIn("user-director");
    const handler = changePasswordRoute().handler;
    const response = await handler({
      env,
      req: {
        raw: new Request("http://local/api/auth/change-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            currentPassword: "mat-khau-cu-123",
            newPassword: "12345678",
            revokeOtherSessions: true,
          }),
        }),
      },
    } as never);
    expect(response.status).toBe(200);
    expect(holders.handleAuthCalled).toBe(1);
  });

  it("change-password writes one change_log row when it clears must_change_password", async () => {
    db.exec(
      "update employee set must_change_password = 1 where user_id = 'user-director'",
    );
    signIn("user-director");
    const handler = changePasswordRoute().handler;
    const response = await handler({
      env,
      req: {
        raw: new Request("http://local/api/auth/change-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            currentPassword: "mat-khau-cu-123",
            newPassword: "mat-khau-moi-123",
            revokeOtherSessions: true,
          }),
        }),
      },
    } as never);
    expect(response.status).toBe(200);
    const rows = db
      .prepare(
        "select field, before, after from change_log where entity = 'employee' and entity_id = 'director'",
      )
      .all() as {
      field: string;
      before: string | null;
      after: string | null;
    }[];
    expect(rows).toEqual([
      { field: "must_change_password", before: "true", after: "false" },
    ]);
  });

  it("deactivate deletes every session row of the offboarded user only", async () => {
    signIn("user-director");
    expect(sessionCount(db, "user-target")).toBe(2);
    const gone = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/target/deactivate",
      } as Request,
      "target",
    );
    expect(gone.status).toBe(200);
    expect(sessionCount(db, "user-target")).toBe(0);
    expect(sessionCount(db, "user-director")).toBe(1);
  });
});
