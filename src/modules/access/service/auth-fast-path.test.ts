import { beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../../../api/app.ts";
import { freshDatabase } from "../../../testing/db.ts";
import { trackQueries } from "../../../testing/queries.ts";
import type { Env } from "../../platform/public.ts";
import { createCredentialUser, jsonResponse } from "../../platform/public.ts";
import * as accessModule from "../routes.ts";
import { passwordGuard } from "./password.ts";
import { resolveEmployeeSession } from "./session.ts";
import { readMe } from "./employee.ts";

const PASSWORD = "correct horse battery";
const PHONE = "0901000002";

function isolatedEnv(env: Env): Env {
  return { ...env, BETTER_AUTH_SECRET: `test-secret-${crypto.randomUUID()}` };
}

function probeModule() {
  return {
    gates: [{ path: "/api/probe/*", handler: passwordGuard }],
    routes: [
      {
        method: "GET" as const,
        path: "/api/probe/session",
        access: "employee" as const,
        handler: async (c: {
          env: Env;
          req: { raw: Request };
        }): Promise<Response> => {
          const session = await resolveEmployeeSession(c.env, c.req.raw);
          return session === null
            ? jsonResponse({ error: "unauthorized" }, 401)
            : jsonResponse({ role: session.role }, 200);
        },
      },
    ],
  };
}

async function openAccount(prefix: string) {
  const fresh = freshDatabase(prefix);
  const env = isolatedEnv(fresh.env);
  const created = await createCredentialUser(env, {
    name: "Ke toan",
    email: `${PHONE}@baobivanphat.invalid`,
    password: PASSWORD,
    phone: PHONE,
  });
  fresh.db.exec(
    "insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values (" +
      `'employee-1', 'NV-00001', 'Ke toan', '${PHONE}', 'accountant', 0, '${created.userId}', 'active', 0)`,
  );
  const app = createApp([accessModule, probeModule()]);
  const login = await app.request(
    "http://localhost/api/auth/sign-in/phone-number",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phoneNumber: PHONE, password: PASSWORD }),
    },
    env,
  );
  expect(login.status).toBe(200);
  const cookies = login.headers.getSetCookie();
  const names = cookies.map((value) => value.split("=")[0] ?? "");
  expect(names).toContain("better-auth.session_token");
  expect(names).toContain("better-auth.session_data");
  const cookieHeader = cookies.map((value) => value.split(";")[0]).join("; ");
  const sessionCookie = cookies
    .find((value) => value.startsWith("better-auth.session_token="))!
    .split(";")[0]!;
  return { ...fresh, env, app, cookieHeader, sessionCookie };
}

function authQueryCount(queries: { sql: string }[]): number {
  return queries.filter((query) =>
    /from\s+"?(session|user|employee)"?\b/i.test(query.sql),
  ).length;
}

describe("per-request auth fast path with cookie cache", () => {
  let account: Awaited<ReturnType<typeof openAccount>>;

  beforeEach(async () => {
    account = await openAccount("v3-auth-fast-path-");
  });

  it("passwordGuard -> readMe uses one D1 auth query on a cookie-cache hit", async () => {
    const tracked = trackQueries(account.env);
    const response = await account.app.request(
      "http://localhost/api/access/me",
      { headers: { cookie: account.cookieHeader } },
      tracked.env,
    );
    expect(response.status).toBe(200);
    expect(authQueryCount(tracked.log.queries)).toBeLessThanOrEqual(1);
    expect(tracked.log.queries).toHaveLength(1);
  });

  it("passwordGuard -> resolveEmployeeSession uses one query on hit and two on miss", async () => {
    const hit = trackQueries(account.env);
    const hitResponse = await account.app.request(
      "http://localhost/api/probe/session",
      { headers: { cookie: account.cookieHeader } },
      hit.env,
    );
    expect(hitResponse.status).toBe(200);
    expect(await hitResponse.json()).toEqual({ role: "accountant" });
    expect(authQueryCount(hit.log.queries)).toBeLessThanOrEqual(1);

    const miss = trackQueries(account.env);
    const missResponse = await account.app.request(
      "http://localhost/api/probe/session",
      { headers: { cookie: account.sessionCookie } },
      miss.env,
    );
    expect(missResponse.status).toBe(200);
    expect(await missResponse.json()).toEqual({ role: "accountant" });
    expect(authQueryCount(miss.log.queries)).toBeLessThanOrEqual(2);
    expect(miss.log.queries).toHaveLength(2);
  });

  it("direct resolveEmployeeSession and readMe calls without passwordGuard fall back to D1", async () => {
    const directSession = trackQueries(account.env);
    const session = await resolveEmployeeSession(
      directSession.env,
      new Request("http://localhost/api/probe/session", {
        headers: { cookie: account.sessionCookie },
      }),
    );
    expect(session).toMatchObject({
      role: "accountant",
      employeeId: "employee-1",
    });
    expect(authQueryCount(directSession.log.queries)).toBeLessThanOrEqual(2);

    const directMe = trackQueries(account.env);
    const me = await readMe(
      directMe.env,
      new Request("http://localhost/api/access/me", {
        headers: { cookie: account.cookieHeader },
      }),
    );
    expect(me.status).toBe(200);
    expect(authQueryCount(directMe.log.queries)).toBeLessThanOrEqual(2);
  });

  it("still refuses an inactive employee with 403 and must_change_password with 409 on a cache hit", async () => {
    account.db.exec(
      "update employee set status = 'inactive' where id = 'employee-1'",
    );
    const inactive = await account.app.request(
      "http://localhost/api/access/me",
      { headers: { cookie: account.cookieHeader } },
      account.env,
    );
    expect(inactive.status).toBe(403);
    expect(await inactive.json()).toEqual({ error: "inactive_employee" });

    account.db.exec(
      "update employee set status = 'active', must_change_password = 1 where id = 'employee-1'",
    );
    const blocked = await account.app.request(
      "http://localhost/api/access/me",
      { headers: { cookie: account.cookieHeader } },
      account.env,
    );
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toEqual({ error: "must_change_password" });
  });
});
