import { afterEach, describe, expect, it, vi } from "vitest";

import { reportClientError, resetClientErrorBudget } from "./client-error.ts";

describe("reportClientError", () => {
  afterEach(() => {
    resetClientErrorBudget();
    vi.unstubAllGlobals();
  });

  it("posts the crash report without throwing when the network fails", async () => {
    const calls: unknown[] = [];
    vi.stubGlobal("fetch", async (...args: unknown[]) => {
      calls.push(args);
      throw new Error("offline");
    });
    await expect(
      reportClientError({ message: "render crash", path: "/sales" }),
    ).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("caps the reports per page load so a loop cannot flood the endpoint", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    for (let index = 0; index < 7; index += 1) {
      await reportClientError({ message: `crash ${String(index)}` });
    }
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("skips empty messages without touching the network", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await reportClientError({ message: "   " });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
