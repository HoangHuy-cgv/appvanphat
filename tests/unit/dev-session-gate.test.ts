import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp, type ModuleRoutes } from "../../api/app.ts";
import type { Env } from "../../src/modules/platform/public.ts";
import {
  freshDatabase,
  removeTemporaryDatabases,
} from "../../src/testing/db.ts";

const discovered = import.meta.glob<ModuleRoutes>(
  "../../src/modules/*/routes.ts",
  { eager: true },
);

const app = createApp(Object.values(discovered));
const SEED_KEY = "gate-test-seed-key";

type Gate = { db: ReturnType<typeof freshDatabase>["db"]; env: Env };

let gate: Gate;
let secretSequence = 0;

beforeEach(() => {
  gate = freshDatabase("v3-dev-session-gate-");
  secretSequence += 1;
});

function localEnv(overrides: Record<string, unknown> = {}): Env {
  return {
    ...gate.env,
    BETTER_AUTH_SECRET: `dev-session-gate-secret-${secretSequence}-0123456789`,
    DEV_AUTH_BYPASS: "1",
    DEV_SEED_KEY: SEED_KEY,
    ...overrides,
  } as unknown as Env;
}

async function postSession(
  env: Env,
  init: RequestInit = {},
): Promise<Response> {
  return app.request("/api/dev/session", { method: "POST", ...init }, env);
}

async function seedViaRoute(env: Env): Promise<void> {
  const seeded = await app.request(
    "/api/dev/seed",
    { method: "POST", headers: { "x-seed-key": SEED_KEY } },
    env,
  );
  expect(seeded.status, await seeded.clone().text()).toBe(200);
}

describe("dev session gate", () => {
  it("answers 404 with no cookie on the production config", async () => {
    const response = await postSession(
      {
        ...gate.env,
        DEV_AUTH_BYPASS: undefined,
        DEV_SEED_KEY: undefined,
      } as unknown as Env,
      { headers: { "x-seed-key": SEED_KEY } },
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_dev" });
    expect(response.headers.getSetCookie()).toHaveLength(0);
  });

  it("answers 404 when the bypass is on but no deployment secret is bound", async () => {
    const response = await postSession(localEnv({ DEV_SEED_KEY: undefined }), {
      headers: { "x-seed-key": SEED_KEY },
    });
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_dev" });
    expect(response.headers.getSetCookie()).toHaveLength(0);
  });

  it("answers 403 when the secret is missing or wrong", async () => {
    for (const headers of [{}, { "x-seed-key": "wrong-key" }]) {
      const response = await postSession(localEnv(), { headers });
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ error: "forbidden" });
      expect(response.headers.getSetCookie()).toHaveLength(0);
    }
  });

  it("answers 403 for a phone that is not a seeded dev account", async () => {
    const env = localEnv();
    await seedViaRoute(env);
    const response = await postSession(env, {
      headers: { "content-type": "application/json", "x-seed-key": SEED_KEY },
      body: JSON.stringify({ phone: "0901999999" }),
    });
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "forbidden" });
    expect(response.headers.getSetCookie()).toHaveLength(0);
  });

  it("opens a session for the seeded director when flag and secret are present", async () => {
    const env = localEnv();
    await seedViaRoute(env);
    const response = await postSession(env, {
      headers: { "content-type": "application/json", "x-seed-key": SEED_KEY },
      body: JSON.stringify({ phone: "0901000003" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie().length).toBeGreaterThan(0);
    const body = (await response.json()) as { ok: boolean; me: unknown };
    expect(body.ok).toBe(true);
    expect(body.me).not.toBeNull();
  });
});

afterAll(() => {
  removeTemporaryDatabases();
});
