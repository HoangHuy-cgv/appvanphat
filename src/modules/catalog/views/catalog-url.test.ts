import { describe, expect, it } from "vitest";

import {
  nextCatalogParams,
  readCatalogQuery,
  readCatalogTab,
} from "./catalog-url.ts";

describe("catalog-url", () => {
  it("preserves tab and query from the URL on init", () => {
    const params = new URLSearchParams("tab=material&q=keo+dan&page=2");
    expect(readCatalogTab(params)).toBe("material");
    expect(readCatalogQuery(params)).toBe("keo dan");
  });

  it("falls back to the partner tab on missing or unknown tab", () => {
    expect(readCatalogTab(new URLSearchParams(""))).toBe("partner");
    expect(readCatalogTab(new URLSearchParams("tab=nope"))).toBe("partner");
  });

  it("reads an empty query when q is absent", () => {
    expect(readCatalogQuery(new URLSearchParams("tab=product"))).toBe("");
  });

  it("switching tabs keeps the query and uses a clean URL for the default tab", () => {
    const params = new URLSearchParams("tab=material&q=keo");
    const next = nextCatalogParams(params, { tab: "product" });
    expect(next.get("tab")).toBe("product");
    expect(next.get("q")).toBe("keo");
    const back = nextCatalogParams(next, { tab: "partner" });
    expect(back.get("tab")).toBeNull();
    expect(back.get("q")).toBe("keo");
  });

  it("typing a query keeps the tab and clearing it drops q", () => {
    const params = new URLSearchParams("tab=product");
    const typed = nextCatalogParams(params, { query: "ong" });
    expect(typed.get("tab")).toBe("product");
    expect(typed.get("q")).toBe("ong");
    const cleared = nextCatalogParams(typed, { query: "" });
    expect(cleared.get("q")).toBeNull();
    expect(cleared.get("tab")).toBe("product");
  });
});
