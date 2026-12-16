import { describe, expect, it } from "vitest";

import { routes } from "./routes.ts";

const CLOSED_PATHS = [
  "/api/auth/sign-in/email",
  "/api/auth/sign-up/*",
  "/api/auth/request-password-reset",
  "/api/auth/reset-password",
  "/api/auth/phone-number/send-otp",
  "/api/auth/phone-number/verify",
  "/api/auth/phone-number/request-password-reset",
  "/api/auth/phone-number/reset-password",
] as const;

describe("closed public auth routes", () => {
  it("every closed path is registered ahead of the wildcard and answers 404 not_found", async () => {
    for (const path of CLOSED_PATHS) {
      const route = routes.find(
        (candidate) => candidate.method === "POST" && candidate.path === path,
      );
      expect(route, path).toBeDefined();
      const response = await route!.handler({} as never);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "not_found" });
    }
    const wildcardIndex = routes.findIndex(
      (candidate) =>
        candidate.method === "POST" && candidate.path === "/api/auth/*",
    );
    for (const path of CLOSED_PATHS) {
      const index = routes.findIndex(
        (candidate) => candidate.method === "POST" && candidate.path === path,
      );
      expect(index).toBeLessThan(wildcardIndex);
    }
  });
});
