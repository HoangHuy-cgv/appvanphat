import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { readJson, ResponseError, tryReadJson } from "./read-json.ts";

const RUNS = 100;

const statusWithBodyArb = fc
  .integer({ min: 200, max: 599 })
  .filter((status) => status !== 204 && status !== 205 && status !== 304);
const nonOkStatusArb = fc
  .integer({ min: 300, max: 599 })
  .filter((status) => status !== 304);
const okStatusArb = fc
  .integer({ min: 200, max: 299 })
  .filter((status) => status !== 204 && status !== 205);

function isMalformedJson(text: string): boolean {
  try {
    JSON.parse(text);
    return false;
  } catch {
    return true;
  }
}

const malformedBodyArb = fc
  .string({ maxLength: 32 })
  .filter((text) => isMalformedJson(text));

describe("readJson property", () => {
  it("throws only ResponseError carrying the status on non-ok responses, for any body", async () => {
    await fc.assert(
      fc.asyncProperty(
        nonOkStatusArb,
        fc.string({ maxLength: 32 }),
        async (status, body) => {
          let caught: unknown = null;
          let resolved = false;
          try {
            await readJson(new Response(body, { status }));
            resolved = true;
          } catch (error) {
            caught = error;
          }
          expect(resolved).toBe(false);
          expect(caught).toBeInstanceOf(ResponseError);
          const responseError = caught as ResponseError;
          expect(responseError.status).toBe(status);
          expect(responseError.name).toBe("ResponseError");
          expect(responseError.message).toBe(
            `the request failed with status ${String(status)}`,
          );
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("resolves the parsed value on ok responses with a valid JSON body", async () => {
    await fc.assert(
      fc.asyncProperty(okStatusArb, fc.jsonValue(), async (status, value) => {
        const body = JSON.stringify(value);
        const response = new Response(body, { status });
        await expect(readJson(response)).resolves.toEqual(JSON.parse(body));
      }),
      { numRuns: RUNS },
    );
  });
});

describe("tryReadJson property", () => {
  it("resolves null and never throws on malformed bodies, for any status", async () => {
    await fc.assert(
      fc.asyncProperty(
        statusWithBodyArb,
        malformedBodyArb,
        async (status, body) => {
          await expect(
            tryReadJson(new Response(body, { status })),
          ).resolves.toBeNull();
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("resolves the parsed value on any status with a valid JSON body", async () => {
    await fc.assert(
      fc.asyncProperty(
        statusWithBodyArb,
        fc.jsonValue(),
        async (status, value) => {
          const body = JSON.stringify(value);
          const response = new Response(body, { status });
          await expect(tryReadJson(response)).resolves.toEqual(
            JSON.parse(body),
          );
        },
      ),
      { numRuns: RUNS },
    );
  });
});
