import { describe, expect, it } from "vitest";

import {
  nextPurchaseParams,
  readPurchaseQuery,
  readPurchaseTab,
} from "./purchase-url.ts";

describe("purchase-url", () => {
  it("preserves tab and query from the URL on init", () => {
    const params = new URLSearchParams("tab=silk&q=muc+in&page=2");
    expect(readPurchaseTab(params)).toBe("silk");
    expect(readPurchaseQuery(params)).toBe("muc in");
  });

  it("falls back to the order tab on missing or unknown tab", () => {
    expect(readPurchaseTab(new URLSearchParams(""))).toBe("order");
    expect(readPurchaseTab(new URLSearchParams("tab=nope"))).toBe("order");
  });

  it("switching tabs clears the query like the old tab buttons did", () => {
    const params = new URLSearchParams("tab=order&q=nhua");
    const next = nextPurchaseParams(params, { tab: "silk", query: "" });
    expect(next.get("tab")).toBe("silk");
    expect(next.get("q")).toBeNull();
  });

  it("typing a query keeps the tab and clearing it drops q", () => {
    const params = new URLSearchParams("tab=stock");
    const typed = nextPurchaseParams(params, { query: "bao" });
    expect(typed.get("tab")).toBe("stock");
    expect(typed.get("q")).toBe("bao");
    const cleared = nextPurchaseParams(typed, { query: "" });
    expect(cleared.get("q")).toBeNull();
  });

  it("returning to the default tab keeps a clean URL", () => {
    const params = new URLSearchParams("tab=silk&q=muc");
    const next = nextPurchaseParams(params, { tab: "order" });
    expect(next.get("tab")).toBeNull();
    expect(next.get("q")).toBe("muc");
  });

  it("changing tab or query drops page from URL search params", () => {
    const paged = new URLSearchParams("tab=order&page=3");
    expect(
      nextPurchaseParams(paged, { tab: "silk", query: "" }).get("page"),
    ).toBeNull();
    expect(nextPurchaseParams(paged, { query: "bao" }).get("page")).toBeNull();
  });
});
