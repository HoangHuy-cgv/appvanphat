import { describe, expect, it, vi } from "vitest";

import type { APIRequestContext } from "@playwright/test";

vi.mock("node:fs", () => ({ existsSync: vi.fn(() => true) }));
vi.mock("node:fs/promises", () => ({
  readFile: vi.fn(async () => "DEV_SEED_KEY=test-key\n"),
}));

const { resetFixture } = await import("../e2e/fixture");

function fakeRequest() {
  const post = vi.fn(async () => ({ status: () => 200 }));
  return { request: { post } as unknown as APIRequestContext, post };
}

describe("resetFixture scope", () => {
  it("posts only the seed key by default", async () => {
    const { request, post } = fakeRequest();
    await resetFixture(request);
    expect(post.mock.calls).toEqual([
      ["/api/dev/seed", { headers: { "x-seed-key": "test-key" } }],
    ]);
  });

  it("posts only the seed key for an explicit undefined scope", async () => {
    const { request, post } = fakeRequest();
    await resetFixture(request, undefined);
    expect(post.mock.calls).toEqual([
      ["/api/dev/seed", { headers: { "x-seed-key": "test-key" } }],
    ]);
  });

  it("adds the scope header alongside the seed key", async () => {
    const { request, post } = fakeRequest();
    await resetFixture(request, "worker-1");
    expect(post.mock.calls).toEqual([
      [
        "/api/dev/seed",
        { headers: { "x-seed-key": "test-key", "x-e2e-scope": "worker-1" } },
      ],
    ]);
  });
});
