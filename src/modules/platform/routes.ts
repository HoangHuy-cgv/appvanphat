import type { ApiRoute } from "./route.ts";
import { parsePrintProfile } from "./model/print-profile.ts";
import { jsonResponse } from "./route.ts";
import { handleAuth } from "./service/auth.ts";
import { handleClientError } from "./service/client-errors.ts";

function closedRoute(): Response {
  return jsonResponse({ error: "not_found" }, 404);
}

export const routes: ApiRoute[] = [
  {
    method: "POST",
    path: "/api/auth/sign-in/email",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "POST",
    path: "/api/auth/sign-up/*",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "POST",
    path: "/api/auth/request-password-reset",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "POST",
    path: "/api/auth/reset-password",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "POST",
    path: "/api/auth/phone-number/send-otp",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "POST",
    path: "/api/auth/phone-number/verify",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "POST",
    path: "/api/auth/phone-number/request-password-reset",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "POST",
    path: "/api/auth/phone-number/reset-password",
    access: "public",
    handler: closedRoute,
  },
  {
    method: "GET",
    path: "/api/auth/*",
    access: "public",
    handler: (c) => handleAuth(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/auth/*",
    access: "public",
    handler: (c) => handleAuth(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/print-profile",
    access: "authenticated",
    handler: (c) =>
      jsonResponse(parsePrintProfile(c.env.PRINT_PROFILE_JSON), 200),
  },
  {
    method: "POST",
    path: "/api/client-errors",
    access: "public",
    handler: (c) => handleClientError(c.req.raw),
  },
];
