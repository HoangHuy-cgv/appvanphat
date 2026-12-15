import { describe, expect, it } from "vitest";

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
