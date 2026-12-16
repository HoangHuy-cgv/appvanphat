import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  passwords: {} as Record<string, string>,
  verifies: 0,
}));

vi.mock("../../platform/public.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../../platform/public.ts")
  >("../../platform/public.ts");
  return {
    ...actual,
    handleAuth: async (_env: unknown, request: Request) => {
      holders.verifies += 1;
      const body = (await request
        .clone()
        .json()
        .catch(() => null)) as {
        phoneNumber?: unknown;
        password?: unknown;
      } | null;
      await new Promise((resolve) => setTimeout(resolve, 1));
      const ok =
        typeof body?.phoneNumber === "string" &&
        holders.passwords[body.phoneNumber] === body.password;
      return new Response(JSON.stringify({ ok }), {
        status: ok ? 200 : 401,
        headers: { "content-type": "application/json" },
      });
    },
  };
});

import { normalizePhone } from "./attempt.ts";
import { signIn } from "./sign-in.ts";

const PHONE = "0901000003";
const PASSWORD = "director-pass-1";

function insertEmployee(
  db: DatabaseSync,
  row: {
    id: string;
    code: string;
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
      `'${row.id}', '${row.code}', '${row.name}', '${row.phone}', '${row.role}', 0, 'user-${row.id}', '${row.status ?? "active"}', 0)`,
  );
}

function insertWrongAttempts(
  db: DatabaseSync,
  phone: string,
  count: number,
  attemptedAtSeconds: number,
): void {
  for (let index = 0; index < count; index += 1) {
    db.exec(
      "insert into sign_in_attempt (phone, employee_id, outcome, attempted_at) values (" +
        `'${phone}', null, 'wrong_password', ${attemptedAtSeconds})`,
    );
  }
}

describe("phone sign-in lockout", () => {
  let db: DatabaseSync;
  let env: Env;

  function attempt(phone: string, password: string): Promise<Response> {
    return signIn(
      env,
      new Request("http://local/api/auth/sign-in/phone-number", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phoneNumber: phone, password }),
      }),
    );
  }

  beforeEach(() => {
    holders.passwords = { [PHONE]: PASSWORD };
    holders.verifies = 0;
    ({ db, env } = freshDatabase("v3-sign-in-"));
    insertEmployee(db, {
      id: "director",
      code: "NV-00001",
      name: "Giam doc",
      phone: PHONE,
      role: "director",
    });
  });

  it("five wrong passwords lock the phone and later guesses never reach the password check", async () => {
    for (let index = 0; index < 5; index += 1) {
      const refused = await attempt(PHONE, "wrong-password");
      expect(refused.status).toBe(401);
    }
    const locked = await attempt(PHONE, PASSWORD);
    expect(locked.status).toBe(423);
    expect(await locked.json()).toEqual({ error: "account_locked" });
    expect(holders.verifies).toBe(5);
  });

  it("a bounded window later the same phone signs in again", async () => {
    const sixteenMinutesAgo = Math.floor(Date.now() / 1000) - 16 * 60;
    insertWrongAttempts(db, PHONE, 5, sixteenMinutesAgo);
    const response = await attempt(PHONE, PASSWORD);
    expect(response.status).toBe(200);
  });

  it("concurrent requests cannot exceed five password guesses", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => attempt(PHONE, "wrong-password")),
    );
    const statuses = results.map((response) => response.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(5);
    expect(statuses.filter((status) => status === 423)).toHaveLength(5);
    expect(holders.verifies).toBe(5);
  });

  it("a formatting variant of a locked number is still locked", async () => {
    for (let index = 0; index < 5; index += 1) {
      expect((await attempt(PHONE, "wrong-password")).status).toBe(401);
    }
    expect((await attempt("+84 901 000 003", PASSWORD)).status).toBe(423);
    expect((await attempt("0901 000 003", PASSWORD)).status).toBe(423);
    expect((await attempt("84901000003", PASSWORD)).status).toBe(423);
  });

  it("normalizes formatting variants to one phone identity", () => {
    expect(normalizePhone("+84 901-000-003")).toBe(PHONE);
    expect(normalizePhone("84901000003")).toBe(PHONE);
    expect(normalizePhone("0901 000 003")).toBe(PHONE);
    expect(normalizePhone(PHONE)).toBe(PHONE);
  });

  it("wrong credentials, an inactive account and a factory role return the identical body and status", async () => {
    insertEmployee(db, {
      id: "inactive",
      code: "NV-00009",
      name: "Da nghi viec",
      phone: "0901000099",
      role: "accountant",
      status: "inactive",
    });
    insertEmployee(db, {
      id: "technician",
      code: "NV-00008",
      name: "Tho ky thuat",
      phone: "0901000098",
      role: "technician",
    });
    holders.passwords = {
      [PHONE]: PASSWORD,
      "0901000099": "inactive-pass-1",
      "0901000098": "factory-pass-1",
    };
    const bodies: string[] = [];
    const statuses: number[] = [];
    for (const [phone, password] of [
      [PHONE, "wrong-password"],
      ["0901000099", "inactive-pass-1"],
      ["0901000099", "wrong-password"],
      ["0901000098", "factory-pass-1"],
      ["0901000077", "wrong-password"],
    ] as const) {
      const response = await attempt(phone, password);
      statuses.push(response.status);
      bodies.push(await response.text());
    }
    expect(new Set(statuses)).toEqual(new Set([401]));
    expect(new Set(bodies).size).toBe(1);
    expect(JSON.parse(bodies[0]!)).toEqual({
      error: "wrong_credentials",
      message: "Số điện thoại hoặc mật khẩu không đúng",
    });
  });

  it("a successful sign-in resets the failure run", async () => {
    for (let index = 0; index < 4; index += 1) {
      expect((await attempt(PHONE, "wrong-password")).status).toBe(401);
    }
    expect((await attempt(PHONE, PASSWORD)).status).toBe(200);
    for (let index = 0; index < 4; index += 1) {
      expect((await attempt(PHONE, "wrong-password")).status).toBe(401);
    }
    expect((await attempt(PHONE, PASSWORD)).status).toBe(200);
  });
});
