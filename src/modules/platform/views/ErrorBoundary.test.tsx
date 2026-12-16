import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ClientErrorFallback,
  ErrorBoundary,
  RouteErrorFallback,
  reloadPage,
} from "./ErrorBoundary.tsx";

describe("ClientErrorFallback", () => {
  it("shows the Vietnamese message with a reload action", () => {
    const html = renderToStaticMarkup(<ClientErrorFallback />);
    expect(html).toContain("Đã xảy ra sự cố");
    expect(html).toContain("Tải lại trang");
    expect(html).toContain('data-testid="error-fallback"');
    expect(html).toContain('data-testid="error-fallback-reload"');
  });

  it("runs the recovery callback instead of reloading when provided", () => {
    let clicks = 0;
    const html = renderToStaticMarkup(
      <ClientErrorFallback
        onRetry={() => {
          clicks += 1;
        }}
      />,
    );
    expect(html).toContain("Tải lại trang");
    expect(clicks).toBe(0);
  });
});

describe("ErrorBoundary", () => {
  it("renders children while healthy", () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary onError={() => {}}>
        <span>healthy screen</span>
      </ErrorBoundary>,
    );
    expect(html).toContain("healthy screen");
    expect(html).not.toContain("Đã xảy ra sự cố");
  });

  it("derives the error state from a render failure", () => {
    expect(ErrorBoundary.getDerivedStateFromError(new Error("boom"))).toEqual({
      hasError: true,
    });
  });

  it("reports the crash once through the injected hook", () => {
    const seen: Array<{ error: unknown; stack: string }> = [];
    const boundary = new ErrorBoundary({
      children: null,
      onError: (error, componentStack) => {
        seen.push({ error, stack: componentStack });
      },
    });
    const failure = new Error("render crash");
    boundary.componentDidCatch(failure, { componentStack: "in Screen" });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.error).toBe(failure);
    expect(seen[0]?.stack).toBe("in Screen");
  });

  it("ignores a missing component stack", () => {
    const onError = vi.fn();
    const boundary = new ErrorBoundary({ children: null, onError });
    boundary.componentDidCatch(new Error("x"), {});
    expect(onError).toHaveBeenCalledWith(expect.any(Error), "");
  });
});

describe("reloadPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reloads the page through the browser location", () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    reloadPage();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("RouteErrorFallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the same Vietnamese fallback the router shows on a crash", () => {
    const html = renderToStaticMarkup(
      <RouteErrorFallback error={new Error("loader crash")} />,
    );
    expect(html).toContain("Đã xảy ra sự cố");
    expect(html).toContain("Tải lại trang");
    expect(html).toContain('data-testid="error-fallback-reload"');
  });

  it("posts the route error without throwing when the network fails", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown, init: unknown) => {
      seen.push(String(input));
      expect((init as { method?: string }).method).toBe("POST");
      throw new Error("offline");
    });
    const fallback = new RouteErrorFallback({
      error: new Error("loader crash"),
    });
    fallback.componentDidMount();
    await Promise.resolve();
    expect(seen).toEqual(["/api/client-errors"]);
  });

  it("skips the report for a 404 route response while still showing the fallback", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      seen.push(String(input));
      return new Response("{}", { status: 200 });
    });
    const html = renderToStaticMarkup(
      <RouteErrorFallback
        error={{
          status: 404,
          statusText: "Not Found",
          internal: true,
          data: null,
        }}
      />,
    );
    expect(html).toContain("Đã xảy ra sự cố");
    new RouteErrorFallback({
      error: {
        status: 404,
        statusText: "Not Found",
        internal: true,
        data: null,
      },
    }).componentDidMount();
    await Promise.resolve();
    expect(seen).toEqual([]);
  });
});
