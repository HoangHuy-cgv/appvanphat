import { describe, expect, it } from "vitest";

import { createApp } from "../../api/app.ts";

function csrfApp() {
  const handler = () => Response.json({ ok: true });
  return createApp([
    {
      routes: [
        { method: "POST", path: "/api/write", access: "public", handler },
        { method: "DELETE", path: "/api/write", access: "public", handler },
        { method: "GET", path: "/api/write", access: "public", handler },
      ],
    },
  ]);
}

describe("csrf origin check", () => {
  it("blocks a cross-origin write naming cross_origin_forbidden", async () => {
    const response = await csrfApp().request("/api/write", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "cross_origin_forbidden" });
  });

  it("lets a same-origin write through", async () => {
    const response = await csrfApp().request("/api/write", {
      method: "DELETE",
      headers: { origin: "http://localhost" },
    });
    expect(response.status).toBe(200);
  });
});
