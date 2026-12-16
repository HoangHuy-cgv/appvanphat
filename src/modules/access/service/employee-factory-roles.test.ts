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

import { parseRoleCode } from "../model/roles.ts";
import {
  ASSIGNABLE_ROLES,
  isFactoryRole,
  parseEmployeeRoleCode,
  ROLE_CODES,
  ROLE_LABEL,
  SCREEN_ACCESS,
  SCREEN_CODES,
} from "../model/roles.ts";
import { listEmployees, readEmployeeById, readMe } from "./employee.ts";
import { resolveEmployeeSession } from "./session.ts";
import { signIn } from "./sign-in.ts";
import {
  deactivateEmployeeMaster,
  updateEmployeeRole,
} from "./employee-master.ts";

function signInAs(userId: string): void {
  holders.session = { userId, phone: null, name: userId };
}

function insertRow(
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

function openDatabase(): { db: DatabaseSync; env: Env } {
  const { db, env } = freshDatabase("v3-employee-factory-");
  db.exec("pragma foreign_keys = off");
  insertRow(db, {
    id: "director",
    code: "NV-00001",
    name: "Giam doc",
    phone: "0901000003",
    role: "director",
  });
  insertRow(db, {
    id: "tech",
    code: "NV-00011",
    name: "Tho ky thuat",
    phone: "0901000011",
    role: "technician",
  });
  insertRow(db, {
    id: "worker",
    code: "NV-00012",
    name: "Cong nhan",
    phone: "0901000012",
    role: "worker",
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

describe("factory floor roles", () => {
  let env: Env;

  beforeEach(() => {
    holders.session = null;
    ({ env } = openDatabase());
  });

  it("parseRoleCode still rejects technician, the production 500 cause", () => {
    expect(() => parseRoleCode("technician")).toThrow(
      "technician is not a role",
    );
    expect(() => parseRoleCode("worker")).toThrow("worker is not a role");
  });

  it("parses technician and worker as display-only employee roles", () => {
    expect(parseEmployeeRoleCode("technician")).toBe("technician");
    expect(parseEmployeeRoleCode("worker")).toBe("worker");
    expect(parseEmployeeRoleCode("director")).toBe("director");
    expect(isFactoryRole("technician")).toBe(true);
    expect(isFactoryRole("worker")).toBe(true);
    expect(isFactoryRole("sales")).toBe(false);
    expect(ROLE_LABEL.technician).toBe("Kỹ thuật");
    expect(ROLE_LABEL.worker).toBe("Công nhân");
  });

  it("lists technician and worker rows with HTTP 200", async () => {
    signInAs("user-director");
    const response = await listEmployees(env, {
      method: "GET",
      url: "http://local/x",
    } as Request);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      employees: { id: string; role: string; status: string }[];
    };
    const byId = new Map(body.employees.map((row) => [row.id, row]));
    expect(byId.get("tech")).toMatchObject({
      role: "technician",
      status: "active",
    });
    expect(byId.get("worker")).toMatchObject({
      role: "worker",
      status: "active",
    });
    expect(ROLE_LABEL[byId.get("tech")!.role as "technician"]).toBe("Kỹ thuật");
    expect(ROLE_LABEL[byId.get("worker")!.role as "worker"]).toBe("Công nhân");
  });

  it("grants factory roles zero app surface", () => {
    expect((ROLE_CODES as readonly string[]).includes("technician")).toBe(
      false,
    );
    expect((ROLE_CODES as readonly string[]).includes("worker")).toBe(false);
    expect((ASSIGNABLE_ROLES as readonly string[]).includes("technician")).toBe(
      false,
    );
    expect((ASSIGNABLE_ROLES as readonly string[]).includes("worker")).toBe(
      false,
    );
    for (const screen of SCREEN_CODES) {
      const holdersOf = SCREEN_ACCESS[screen] as readonly string[];
      expect(holdersOf.includes("technician")).toBe(false);
      expect(holdersOf.includes("worker")).toBe(false);
    }
  });

  it("refuses factory sessions cleanly, never throwing", async () => {
    signInAs("user-tech");
    await expect(
      resolveEmployeeSession(env, {
        method: "GET",
        url: "http://local/x",
      } as Request),
    ).resolves.toBeNull();
    const me = await readMe(env, {
      method: "GET",
      url: "http://local/api/access/me",
    } as Request);
    expect(me.status).toBe(403);
    expect(await readError(me)).toBe("no_permission");
    signInAs("user-worker");
    await expect(
      resolveEmployeeSession(env, {
        method: "GET",
        url: "http://local/x",
      } as Request),
    ).resolves.toBeNull();
  });

  it("refuses factory sign-in with the generic credential error and no session", async () => {
    const response = await signIn(
      env,
      request("POST", "http://local/api/auth/sign-in/phone-number", {
        phoneNumber: "0901000011",
        password: "whatever",
      }),
    );
    expect(response.status).toBe(401);
    expect(await readError(response)).toBe("wrong_credentials");
  });

  it("resolves factory rows by id for voucher display without throwing", async () => {
    await expect(readEmployeeById(env, "tech")).resolves.toMatchObject({
      id: "tech",
      name: "Tho ky thuat",
      role: "technician",
    });
  });

  it("rejects assigning a factory role, converts and offboards factory rows", async () => {
    signInAs("user-director");
    const refused = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/tech", {
        role: "technician",
      }),
      "tech",
    );
    expect(refused.status).toBe(400);
    expect(await readError(refused)).toBe("invalid_role");
    const moved = await updateEmployeeRole(
      env,
      request("PATCH", "http://local/api/access/employees/worker", {
        role: "sales",
      }),
      "worker",
    );
    expect(moved.status).toBe(200);
    expect(
      ((await moved.json()) as { employee: { role: string } }).employee.role,
    ).toBe("sales");
    const offboarded = await deactivateEmployeeMaster(
      env,
      {
        method: "POST",
        url: "http://local/api/access/employees/tech/deactivate",
      } as Request,
      "tech",
    );
    expect(offboarded.status).toBe(200);
    expect(
      (
        (await offboarded.json()) as {
          employee: { role: string; status: string };
        }
      ).employee,
    ).toMatchObject({
      role: "technician",
      status: "inactive",
    });
  });
});
