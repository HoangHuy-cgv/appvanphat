import { describe, expect, it } from "vitest";

import {
  nextSalesParams,
  readSalesPage,
  readSalesQuery,
  readSalesTab,
} from "./sales-frame-url.ts";

describe("sales-frame-url", () => {
  it("preserves tab, query and page from the URL on init", () => {
    const params = new URLSearchParams("tab=done&q=an+phat&page=2");
    expect(readSalesTab(params)).toBe("done");
    expect(readSalesQuery(params)).toBe("an phat");
    expect(readSalesPage(params)).toBe(2);
  });

  it("falls back to the active tab, empty query and page 1 on bad values", () => {
    expect(readSalesTab(new URLSearchParams("tab=nope"))).toBe("active");
    expect(readSalesQuery(new URLSearchParams(""))).toBe("");
    expect(readSalesPage(new URLSearchParams("page=nope"))).toBe(1);
    expect(readSalesPage(new URLSearchParams("page=0"))).toBe(1);
    expect(readSalesPage(new URLSearchParams(""))).toBe(1);
  });

  it("switching tabs resets the page and keeps the order deep link", () => {
    const params = new URLSearchParams("tab=active&q=an&page=3&open=ord-1");
    const next = nextSalesParams(params, { tab: "done", page: 1 });
    expect(next.get("tab")).toBe("done");
    expect(next.get("q")).toBe("an");
    expect(next.get("page")).toBeNull();
    expect(next.get("open")).toBe("ord-1");
  });

  it("typing a query resets the page and clearing it drops q", () => {
    const params = new URLSearchParams("tab=done&page=2");
    const typed = nextSalesParams(params, { query: "phat", page: 1 });
    expect(typed.get("q")).toBe("phat");
    expect(typed.get("page")).toBeNull();
    const cleared = nextSalesParams(typed, { query: "" });
    expect(cleared.get("q")).toBeNull();
  });

  it("paging past page 1 is stored and page 1 stays clean", () => {
    const params = new URLSearchParams("tab=cancel");
    const paged = nextSalesParams(params, { page: 2 });
    expect(paged.get("page")).toBe("2");
    expect(nextSalesParams(paged, { page: 1 }).get("page")).toBeNull();
  });
});
