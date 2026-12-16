import { describe, expect, it, vi } from "vitest";

const authFactoryCalls = vi.hoisted(() => ({ count: 0 }));

vi.mock("better-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("better-auth")>();
  return {
    ...actual,
    betterAuth: (...args: Parameters<typeof actual.betterAuth>) => {
      authFactoryCalls.count += 1;
      return actual.betterAuth(...args);
    },
  };
});

import { freshDatabase } from "../../../testing/db.ts";
import {
  handleAuth,
  readSession,
  sessionCookieAttributes,
  type Env,
} from "./auth.ts";

describe("sessionCookieAttributes", () => {
  it("pins httpOnly and lax sameSite with secure on https", () => {
    expect(
      sessionCookieAttributes({ BETTER_AUTH_URL: "https://app.example" }),
    ).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
    });
  });

  it("drops secure on http so local dev and E2E still work", () => {
    expect(
      sessionCookieAttributes({ BETTER_AUTH_URL: "http://localhost:8787" }),
    ).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    });
  });
});

describe("auth per-request DB binding", () => {
  it("binds env.DB per call instead of caching an auth instance across requests", async () => {
    const first = freshDatabase("v3-auth-isolate-1-");
    const second = freshDatabase("v3-auth-isolate-2-");
    const firstSignUp = await handleAuth(
      first.env,
      new Request("http://localhost/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "First User",
          email: "first@baobivanphat.invalid",
          password: "correct horse battery",
        }),
      }),
    );
    expect(firstSignUp.status).toBe(200);
    const firstCookie = firstSignUp.headers.getSetCookie()[0]?.split(";")[0];
    expect(firstCookie).toBeTruthy();

    expect(
      await readSession(
        first.env,
        new Request("http://localhost/api/access/me", {
          headers: { cookie: firstCookie ?? "" },
        }),
      ),
    ).toMatchObject({ name: "First User" });

    let secondPrepareCalls = 0;
    const originalPrepare = second.env.DB.prepare.bind(second.env.DB);
    const spiedSecondEnv: Env = {
      ...second.env,
      BETTER_AUTH_URL: first.env.BETTER_AUTH_URL,
      BETTER_AUTH_SECRET: first.env.BETTER_AUTH_SECRET,
      DB: {
        ...second.env.DB,
        prepare(query: string) {
          secondPrepareCalls += 1;
          return originalPrepare(query);
        },
      } as unknown as D1Database,
    };

    const sessionOnSecond = await readSession(
      spiedSecondEnv,
      new Request("http://localhost/api/access/me", {
        headers: { cookie: firstCookie ?? "" },
      }),
    );
    expect(sessionOnSecond).toBeNull();
    expect(secondPrepareCalls).toBeGreaterThan(0);
  });
});

describe("per-isolate auth memoization", () => {
  it("reuses one auth instance per DB binding, URL, and secret and never collides", async () => {
    const first = freshDatabase("v3-auth-memo-1-");
    const second = freshDatabase("v3-auth-memo-2-");
    authFactoryCalls.count = 0;
    const request = () => new Request("http://localhost/api/access/me");

    await readSession(first.env, request());
    await readSession(first.env, request());
    expect(authFactoryCalls.count).toBe(1);

    await readSession(
      {
        ...first.env,
        BETTER_AUTH_SECRET: `${first.env.BETTER_AUTH_SECRET}-rotated`,
      },
      request(),
    );
    expect(authFactoryCalls.count).toBe(2);

    await readSession(
      { ...first.env, BETTER_AUTH_URL: "http://localhost:9999" },
      request(),
    );
    expect(authFactoryCalls.count).toBe(3);

    await readSession(
      {
        ...second.env,
        BETTER_AUTH_URL: first.env.BETTER_AUTH_URL,
        BETTER_AUTH_SECRET: first.env.BETTER_AUTH_SECRET,
      },
      request(),
    );
    expect(authFactoryCalls.count).toBe(4);
  });

  it("invalidates a cookie when the auth secret rotates on the same DB", async () => {
    const fresh = freshDatabase("v3-auth-rotate-");
    const signUp = await handleAuth(
      fresh.env,
      new Request("http://localhost/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Rotate User",
          email: "rotate@baobivanphat.invalid",
          password: "correct horse battery",
        }),
      }),
    );
    expect(signUp.status).toBe(200);
    const cookie = signUp.headers.getSetCookie()[0]?.split(";")[0] ?? "";
    expect(cookie).not.toBe("");

    const sameSecret = await readSession(
      fresh.env,
      new Request("http://localhost/api/access/me", {
        headers: { cookie },
      }),
    );
    expect(sameSecret).toMatchObject({ name: "Rotate User" });

    const rotatedEnv: Env = {
      ...fresh.env,
      BETTER_AUTH_SECRET: `${fresh.env.BETTER_AUTH_SECRET}-rotated`,
    };
    const rotated = await readSession(
      rotatedEnv,
      new Request("http://localhost/api/access/me", {
        headers: { cookie },
      }),
    );
    expect(rotated).toBeNull();
  });
});
