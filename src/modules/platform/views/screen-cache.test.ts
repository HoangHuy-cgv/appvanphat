import { RouterContextProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { apiFetch } from "./read-json.ts";
import { cacheScreenLoader } from "./screen-cache.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("paints the last snapshot on revisit, refreshes it, and discards it after a write", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 204 })),
  );
  const source = vi.fn(async () => ({ rows: [1] }));
  const refreshed = vi.fn();
  const loader = cacheScreenLoader(source, refreshed);
  const args = {
    request: new Request("http://local/money?period=last_month"),
    params: {},
    context: new RouterContextProvider(),
    url: new URL("http://local/money?period=last_month"),
    pattern: "/money",
  } as Parameters<typeof loader>[0];
  expect(await loader(args)).toEqual({ rows: [1] });
  vi.setSystemTime(Date.now() + 1_001);
  let finish!: (data: { rows: number[] }) => void;
  source.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  expect(await loader(args)).toEqual({ rows: [1] });
  finish({ rows: [2] });
  await vi.waitFor(() => expect(refreshed).toHaveBeenCalledTimes(1));
  expect(await loader(args)).toEqual({ rows: [2] });
  await apiFetch("/api/money/vouchers", { method: "POST" });
  source.mockResolvedValueOnce({ rows: [3] });
  expect(await loader(args)).toEqual({ rows: [3] });
});
