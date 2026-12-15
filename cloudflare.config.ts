import { bindings, defineConfig, triggers } from "cf/config";

import * as entrypoint from "./api/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => {
  const production = mode === "production";
  // Fail closed: no dev bypass/seed binding outside exact development mode.
  const localDev = mode === "development";
  const devOrigin = process.env.E2E_BASE_URL ?? "http://localhost:5173";
  const origin = production ? "https://app.vanphat.io.vn" : devOrigin;

  return {
    worker: {
      name: "baobivanphat-v3",
      compatibilityDate: "2026-11-01",
      entrypoint,
      ...(production ? { domains: ["app.vanphat.io.vn"] } : {}),
      workersDev: false,
      previewUrls: false,
      placement: { mode: "smart" },
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: {
          enabled: true,
          headSamplingRate: 1,
          invocationLogs: true,
          persist: true,
        },
        issues: { enabled: true },
      },
      triggers: [triggers.scheduled({ schedule: "0 3 * * 1" })],
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"],
      },
      env: {
        DB: bindings.d1({ id: "54cacc79-0358-4364-9e1e-b4cadcfa0be0" }),
        MEDIA: bindings.r2({ name: "baobivanphat-v3-media" }),
        BETTER_AUTH_URL: bindings.text(origin),
        BETTER_AUTH_SECRET: bindings.secret(),
        ...(localDev
          ? {
              DEV_SEED_KEY: bindings.secret(),
              DEV_AUTH_BYPASS: bindings.text("1"),
            }
          : {}),
      },
    },
  };
});
