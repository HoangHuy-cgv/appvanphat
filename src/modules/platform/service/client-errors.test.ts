import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../../../api/app.ts";
import { handleClientError } from "./client-errors.ts";
import { routes } from "../routes.ts";

function loggedJson(spy: { mock: { calls: unknown[][] } }): unknown[] {
  return spy.mock.calls.map((call) => JSON.parse(String(call[0])));
}

describe("handleClientError", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("accepts a valid report with 200 and a sanitized structured log", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleClientError(
      new Request("http://localhost/api/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message: "render crash password=hunter2",
          stack: "Error: x\n    at render (token=abc)",
          path: "/sales?phone=0901000009",
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const logs = loggedJson(error);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      level: "error",
      source: "client",
      code: "client_error",
      path: "/sales",
    });
    expect(JSON.stringify(logs[0])).not.toContain("hunter2");
    expect(JSON.stringify(logs[0])).not.toContain("0901000009");
  });

  it("stays silent and clean on malformed, empty, and oversized bodies", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const malformed = await handleClientError(
      new Request("http://localhost/api/client-errors", {
        method: "POST",
        body: "{not json",
      }),
    );
    const empty = await handleClientError(
      new Request("http://localhost/api/client-errors", { method: "POST" }),
    );
    const oversized = await handleClientError(
      new Request("http://localhost/api/client-errors", {
        method: "POST",
        body: JSON.stringify({ message: "x".repeat(9000) }),
      }),
    );
    const wrongShape = await handleClientError(
      new Request("http://localhost/api/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note: "no message field" }),
      }),
    );
    for (const response of [malformed, empty, oversized, wrongShape]) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
    }
    expect(error).not.toHaveBeenCalled();
  });

  it("rejects a declared oversized body without reading or logging it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleClientError(
      new Request("http://localhost/api/client-errors", {
        method: "POST",
        headers: { "content-length": "1048576" },
        body: JSON.stringify({ message: "tiny actual body" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(error).not.toHaveBeenCalled();
  });

  it("cuts a streaming over-cap body without buffering or logging it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(`{"message":"${"x".repeat(9000)}"}`),
        );
        controller.close();
      },
    });
    const response = await handleClientError(
      new Request("http://localhost/api/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: stream,
        duplex: "half",
      } as RequestInit),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(error).not.toHaveBeenCalled();
  });

  it("mounts on the app with security headers and never answers 5xx", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const app = createApp([{ routes }]);
    const response = await app.request("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "boundary caught" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain(
      "default-src 'none'",
    );
    expect(await response.json()).toEqual({ ok: true });
  });
});
