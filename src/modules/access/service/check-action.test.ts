import { describe, expect, it } from "vitest";

import type { Env } from "../../platform/public.ts";
import { checkAction } from "./employee.ts";

function requestWithAction(action: unknown): Request {
  return new Request("http://local/api/access/check-action", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action }),
  });
}

const env = {} as Env;

describe("checkAction prototype guard", () => {
  it("rejects inherited keys like toString with unknown_intent", async () => {
    const response = await checkAction(env, requestWithAction("toString"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "unknown_intent" });
  });

  it("rejects constructor with unknown_intent", async () => {
    const response = await checkAction(env, requestWithAction("constructor"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "unknown_intent" });
  });
});
