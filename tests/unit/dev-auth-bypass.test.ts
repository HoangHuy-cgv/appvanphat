import { describe, expect, it } from "vitest";

import { createApp, type ModuleRoutes } from "../../api/app.ts";
import type { Env } from "../../src/modules/platform/public.ts";
import config from "../../cloudflare.config.ts";

const discovered = import.meta.glob<ModuleRoutes>(
  "../../src/modules/*/routes.ts",
  { eager: true },
);

const app = createApp(Object.values(discovered));

type EnvMap = Record<string, unknown>;

function configEnv(mode: string | undefined): EnvMap {
  const make = config as unknown as (context: { mode: string | undefined }) => {
    worker: { env: EnvMap };
  };
  return make({ mode }).worker.env;
}

describe("dev auth bypass", () => {
  it("keeps DEV_AUTH_BYPASS out of the production config", () => {
    expect(configEnv("production")).not.toHaveProperty("DEV_AUTH_BYPASS");
    expect(configEnv("development").DEV_AUTH_BYPASS).toEqual({
      type: "text",
      value: "1",
    });
  });

  it("fails closed: bypass and seed key only in the exact development mode", () => {
    for (const mode of [
      undefined,
      "",
      "production",
      "preview",
      "staging",
      "Development",
      "develop",
      "local",
    ]) {
      const env = configEnv(mode);
      expect(
        env,
        `mode=${String(mode)} must not bind DEV_AUTH_BYPASS`,
      ).not.toHaveProperty("DEV_AUTH_BYPASS");
      expect(
        env,
        `mode=${String(mode)} must not bind DEV_SEED_KEY`,
      ).not.toHaveProperty("DEV_SEED_KEY");
    }
    const local = configEnv("development");
    expect(local.DEV_AUTH_BYPASS).toEqual({ type: "text", value: "1" });
    expect(local).toHaveProperty("DEV_SEED_KEY");
  });

  it("answers 404 on the production config even when asked for a session", async () => {
    const response = await app.request(
      "/api/dev/session",
      { method: "POST" },
      configEnv("production") as unknown as Env,
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_dev" });
  });

  it("answers 404 for every flag value except the exact string 1", async () => {
    for (const DEV_AUTH_BYPASS of [undefined, "", "0", "true", "yes", "01"]) {
      const response = await app.request(
        "/api/dev/session",
        { method: "POST" },
        { DEV_AUTH_BYPASS } as unknown as Env,
      );
      expect(
        response.status,
        `DEV_AUTH_BYPASS=${String(DEV_AUTH_BYPASS)}`,
      ).toBe(404);
      await expect(response.json()).resolves.toEqual({ error: "not_dev" });
    }
  });

  it("hardens production routing, placement, and observability", () => {
    const make = config as unknown as (context: {
      mode: string | undefined;
    }) => {
      worker: {
        workersDev?: boolean;
        previewUrls?: boolean;
        placement?: { mode: string };
        observability?: {
          enabled?: boolean;
          redactQueryString?: boolean;
          issues?: { enabled?: boolean };
        };
      };
    };
    const { worker } = make({ mode: "production" });
    expect(worker.workersDev).toBe(false);
    expect(worker.previewUrls).toBe(false);
    expect(worker.placement).toEqual({ mode: "smart" });
    expect(worker.observability?.enabled).toBe(true);
    expect(worker.observability?.redactQueryString).toBe(true);
    expect(worker.observability?.issues?.enabled).toBe(true);
  });
});
