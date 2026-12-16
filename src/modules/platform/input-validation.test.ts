import { describe, expect, it } from "vitest";

import { createApp } from "../../../api/app.ts";
import {
  InputError,
  isInputError,
  readBody,
  routeParam,
  textOrNull,
} from "./public.ts";

function bodyRequest(
  body: string | null,
  contentType = "application/json",
): Request {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: body === null ? {} : { "content-type": contentType },
    body,
  });
}

function expectInputError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(isInputError(error)).toBe(true);
    expect((error as InputError).code).toBe(code);
    return;
  }
  throw new Error(`expected InputError ${code}`);
}
function paramContext(
  value: string | undefined,
): Parameters<typeof routeParam>[0] {
  return {
    req: { param: () => value, path: "/api/test/:id" },
  } as unknown as Parameters<typeof routeParam>[0];
}

describe("readBody strict shape", () => {
  it("rejects malformed JSON with invalid_body", async () => {
    await expect(readBody(bodyRequest("{oops"))).rejects.toMatchObject({
      name: "InputError",
      code: "invalid_body",
    });
  });

  it.each([
    ["array", "[]"],
    ["number", "123"],
    ["string", '"hi"'],
    ["null", "null"],
    ["boolean", "true"],
  ])(
    "rejects %s bodies with invalid_body instead of {}",
    async (_label, raw) => {
      await expect(readBody(bodyRequest(raw))).rejects.toMatchObject({
        code: "invalid_body",
      });
    },
  );

  it("keeps empty bodies as {} for bodiless writes", async () => {
    await expect(readBody(bodyRequest(null))).resolves.toEqual({});
    await expect(readBody(bodyRequest(""))).resolves.toEqual({});
    await expect(readBody(bodyRequest("   "))).resolves.toEqual({});
  });

  it("parses plain objects", async () => {
    await expect(readBody(bodyRequest('{"note":"hi"}'))).resolves.toEqual({
      note: "hi",
    });
  });
});

describe("textOrNull strict shape", () => {
  it.each([[12345], [{ x: 1 }], [["a"]], [true]])(
    "rejects %p with invalid_text instead of null",
    (value) => {
      expectInputError(() => textOrNull(value), "invalid_text");
    },
  );

  it("keeps omitted and blank values as null", () => {
    expect(textOrNull(undefined)).toBeNull();
    expect(textOrNull(null)).toBeNull();
    expect(textOrNull("")).toBeNull();
    expect(textOrNull("   ")).toBeNull();
  });

  it("trims kept text", () => {
    expect(textOrNull("  hi  ")).toBe("hi");
  });
});

describe("routeParam strict shape", () => {
  it.each([
    ["550e8400-e29b-41d4-a716-446655440000"],
    ["PX-00001"],
    ["px-done"],
    ["wo-1"],
    ["order-1"],
    ["design-file-550e8400-e29b-41d4-a716-446655440000.png"],
  ])("accepts valid id %p", (value) => {
    expect(routeParam(paramContext(value), "id")).toBe(value);
  });

  it.each([
    [undefined],
    [""],
    ["   "],
    [" a "],
    ["../x"],
    ["a/b"],
    ["a\\b"],
    ["a\0b"],
    ["a\tb"],
    ["x".repeat(201)],
  ])("rejects malformed id %p with invalid_id", (value) => {
    expectInputError(() => routeParam(paramContext(value), "id"), "invalid_id");
  });
});

describe("strict input over HTTP", () => {
  function shapeApp() {
    return createApp([
      {
        routes: [
          {
            method: "POST",
            path: "/api/shape",
            access: "public",
            handler: async (c) => {
              const body = await readBody(c.req.raw);
              return Response.json({ body });
            },
          },
          {
            method: "GET",
            path: "/api/shape/:id",
            access: "public",
            handler: (c) => Response.json({ id: routeParam(c, "id") }),
          },
          {
            method: "POST",
            path: "/api/shape-text",
            access: "public",
            handler: async (c) => {
              const body = await readBody(c.req.raw);
              return Response.json({ note: textOrNull(body.note) });
            },
          },
        ],
      },
    ]);
  }

  it("returns 400 invalid_body for array and malformed bodies", async () => {
    const app = shapeApp();
    for (const raw of ["[]", "123", "{oops"]) {
      const response = await app.request("/api/shape", {
        method: "POST",
        body: raw,
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalid_body" });
    }
  });

  it("returns 400 invalid_text for mistyped fields, never null or 500", async () => {
    const app = shapeApp();
    for (const note of ["12345", '{"x":1}', '["a"]']) {
      const response = await app.request("/api/shape-text", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: `{"note":${note}}`,
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalid_text" });
    }
  });

  it("returns 400 invalid_id for malformed params and 200 for valid ones", async () => {
    const app = shapeApp();
    for (const id of ["%20", "a%00b", "a%5Cb", "a%2Fb"]) {
      const response = await app.request(`/api/shape/${id}`);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalid_id" });
    }
    const tooLong = await app.request(`/api/shape/${"x".repeat(201)}`);
    expect(tooLong.status).toBe(400);
    expect(await tooLong.json()).toEqual({ error: "invalid_id" });
    const traversal = await app.request("/api/shape/..");
    expect([400, 404]).toContain(traversal.status);
    const ok = await app.request("/api/shape/px-done");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ id: "px-done" });
  });
});
