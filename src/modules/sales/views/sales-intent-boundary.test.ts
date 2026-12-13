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
