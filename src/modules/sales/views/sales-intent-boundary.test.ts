import { describe, expect, it } from "vitest";

import { salesIntents } from "./sales-intent.ts";

function bodyFor(payload: string): () => string | undefined {
  const form = new FormData();
  form.set("payload", payload);
  return () => salesIntents["update-quote"]!.body!(form);
}

describe("sales-intent update-quote payload boundary", () => {
  it("rejects null, array, and number payloads without TypeError", () => {
    for (const raw of ["null", "[]", "123"]) {
      expect(bodyFor(raw)).toThrow(/expected a JSON object/);
    }
  });

  it("accepts a record payload and attaches updatedAt", () => {
    const form = new FormData();
    form.set("payload", JSON.stringify({ note: "hi" }));
    form.set("updatedAt", "v1");
    const out = salesIntents["update-quote"]!.body!(form);
    expect(JSON.parse(out!)).toMatchObject({ note: "hi", updatedAt: "v1" });
  });
});

describe("sales-intent edit-pt body", () => {
  it("forwards the optimistic-lock token to PATCH when present", () => {
    const form = new FormData();
    form.set("account", "cash");
    form.set("amount", "1200000");
    form.set("note", "");
    form.set("orderId", "o1");
    form.set("allocatedAmount", "1200000");
    form.set("updatedAt", "2026-12-14T00:00:00.000Z");
    const out = salesIntents["edit-pt"]!.body!(form);
    expect(JSON.parse(out!)).toMatchObject({
      updatedAt: "2026-12-14T00:00:00.000Z",
    });
  });

  it("omits updatedAt when the form carries none", () => {
    const form = new FormData();
    form.set("account", "cash");
    form.set("amount", "1200000");
    form.set("note", "");
    form.set("orderId", "o1");
    form.set("allocatedAmount", "1200000");
    const out = salesIntents["edit-pt"]!.body!(form);
    expect(JSON.parse(out!)).not.toHaveProperty("updatedAt");
  });
});
