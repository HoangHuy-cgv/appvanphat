import { Hono } from "hono";

import type {
  ApiGateEntry,
  ApiRoute,
  Env,
} from "../src/modules/platform/public.ts";
import {
  buildServerErrorLog,
  isInputError,
  resolveRequestId,
} from "../src/modules/platform/public.ts";

export type ModuleRoutes = { gates?: ApiGateEntry[]; routes?: ApiRoute[] };

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["strict-transport-security", "max-age=31536000; includeSubDomains"],
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["referrer-policy", "strict-origin-when-cross-origin"],
  ["permissions-policy", "camera=(), microphone=(), geolocation=()"],
  [
    "content-security-policy",
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  ],
];

export function setSecurityHeaders(headers: Headers): void {
  for (const [name, value] of SECURITY_HEADERS) {
    if (!headers.has(name)) headers.set(name, value);
  }
}

function withSecurityHeaders(response: Response): Response {
  try {
    setSecurityHeaders(response.headers);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    setSecurityHeaders(headers);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

function withServerTiming(response: Response, startedAt: number): Response {
  const timing = `app;dur=${Math.max(0, performance.now() - startedAt).toFixed(1)}`;
  try {
    response.headers.set("Server-Timing", timing);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    headers.set("Server-Timing", timing);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

const UNSAFE_METHODS: ReadonlySet<string> = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

export type RateLimitConfig = {
  authMax: number;
  mutateMax: number;
  windowMs: number;
};

const DEFAULT_RATE_LIMITS: RateLimitConfig = {
  authMax: 60,
  mutateMax: 600,
  windowMs: 60_000,
};

let rateLimitConfig: RateLimitConfig = { ...DEFAULT_RATE_LIMITS };

const rateLimitBuckets = new Map<string, number[]>();

export function configureRateLimits(next: Partial<RateLimitConfig>): void {
  rateLimitConfig = { ...rateLimitConfig, ...next };
}

export function resetRateLimits(): void {
  rateLimitConfig = { ...DEFAULT_RATE_LIMITS };
  rateLimitBuckets.clear();
}

function clientKey(context: { req: { raw: Request } }): string {
  const headers = context.req.raw.headers;
  const connecting = headers.get("cf-connecting-ip")?.trim();
  if (connecting) return connecting.toLowerCase();
  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwarded) return forwarded;
  return "local";
}

function rateLimitBucket(
  path: string,
  method: string,
): "auth" | "mutate" | null {
  if (!isApiPath(path)) return null;
  if (
    method === "POST" &&
    (/^\/api\/auth\//.test(path) || path === "/api/access/unlock")
  ) {
    return "auth";
  }
  if (UNSAFE_METHODS.has(method) && !/^\/api\/dev\//.test(path))
    return "mutate";
  return null;
}

function takeRateLimitSlot(
  bucket: string,
  key: string,
  now: number,
): number | null {
  const { authMax, mutateMax, windowMs } = rateLimitConfig;
  const max = bucket === "auth" ? authMax : mutateMax;
  const mapKey = `${bucket}:${key}`;
  const seen = rateLimitBuckets.get(mapKey) ?? [];
  const fresh = seen.filter((at) => now - at < windowMs);
  if (fresh.length >= max) {
    rateLimitBuckets.set(mapKey, fresh);
    const oldest = fresh[0] ?? now;
    return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
  }
  fresh.push(now);
  if (rateLimitBuckets.size > 10_000 && !rateLimitBuckets.has(mapKey)) {
    rateLimitBuckets.clear();
  }
  rateLimitBuckets.set(mapKey, fresh);
  return null;
}

function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

function hostOf(value: string): string | null {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

function requestHosts(
  url: string,
  headers: Headers,
  authUrl: unknown,
): string[] {
  const hosts: string[] = [];
  const requestHost = hostOf(url);
  if (requestHost) hosts.push(requestHost);
  for (const name of ["host", "x-forwarded-host"]) {
    const raw = headers.get(name)?.split(",")[0]?.trim().toLowerCase();
    if (raw) hosts.push(raw);
  }
  if (typeof authUrl === "string" && authUrl) {
    const authHost = hostOf(authUrl);
    if (authHost) hosts.push(authHost);
  }
  return hosts;
}

function hostAllowed(origin: URL, hosts: string[]): boolean {
  return hosts.some((host) => host === origin.host.toLowerCase());
}

export function createApp(modules: ModuleRoutes[]) {
  const app = new Hono<{ Bindings: Env }>();
  app.use(async (context, next) => {
    const startedAt = performance.now();
    const finalize = (response: Response) => {
      const secured = withSecurityHeaders(response);
      return isApiPath(context.req.path)
        ? withServerTiming(secured, startedAt)
        : secured;
    };
    const bucket = rateLimitBucket(
      context.req.path,
      context.req.method.toUpperCase(),
    );
    if (bucket !== null) {
      const retryAfter = takeRateLimitSlot(
        bucket,
        clientKey(context),
        Date.now(),
      );
      if (retryAfter !== null) {
        context.header("Retry-After", String(retryAfter));
        return finalize(context.json({ error: "too_many_requests" }, 429));
      }
    }
    await next();
    context.res = finalize(context.res);
    return;
  });
  app.use(async (context, next) => {
    const method = context.req.method.toUpperCase();
    if (isApiPath(context.req.path) && UNSAFE_METHODS.has(method)) {
      const headers = context.req.raw.headers;
      const hosts = requestHosts(
        context.req.url,
        headers,
        (context.env as Partial<Env> | undefined)?.BETTER_AUTH_URL,
      );
      const originRaw = headers.get("origin");
      if (originRaw) {
        let origin: URL | null = null;
        try {
          origin = new URL(originRaw);
        } catch {
          origin = null;
        }
        if (!origin || !hostAllowed(origin, hosts)) {
          return withSecurityHeaders(
            context.json({ error: "cross_origin_forbidden" }, 403),
          );
        }
      } else {
        const refererRaw = headers.get("referer");
        if (refererRaw) {
          let referer: URL | null = null;
          try {
            referer = new URL(refererRaw);
          } catch {
            referer = null;
          }
          if (!referer || !hostAllowed(referer, hosts)) {
            return withSecurityHeaders(
              context.json({ error: "cross_origin_forbidden" }, 403),
            );
          }
        } else {
          const fetchSite = headers.get("sec-fetch-site")?.toLowerCase();
          if (fetchSite === "cross-site") {
            return withSecurityHeaders(
              context.json({ error: "cross_origin_forbidden" }, 403),
            );
          }
        }
      }
    }
    await next();
    return;
  });
  app.onError((error, context) => {
    if (isInputError(error)) {
      return withSecurityHeaders(context.json({ error: error.code }, 400));
    }
    if (typeof error === "object" && error !== null && "getResponse" in error) {
      const raw = (error as { getResponse: () => Response }).getResponse();
      return withSecurityHeaders(context.newResponse(raw.body, raw));
    }
    const requestId = resolveRequestId(context.req.raw);
    console.error(
      JSON.stringify(
        buildServerErrorLog({
          method: context.req.method.toUpperCase(),
          path: context.req.path,
          requestId,
          status: 500,
          error,
        }),
      ),
    );
    return withSecurityHeaders(context.text("Internal Server Error", 500));
  });
  for (const module of modules) {
    for (const gate of module.gates ?? []) app.use(gate.path, gate.handler);
    for (const route of module.routes ?? [])
      app.on(route.method, route.path, route.handler);
  }
  return app;
}
