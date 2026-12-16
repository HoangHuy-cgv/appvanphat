import type { Context, Next } from "hono";

import type { Env } from "./service/auth.ts";

import { InputError } from "./model/input-error.ts";
import { isRecord } from "./model/record.ts";

export { InputError } from "./model/input-error.ts";

type ApiMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

type ApiContext = Context<{ Bindings: Env }>;

type ApiHandler = (context: ApiContext) => Response | Promise<Response>;

export type ApiGate = (
  context: ApiContext,
  next: Next,
) => Promise<Response | void>;

type RouteAccess = "public" | "authenticated" | "employee";

export type ApiRoute = {
  method: ApiMethod;
  path: string;
  access: RouteAccess;
  handler: ApiHandler;
};

export type ApiGateEntry = { path: string; handler: ApiGate };

export function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function unauthorizedResponse(): Response {
  return jsonResponse({ error: "unauthorized" }, 401);
}

export function forbiddenResponse(): Response {
  return jsonResponse({ error: "no_permission" }, 403);
}

export async function readRequestJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function readBody(
  request: Request,
): Promise<Record<string, unknown>> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new InputError("invalid_body", "the request body is not readable");
  }
  if (text.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new InputError("invalid_body", "the request body is not valid JSON");
  }
  if (!isRecord(parsed)) {
    throw new InputError(
      "invalid_body",
      "the request body must be a JSON object",
    );
  }
  return parsed;
}

const MAX_PARAM_LENGTH = 200;

export function routeParam(context: ApiContext, name: string): string {
  const value = context.req.param(name);
  if (value === undefined) {
    throw new InputError(
      "invalid_id",
      `route ${context.req.path} carries no "${name}" parameter`,
    );
  }
  if (value.trim() === "")
    throw new InputError("invalid_id", `route parameter "${name}" is empty`);
  if (value !== value.trim())
    throw new InputError(
      "invalid_id",
      `route parameter "${name}" carries surrounding whitespace`,
    );
  if (value.length > MAX_PARAM_LENGTH) {
    throw new InputError(
      "invalid_id",
      `route parameter "${name}" is longer than ${MAX_PARAM_LENGTH} characters`,
    );
  }
  if (/[\0-\x1f\x7f]/.test(value)) {
    throw new InputError(
      "invalid_id",
      `route parameter "${name}" carries control characters`,
    );
  }
  if (value.includes("..") || value.includes("/") || value.includes("\\")) {
    throw new InputError(
      "invalid_id",
      `route parameter "${name}" carries a path shape`,
    );
  }
  return value;
}
