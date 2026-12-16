import { describe, expect, it } from "vitest";

import {
  nextQuotationParams,
  readQuotationPage,
  readQuotationQuery,
  readQuotationTab,
} from "./quotation-frame-url.ts";

describe("quotation-frame-url", () => {
  it("preserves tab, query and page from the URL on init", () => {
    const params = new URLSearchParams("tab=priced&q=bao+bi&page=2");
    expect(readQuotationTab(params)).toBe("priced");
    expect(readQuotationQuery(params)).toBe("bao bi");
    expect(readQuotationPage(params)).toBe(2);
  });

  it("falls back to pending_price tab, empty query and page 1 on bad values", () => {
    expect(readQuotationTab(new URLSearchParams("tab=nope"))).toBe(
      "pending_price",
    );
    expect(readQuotationQuery(new URLSearchParams(""))).toBe("");
    expect(readQuotationPage(new URLSearchParams("page=nope"))).toBe(1);
    expect(readQuotationPage(new URLSearchParams("page=-3"))).toBe(1);
    expect(readQuotationPage(new URLSearchParams(""))).toBe(1);
  });

  it("switching tabs resets the page", () => {
    const params = new URLSearchParams("tab=pending_price&q=bao&page=3");
    const next = nextQuotationParams(params, { tab: "priced", page: 1 });
    expect(next.get("tab")).toBe("priced");
    expect(next.get("q")).toBe("bao");
    expect(next.get("page")).toBeNull();
  });

  it("typing a query resets the page and clearing it drops q", () => {
    const params = new URLSearchParams("tab=history&page=2");
    const typed = nextQuotationParams(params, { query: "tu", page: 1 });
    expect(typed.get("q")).toBe("tu");
    expect(typed.get("page")).toBeNull();
    const cleared = nextQuotationParams(typed, { query: "" });
    expect(cleared.get("q")).toBeNull();
  });

  it("returning to the default tab keeps a clean URL", () => {
    const params = new URLSearchParams("tab=priced&q=bao");
    const next = nextQuotationParams(params, { tab: "pending_price" });
    expect(next.get("tab")).toBeNull();
    expect(next.get("q")).toBe("bao");
  });
});
