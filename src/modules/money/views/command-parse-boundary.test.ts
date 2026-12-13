import { describe, expect, it } from "vitest";

import { parseCommand } from "./post.ts";

describe("money command parsing boundary", () => {
  it("returns null for null, array, and number payloads", () => {
    expect(parseCommand("null")).toBeNull();
    expect(parseCommand("[]")).toBeNull();
    expect(parseCommand("123")).toBeNull();
  });

  it("returns null for unknown kinds and non-JSON", () => {
    expect(parseCommand("{not json")).toBeNull();
    expect(parseCommand(JSON.stringify({ kind: "nope" }))).toBeNull();
  });

  it("accepts a known command shape", () => {
    const parsed = parseCommand(
      JSON.stringify({ kind: "post", voucherId: "v1" }),
    );
    expect(parsed).toMatchObject({ kind: "post", voucherId: "v1" });
  });
});
