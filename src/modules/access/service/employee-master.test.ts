import { checkAction } from "./employee.ts";
import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Actor, Env } from "../../platform/public.ts";
import { listChanges } from "../../platform/public.ts";
import type { Role } from "../model/roles.ts";

const holders = vi.hoisted(() => ({
  session: null as Actor | null,
  hired: 0,
  code: 35,
  passwords: [] as string[],
}));

vi.mock("../../platform/public.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../../platform/public.ts")
  >("../../platform/public.ts");
  return {
    ...actual,
    readSession: async () => holders.session,
    createCredentialUser: async (
      _env: unknown,
      input: { password: string },
    ) => {
      holders.hired += 1;
      holders.passwords.push(input.password);
      return { userId: `user-hired-${holders.hired}` };
    },
    allocateCode: async () => {
      holders.code += 1;
      return {
        code: `NV-${String(holders.code).padStart(5, "0")}`,
        series: "NV",
        value: holders.code,
      };
    },
  };
});

import {
  createEmployeeMaster,
  deactivateEmployeeMaster,
  employeeHistory,
  generateTempPassword,
  updateEmployeeRole,
} from "./employee-master.ts";
import { DEV_SEED_PASSWORD } from "./dev-password.ts";
import { listEmployees } from "./employee.ts";

function signIn(userId: string): void {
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
}

function openDatabase(): { db: DatabaseSync; env: Env } {
  const { db, env } = freshDatabase("v3-employee-master-");
  db.exec("pragma foreign_keys = off");
  for (let hired = 1; hired <= 6; hired += 1) {
    db.exec(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at) values ('user-hired-${hired}', 'Hired ${hired}', 'hired-${hired}@x.invalid', 0, 0, 0)`,
    );
  }
  insertEmployee(db, {
    id: "director",
    code: "NV-00001",
    name: "Giam doc",
    phone: "0901000003",
    role: "director",
  });
  insertEmployee(db, {
    id: "manager",
    code: "NV-00002",
    name: "Quan ly",
    phone: "0901000005",
    role: "workshop_manager",
  });
  insertEmployee(db, {
    id: "accountant",
    code: "NV-00003",
    name: "Ke toan",
    phone: "0901000002",
    role: "accountant",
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
  return { db, env };
}

function request(method: string, url: string, body: unknown): Request {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function readError(response: Response): Promise<string> {
  return ((await response.json()) as { error?: string }).error ?? "";
}

function count(db: DatabaseSync, table: string, where = ""): number {
  const row = db
    .prepare(`select count(*) as total from ${table} ${where}`)
    .get() as {
    total: number;
  };
  return Number(row.total);
}

describe("employee master", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    holders.hired = 0;
    holders.code = 35;
    holders.passwords = [];
    ({ db, env } = openDatabase());
  });

  it("the director hires with the next NV code and one log row", async () => {
    signIn("user-director");
    const response = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Tho moi",
        phone: "0901000020",
        role: "sales",
      }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      employee: { id: string; code: string; role: string; status: string };
    };
    expect(body.employee.code).toBe("NV-00036");
    expect(body.employee.status).toBe("active");
    const stored = db
      .prepare(
        "select must_change_password from employee where phone = '0901000020'",
      )
      .get() as { must_change_password: number };
    expect(stored.must_change_password).toBe(1);
    expect((await listChanges(env, "employee", body.employee.id)).length).toBe(
      1,
    );
  });

  it("hands each hire a distinct random temporary password from the response", async () => {
    signIn("user-director");
    const first = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Tho mot",
        phone: "0901000020",
        role: "sales",
      }),
    );
    const second = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Tho hai",
        phone: "0901000021",
        role: "accountant",
      }),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const [a, b] = holders.passwords as [string, string];
    expect(a.length).toBeGreaterThanOrEqual(10);
    expect(a.length).toBeLessThanOrEqual(12);
    expect(b.length).toBeGreaterThanOrEqual(10);
    expect(b.length).toBeLessThanOrEqual(12);
    expect(a).not.toBe(b);
    expect(a).not.toBe(DEV_SEED_PASSWORD);
    expect(b).not.toBe(DEV_SEED_PASSWORD);
    expect(a).toMatch(/^[A-HJ-NP-Za-km-z2-9]+$/);
    expect(
      ((await first.json()) as { tempPassword: string }).tempPassword,
    ).toBe(a);
    expect(
      ((await second.json()) as { tempPassword: string }).tempPassword,
    ).toBe(b);
    expect(generateTempPassword()).not.toBe(generateTempPassword());
  });

  it("the workshop manager and the accountant hire, sales is refused", async () => {
    signIn("user-manager");
    const first = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Tho xuong",
        phone: "0901000021",
        role: "sales",
      }),
    );
    expect(first.status).toBe(201);
    signIn("user-accountant");
    const second = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Thu quy",
        phone: "0901000022",
        role: "sales",
      }),
    );
    expect(second.status).toBe(201);
    signIn("user-sales");
    const third = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Kinh doanh moi",
        phone: "0901000023",
        role: "sales",
      }),
    );
    expect(third.status).toBe(403);
    expect(await readError(third)).toBe("no_permission");
  });

  it("a hire with a taken phone, a second role, or the director chair is refused", async () => {
    signIn("user-director");
    const duplicate = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Trung so",
        phone: "0901000010",
        role: "sales",
      }),
    );
    expect(duplicate.status).toBe(409);
    expect(await readError(duplicate)).toBe("duplicate_phone");
    expect(count(db, "employee", "where phone = '0901000010'")).toBe(1);
    async function rejectedHire(body: Record<string, unknown>) {
      const refused = await createEmployeeMaster(
        env,
        request("POST", "http://local/api/access/employees", body),
      );
      expect(refused.status).toBe(400);
      return readError(refused);
    }

    expect(
      await rejectedHire({
        name: "Hai vai",
        phone: "0901000030",
        role: "sales",
        roles: ["sales", "accountant"],
      }),
    ).toBe("second_role");
    expect(
      await rejectedHire({
        name: "Giam doc moi",
        phone: "0901000031",
        role: "director",
      }),
    ).toBe("director_not_assignable");
    expect(
      await rejectedHire({
        name: "Vai la",
        phone: "0901000032",
        role: "owner",
      }),
    ).toBe("invalid_role");
    expect(
      await rejectedHire({ name: "", phone: "0901000033", role: "sales" }),
    ).toBe("invalid_employee_name");
    expect(
      await rejectedHire({ name: "Thieu so", phone: "", role: "sales" }),
    ).toBe("invalid_employee_phone");
    expect(count(db, "employee")).toBe(5);
  });

  it("a role move writes one log row, a no-op writes none", async () => {
    signIn("user-director");
    const moved = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/target", {
        role: "workshop_manager",
      }),
      "target",
    );
    expect(moved.status).toBe(200);
    const body = (await moved.json()) as {
      employee: { role: string };
      changed: number;
    };
    expect(body.employee.role).toBe("workshop_manager");
    expect(body.changed).toBe(1);
    expect((await listChanges(env, "employee", "target")).length).toBe(1);
    const same = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/target", {
        role: "workshop_manager",
      }),
      "target",
    );
    expect(((await same.json()) as { changed: number }).changed).toBe(0);
    expect((await listChanges(env, "employee", "target")).length).toBe(1);
    signIn("user-sales");
    const refused = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/target", {
        role: "sales",
      }),
      "target",
    );
    expect(refused.status).toBe(403);
    signIn("user-director");
    const missing = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/gone", {
        role: "sales",
      }),
      "gone",
    );
    expect(missing.status).toBe(404);
  });

  it("offboard leaves the row inactive with one log row", async () => {
    signIn("user-accountant");
    const gone = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/target/deactivate",
      } as Request,
      "target",
    );
    expect(gone.status).toBe(200);
    const body = (await gone.json()) as {
      employee: { status: string };
      changed: number;
    };
    expect(body.employee.status).toBe("inactive");
    expect(body.changed).toBe(1);
    expect((await listChanges(env, "employee", "target")).length).toBe(1);
    const again = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/target/deactivate",
      } as Request,
      "target",
    );
    expect(((await again.json()) as { changed: number }).changed).toBe(0);
    expect((await listChanges(env, "employee", "target")).length).toBe(1);
    signIn("user-sales");
    const refused = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/target/deactivate",
      } as Request,
      "target",
    );
    expect(refused.status).toBe(403);
  });

  it("refuses an action name outside the matrix", async () => {
    const refused = await checkAction(
      env,
      request("POST", "http://local/api/access/check", { action: "khong_co" }),
    );
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "unknown_intent" });
  });

  it("refuses employee ids that name no employee", async () => {
    signIn("user-director");
    const moved = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/employee-missing", {
        role: "accountant",
      }),
      "employee-missing",
    );
    expect(await moved.json()).toEqual({ error: "employee_not_found" });
    expect(moved.status).toBe(404);
    const offboarded = await deactivateEmployeeMaster(
      env,
      request(
        "POST",
        "http://local/api/access/employees/employee-missing/deactivate",
        {},
      ),
      "employee-missing",
    );
    expect(await offboarded.json()).toEqual({ error: "employee_not_found" });
    expect(offboarded.status).toBe(404);
  });

  it("history shows the hire, the move, and the offboard", async () => {
    signIn("user-director");
    await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/target", {
        role: "workshop_manager",
      }),
      "target",
    );
    await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/target/deactivate",
      } as Request,
      "target",
    );
    const history = await employeeHistory(
      env,
      {
        method: "GET",
        url: "http://local/api/access/employees/target/history",
      } as Request,
      "target",
    );
    expect(history.status).toBe(200);
    const fields = (
      (await history.json()) as { history: { field: string }[] }
    ).history.map((row) => row.field);
    expect(fields).toEqual(["status", "role"]);
  });

  it("an accountant cannot promote itself to workshop manager", async () => {
    signIn("user-accountant");
    const response = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/accountant", {
        role: "workshop_manager",
      }),
      "accountant",
    );
    expect(response.status).toBe(403);
    expect(await readError(response)).toBe("no_permission");
    const stored = db
      .prepare("select role from employee where id = 'accountant'")
      .get() as { role: string };
    expect(stored.role).toBe("accountant");
  });

  it("a workshop manager cannot promote itself to accountant", async () => {
    signIn("user-manager");
    const response = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/manager", {
        role: "accountant",
      }),
      "manager",
    );
    expect(response.status).toBe(403);
    const stored = db
      .prepare("select role from employee where id = 'manager'")
      .get() as { role: string };
    expect(stored.role).toBe("workshop_manager");
  });

  it("a workshop manager hiring an accountant gets no temporary password back", async () => {
    signIn("user-manager");
    const response = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Ke toan moi",
        phone: "0901000040",
        role: "accountant",
      }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { tempPassword?: string };
    expect(body.tempPassword).toBeUndefined();
    expect(count(db, "employee", "where phone = '0901000040'")).toBe(1);
  });

  it("an accountant cannot create a peer or a manager, demote or deactivate the director, or deactivate itself", async () => {
    signIn("user-accountant");
    const peer = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Ke toan hai",
        phone: "0901000041",
        role: "accountant",
      }),
    );
    expect(peer.status).toBe(403);
    const manager = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Quan ly hai",
        phone: "0901000042",
        role: "workshop_manager",
      }),
    );
    expect(manager.status).toBe(403);
    const demoted = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/director", {
        role: "sales",
      }),
      "director",
    );
    expect(demoted.status).toBe(403);
    const offboarded = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/director/deactivate",
      } as Request,
      "director",
    );
    expect(offboarded.status).toBe(403);
    const selfOffboard = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/accountant/deactivate",
      } as Request,
      "accountant",
    );
    expect(selfOffboard.status).toBe(403);
    const director = db
      .prepare("select role, status from employee where id = 'director'")
      .get() as { role: string; status: string };
    expect(director.role).toBe("director");
    expect(director.status).toBe("active");
    expect(
      count(db, "employee", "where phone in ('0901000041', '0901000042')"),
    ).toBe(0);
  });

  it("the director can still hire with a temporary password, promote and offboard", async () => {
    signIn("user-director");
    const hired = await createEmployeeMaster(
      env,
      request("POST", "http://local/api/access/employees", {
        name: "Ke toan moi",
        phone: "0901000043",
        role: "accountant",
      }),
    );
    expect(hired.status).toBe(201);
    const body = (await hired.json()) as { tempPassword?: string };
    expect(typeof body.tempPassword).toBe("string");
    expect(body.tempPassword!.length).toBeGreaterThanOrEqual(10);
    const promoted = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/target", {
        role: "accountant",
      }),
      "target",
    );
    expect(promoted.status).toBe(200);
    const offboarded = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/target/deactivate",
      } as Request,
      "target",
    );
    expect(offboarded.status).toBe(200);
    const selfOffboard = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/director/deactivate",
      } as Request,
      "director",
    );
    expect(selfOffboard.status).toBe(403);
  });

  it("the accountant and the workshop manager list, sales cannot", async () => {
    signIn("user-accountant");
    const seen = await listEmployees(env, {
      method: "GET",
      url: "http://local/x",
    } as Request);
    expect(seen.status).toBe(200);
    signIn("user-manager");
    const managed = await listEmployees(env, {
      method: "GET",
      url: "http://local/x",
    } as Request);
    expect(managed.status).toBe(200);
    signIn("user-sales");
    const refused = await listEmployees(env, {
      method: "GET",
      url: "http://local/x",
    } as Request);
    expect(refused.status).toBe(403);
  });
});
