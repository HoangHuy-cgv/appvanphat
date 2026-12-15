import type { ShouldRevalidateFunctionArgs } from "react-router";
import { describe, expect, it } from "vitest";

import { shellShouldRevalidate } from "./shell-revalidate.ts";

function args(
  overrides: Partial<ShouldRevalidateFunctionArgs> = {},
): ShouldRevalidateFunctionArgs {
  return {
    currentUrl: new URL("http://localhost/sales"),
    currentParams: {},
    nextUrl: new URL("http://localhost/sales"),
    nextParams: {},
    defaultShouldRevalidate: true,
    ...overrides,
  };
}

describe("shell shouldRevalidate", () => {
  it("skips revalidation on child route mutations", () => {
    expect(
      shellShouldRevalidate(
        args({
          formMethod: "POST",
          formAction: "/catalog",
          actionResult: { status: 200 },
          nextUrl: new URL("http://localhost/catalog"),
        }),
      ),
    ).toBe(false);
  });

  it("keeps the offline mutation skip", () => {
    expect(
      shellShouldRevalidate(
        args({ actionResult: { error: "offline" }, formMethod: "POST" }),
      ),
    ).toBe(false);
  });

  it("revalidates on explicit revalidation of the same URL", () => {
    expect(shellShouldRevalidate(args())).toBe(true);
  });

  it("skips revalidation on screen and query navigation", () => {
    expect(
      shellShouldRevalidate(
        args({ nextUrl: new URL("http://localhost/production") }),
      ),
    ).toBe(false);
    expect(
      shellShouldRevalidate(
        args({
          currentUrl: new URL("http://localhost/catalog?tab=partner"),
          nextUrl: new URL("http://localhost/catalog?tab=employee"),
        }),
      ),
    ).toBe(false);
  });
});
