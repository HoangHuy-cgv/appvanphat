import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { createApp } from "./app.ts";
import { freshDatabase } from "../src/testing/db.ts";
import type { Env } from "../src/modules/platform/public.ts";
import { routes as accessRoutes } from "../src/modules/access/routes.ts";
import { createCredentialUser } from "../src/modules/platform/service/auth.ts";
import { routes as platformRoutes } from "../src/modules/platform/routes.ts";

function isolatedEnv(env: Env): Env {
  return { ...env, BETTER_AUTH_SECRET: `test-secret-${crypto.randomUUID()}` };
}

function openApp() {
  return createApp([{ routes: accessRoutes }, { routes: platformRoutes }]);
}

function countUsers(db: DatabaseSync): number {
  const row = db.prepare('select count(*) as total from "user"').get() as {
    total: number;
  };
  return Number(row.total);
}

function countSessions(db: DatabaseSync): number {
  const row = db.prepare("select count(*) as total from session").get() as {
    total: number;
  };
  return Number(row.total);
}

function postJson(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

describe("public email/password auth routes", () => {
  it("POST /api/auth/sign-in/email answers 404 and creates no session", async () => {
    const { db, env: rawEnv } = freshDatabase("v3-auth-routes-");
    const env = isolatedEnv(rawEnv);
    const app = openApp();
    await createCredentialUser(env, {
      name: "Ke toan",
      email: "0901000002@baobivanphat.invalid",
      password: "correct horse battery",
      phone: "0901000002",
    });
    const sessionsBefore = countSessions(db);
    const response = await app.request(
      "http://localhost/api/auth/sign-in/email",
      postJson({
        email: "0901000002@baobivanphat.invalid",
        password: "correct horse battery",
      }),
      env,
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
    expect(countSessions(db)).toBe(sessionsBefore);
  });

  it("POST /api/auth/sign-up/email answers 404 and creates no user row", async () => {
    const { db, env: rawEnv } = freshDatabase("v3-auth-routes-");
    const env = isolatedEnv(rawEnv);
    const app = openApp();
    const usersBefore = countUsers(db);
    const response = await app.request(
      "http://localhost/api/auth/sign-up/email",
      postJson({
        name: "Nguoi la",
        email: "stranger@example.invalid",
        password: "correct horse battery",
      }),
      env,
    );
    expect(response.status).toBe(404);
    expect(countUsers(db)).toBe(usersBefore);
  });

  it("the email password-reset pair answers 404", async () => {
    const { env: rawEnv } = freshDatabase("v3-auth-routes-");
    const env = isolatedEnv(rawEnv);
    const app = openApp();
    for (const path of [
      "/api/auth/request-password-reset",
      "/api/auth/reset-password",
    ]) {
      const response = await app.request(
        `http://localhost${path}`,
        postJson({ email: "0901000002@baobivanphat.invalid" }),
        env,
      );
      expect(response.status).toBe(404);
    }
  });

  it("the public phone OTP and password-reset endpoints answer 404", async () => {
    const { env: rawEnv } = freshDatabase("v3-auth-routes-");
    const env = isolatedEnv(rawEnv);
    const app = openApp();
    for (const path of [
      "/api/auth/phone-number/send-otp",
      "/api/auth/phone-number/verify",
      "/api/auth/phone-number/request-password-reset",
      "/api/auth/phone-number/reset-password",
    ]) {
      const response = await app.request(
        `http://localhost${path}`,
        postJson({ phoneNumber: "0901000002", code: "000000" }),
        env,
      );
      expect(response.status).toBe(404);
    }
  });

  it("internal credential creation still works and phone sign-in still answers", async () => {
    const { db, env: rawEnv } = freshDatabase("v3-auth-routes-");
    const env = isolatedEnv(rawEnv);
    const app = openApp();
    const created = await createCredentialUser(env, {
      name: "Ke toan",
      email: "0901000002@baobivanphat.invalid",
      password: "correct horse battery",
      phone: "0901000002",
    });
    expect(typeof created.userId).toBe("string");
    db.exec(
      "insert into employee (id, code, name, phone, role, must_change_password, user_id, status, created_at) values (" +
        `'employee-1', 'NV-00001', 'Ke toan', '0901000002', 'accountant', 0, '${created.userId}', 'active', 0)`,
    );
    const response = await app.request(
      "http://localhost/api/auth/sign-in/phone-number",
      postJson({
        phoneNumber: "0901000002",
        password: "correct horse battery",
      }),
      env,
    );
    expect(response.status).toBe(200);
  });
});
