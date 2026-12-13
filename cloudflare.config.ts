import { bindings, defineConfig, triggers } from "cf/config";

import * as entrypoint from "./api/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => {
  const production = mode === "production";
  // Fail closed: the dev bypass and seed secret exist only in the explicit
  // local-development mode. Unset, misspelled, preview, staging, or every
  // other mode gets neither binding, so a remote build cannot carry them
  // unless someone deliberately passes --mode development to a local dev
  // server (cf dev); the production/preview build scripts pin their modes.
  const localDev = mode === "development";
  const devOrigin = process.env.E2E_BASE_URL ?? "http://localhost:5173";
  const origin = production ? "https://app.vanphat.io.vn" : devOrigin;

  return {
    worker: {
      name: "baobivanphat-v3",
      compatibilityDate: "2026-11-01",
      entrypoint,
      ...(production ? { domains: ["app.vanphat.io.vn"] } : {}),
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
