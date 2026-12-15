import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Actor, Env } from "../../platform/public.ts";
import type { EmployeeWithLockout } from "../model/employee.ts";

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

import { listEmployees } from "./employee.ts";

let db: ReturnType<typeof freshDatabase>["db"];
let env: Env;

function insertEmployee(
  index: number,
  role: string,
  userId = `user-${index}`,
): string {
  const id = `employee-${index}`;
  const phone = `0901${String(index).padStart(6, "0")}`;
  db.prepare(
    'insert into "user" (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 0, 0, 0)',
  ).run(userId, `Nhan vien ${index}`, `${userId}@x.invalid`);
  db.prepare(
    "insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values (?, ?, ?, ?, ?, 0, ?, 'active', 0)",
  ).run(
    id,
    `NV-${String(index).padStart(5, "0")}`,
    `Nhan vien ${index}`,
    phone,
    role,
    userId,
  );
  return phone;
}

function addAttempts(
  phone: string,
  outcome: string,
  count: number,
  attemptedAt: number,
): void {
  const insert = db.prepare(
    "insert into sign_in_attempt (phone, employee_id, outcome, attempted_at) values (?, null, ?, ?)",
  );
  for (let attempt = 0; attempt < count; attempt += 1) {
    insert.run(phone, outcome, attemptedAt);
  }
}

describe("listEmployees lockout batching", () => {
  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-employee-lockout-batch-"));
    holders.session = {
      userId: "user-director",
      phone: null,
      name: "Giam doc",
    };
    const now = Math.floor(Date.now() / 1000);
    const phones: string[] = [];
    for (let index = 0; index < 24; index += 1) {
      phones.push(insertEmployee(index, "sales"));
    }
    insertEmployee(99, "director", "user-director");

    addAttempts(phones[0]!, "wrong_password", 5, now);
    addAttempts(phones[1]!, "wrong_password", 4, now);
    addAttempts(phones[2]!, "wrong_password", 5, now);
    addAttempts(phones[2]!, "unlock", 1, now + 1);
    addAttempts(phones[3]!, "wrong_password", 5, now - 16 * 60);
    addAttempts(phones[4]!, "wrong_password", 5, now);
    addAttempts(phones[4]!, "success", 1, now + 1);
  });

  it("checks all employee phones in one sign_in_attempt query and keeps lock state exact", async () => {
    const tracked = trackQueries(env);
    const response = await listEmployees(
      tracked.env,
      new Request("http://localhost/api/access/employees"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      employees: EmployeeWithLockout[];
    };
    const attemptQueries = tracked.log.queries.filter((query) =>
      /sign_in_attempt/i.test(query.sql),
    );
    expect(attemptQueries).toHaveLength(1);
    expect(attemptQueries[0]!.sql).not.toMatch(/\bin\s*\(/i);
    expect(attemptQueries[0]!.params).toBeLessThanOrEqual(1);

    const byPhone = new Map(
      body.employees.map((row) => [row.phone, row.isLocked]),
    );
    expect(byPhone.get("0901000000")).toBe(true);
    expect(byPhone.get("0901000001")).toBe(false);
    expect(byPhone.get("0901000002")).toBe(false);
    expect(byPhone.get("0901000003")).toBe(false);
    expect(byPhone.get("0901000004")).toBe(false);
    let lockedCount = 0;
    for (const value of byPhone.values()) if (value) lockedCount += 1;
    expect(lockedCount).toBe(1);
  });
});
