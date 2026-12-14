import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as Actor | null,
}));

vi.mock("../../platform/public.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../../platform/public.ts")
  >("../../platform/public.ts");
  return {
    ...actual,
    readSession: async () => holders.session,
  };
});

import { unlockAccount } from "./unlock.ts";

function signIn(userId: string): void {
  holders.session = { userId, phone: null, name: userId };
}

function insertEmployee(
  db: DatabaseSync,
  row: { id: string; code: string; name: string; phone: string; role: string },
): void {
  db.exec(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('user-${row.id}', '${row.name}', '${row.id}@x.invalid', 0, 0, 0)`,
  );
  db.exec(
    "insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values (" +
      `'${row.id}', '${row.code}', '${row.name}', '${row.phone}', '${row.role}', 0, 'user-${row.id}', 'active', 0)`,
  );
}

function lockPhone(db: DatabaseSync, phone: string): void {
  const nowSeconds = Math.floor(Date.now() / 1000);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    db.exec(
      "insert into sign_in_attempt (phone, employee_id, outcome, attempted_at) values (" +
        `'${phone}', null, 'wrong_password', ${nowSeconds})`,
    );
  }
}

function request(phone: string): Request {
  return new Request("http://local/api/access/unlock", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone }),
  });
}

function auditRows(db: DatabaseSync): {
  entityId: string;
  field: string;
  before: string | null;
  after: string | null;
}[] {
  return db
    .prepare(
      "select entity_id as entityId, field, before, after from change_log order by id",
    )
    .all() as {
    entityId: string;
    field: string;
    before: string | null;
    after: string | null;
  }[];
}

describe("unlock audit", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    ({ db, env } = freshDatabase("v3-unlock-audit-"));
    db.exec("pragma foreign_keys = off");
    insertEmployee(db, {
      id: "director",
      code: "NV-00001",
      name: "Giam doc",
      phone: "0901000003",
      role: "director",
    });
    insertEmployee(db, {
      id: "target",
      code: "NV-00010",
      name: "Tho viec",
      phone: "0901000010",
      role: "sales",
    });
  });

  it("writes one change_log row when the director unlocks a locked phone", async () => {
    lockPhone(db, "0901000010");
    signIn("user-director");
    const response = await unlockAccount(env, request("0901000010"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ unlocked: true });
    expect(auditRows(db)).toEqual([
      {
        entityId: "target",
        field: "lockout",
        before: "locked",
        after: "unlocked",
      },
    ]);
  });

  it("unlocks a locked phone addressed by a formatting variant", async () => {
    lockPhone(db, "0901000010");
    signIn("user-director");
    const response = await unlockAccount(env, request("+84 901 000 010"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ unlocked: true });
    expect(auditRows(db)).toEqual([
      {
        entityId: "target",
        field: "lockout",
        before: "locked",
        after: "unlocked",
      },
    ]);
  });

  it("writes no change_log row when the phone is not locked", async () => {
    signIn("user-director");
    const response = await unlockAccount(env, request("0901000010"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ unlocked: false });
    expect(auditRows(db)).toEqual([]);
  });

  it("refuses a role outside the matrix without writing change_log", async () => {
    lockPhone(db, "0901000010");
    holders.session = {
      userId: "user-target",
      phone: "0901000010",
      name: "Tho viec",
    };
    const response = await unlockAccount(env, request("0901000010"));
    expect(response.status).toBe(403);
    expect(auditRows(db)).toEqual([]);
  });
});
