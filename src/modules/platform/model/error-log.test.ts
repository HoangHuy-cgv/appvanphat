import { describe, expect, it } from "vitest";

import {
  buildClientErrorLog,
  buildServerErrorLog,
  parseClientErrorReport,
  redactSecrets,
  resolveRequestId,
  truncateText,
} from "./error-log.ts";

describe("redactSecrets", () => {
  it("masks credential pairs without touching surrounding text", () => {
    expect(redactSecrets("login password=hunter2 ok")).toBe(
      "login password=[redacted] ok",
    );
    expect(redactSecrets("t=1&api_key=abc123&u=2")).toBe(
      "t=1&api_key=[redacted]&u=2",
    );
  });

  it("masks bearer tokens and cookie headers", () => {
    expect(redactSecrets("Bearer abc.def.ghi")).toBe("Bearer [redacted]");
    expect(redactSecrets("cookie: sessionid=xyz; theme=dark")).toBe(
      "cookie: [redacted]; theme=dark",
    );
    expect(redactSecrets("authorization: Bearer xyz")).toBe(
      "authorization: [redacted]",
    );
  });

  it("masks basic credentials as well as bearer tokens", () => {
    expect(redactSecrets("authorization: Basic dXNlcjpwYXNz")).toBe(
      "authorization: [redacted]",
    );
    expect(redactSecrets("authorization: Basic abc123, other")).toBe(
      "authorization: [redacted], other",
    );
  });

  it("leaves ordinary messages untouched", () => {
    expect(redactSecrets("cannot read property of undefined")).toBe(
      "cannot read property of undefined",
    );
  });
});

describe("truncateText", () => {
  it("keeps short text and marks a cut", () => {
    expect(truncateText("abc", 10)).toBe("abc");
    const cut = truncateText("abcdefghij", 4);
    expect(cut.length).toBeLessThanOrEqual(20);
    expect(cut).toContain("truncated");
  });
});

describe("buildServerErrorLog", () => {
  it("emits the structured shape the tail query reads", () => {
    const error = new Error("boom");
    error.stack = "Error: boom\n    at test (file.ts:1:1)";
    const log = buildServerErrorLog({
      method: "POST",
      path: "/api/sales/orders",
      requestId: "req-1",
      status: 500,
      error,
      timestamp: "2026-12-08T11:00:00.000Z",
    });
    expect(log).toMatchObject({
      level: "error",
      source: "server",
      timestamp: "2026-12-08T11:00:00.000Z",
      requestId: "req-1",
      method: "POST",
      path: "/api/sales/orders",
      status: 500,
      name: "Error",
      code: "internal_error",
      message: "boom",
    });
    expect(log.stack).toContain("at test");
  });

  it("keeps a valid error code and redacts secrets from message and stack", () => {
    const error = new Error("sign-in failed password=hunter2");
    error.stack = "Error: x\n    at auth (token=abc123)";
    const log = buildServerErrorLog({
      method: "GET",
      path: "/api/access/me",
      requestId: "req-2",
      status: 500,
      error: Object.assign(error, { code: "db_timeout" }),
    });
    expect(log.code).toBe("db_timeout");
    expect(log.message).toBe("sign-in failed password=[redacted]");
    expect(log.stack).toContain("token=[redacted]");
    expect(JSON.stringify(log)).not.toContain("hunter2");
  });

  it("truncates an oversized stack and survives a non-error throw", () => {
    const log = buildServerErrorLog({
      method: "GET",
      path: "/api/open",
      requestId: "req-3",
      status: 500,
      error: { stack: `x=${"y".repeat(5000)}`, name: 42 },
    });
    expect(log.name).toBe("UnknownError");
    expect(log.stack ?? "").toContain("truncated");
    const thrown = buildServerErrorLog({
      method: "GET",
      path: "/api/open",
      requestId: "req-4",
      status: 500,
      error: "plain string failure",
    });
    expect(thrown.message).toBe("plain string failure");
    expect(thrown.stack).toBeUndefined();
  });
});

describe("parseClientErrorReport", () => {
  it("accepts a minimal report and strips the query string", () => {
    expect(
      parseClientErrorReport({
        message: "null is not an object",
        url: "/sales?phone=0901000009",
        stack: "Error: x\n    at render",
      }),
    ).toMatchObject({ message: "null is not an object", path: "/sales" });
  });

  it("rejects bodies without a usable message", () => {
    expect(parseClientErrorReport(null)).toBeNull();
    expect(parseClientErrorReport([])).toBeNull();
    expect(parseClientErrorReport({ message: "   " })).toBeNull();
    expect(parseClientErrorReport({ message: 42 })).toBeNull();
    expect(parseClientErrorReport({ stack: "x" })).toBeNull();
  });

  it("redacts secrets and caps field lengths", () => {
    const report = parseClientErrorReport({
      message: `password=${"p".repeat(900)}`,
      stack: `at render ${"t".repeat(4000)} token=abc`,
      path: `/${"a".repeat(400)}`,
    });
    expect(report?.message).toBe("password=[redacted]");
    expect(report?.stack ?? "").toContain("truncated");
    expect(report?.path.length ?? 0).toBeLessThanOrEqual(220);
  });
});

describe("resolveRequestId", () => {
  it("caps an incoming request id and generates one when absent", () => {
    const capped = resolveRequestId(
      new Request("http://localhost/api/x", {
        headers: { "x-request-id": `req-${"y".repeat(500)}` },
      }),
    );
    expect(capped).toBe(`req-${"y".repeat(500)}`.slice(0, 100));
    const generated = resolveRequestId(new Request("http://localhost/api/x"));
    expect(generated.trim()).not.toBe("");
  });
});

describe("buildClientErrorLog", () => {
  it("tags the client source with a 500 status for tail alerts", () => {
    const log = buildClientErrorLog({
      report: { message: "render crash", path: "/sales" },
      requestId: "req-9",
      timestamp: "2026-12-08T11:00:00.000Z",
    });
    expect(log).toMatchObject({
      level: "error",
      source: "client",
      requestId: "req-9",
      method: "POST",
      path: "/sales",
      status: 500,
      name: "ClientError",
      code: "client_error",
      message: "render crash",
    });
    expect(log.stack).toBeUndefined();
  });
});
