import { describe, expect, it } from "vitest";

import { readJson, ResponseError, tryReadJson } from "./read-json.ts";

describe("readJson", () => {
  it("returns the body when the response is ok", async () => {
    const response = new Response(JSON.stringify({ code: "DH-2611-001" }), {
      status: 200,
    });
    await expect(readJson<{ code: string }>(response)).resolves.toEqual({
      code: "DH-2611-001",
    });
  });

  it("throws ResponseError when the response is not ok", async () => {
    const response = new Response(JSON.stringify({ error: "forbidden" }), {
      status: 403,
    });
    await expect(readJson(response)).rejects.toBeInstanceOf(ResponseError);
  });
});

describe("tryReadJson", () => {
  it("returns the body for an error response", async () => {
    const response = new Response(JSON.stringify({ error: "forbidden" }), {
      status: 403,
    });
    await expect(tryReadJson<{ error: string }>(response)).resolves.toEqual({
      error: "forbidden",
    });
  });

  it("returns null when the body is not JSON", async () => {
    const response = new Response("not json", { status: 200 });
    await expect(tryReadJson(response)).resolves.toBeNull();
  });
});
