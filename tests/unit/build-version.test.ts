import { describe, expect, it } from "vitest";

import {
  versionDocument,
  versionFile,
} from "../../scripts/cloudflare/build-version.mjs";

describe("versionDocument", () => {
  it("returns the commit and an ISO build time", () => {
    const now = new Date("2026-11-30T10:11:12.000Z");
    expect(versionDocument({ commit: "ff03cfa", now })).toEqual({
      commit: "ff03cfa",
      builtAt: "2026-11-30T10:11:12.000Z",
    });
  });

  it("refuses an empty commit instead of stamping unknown", () => {
    const now = new Date("2026-11-30T10:11:12.000Z");
    expect(() => versionFile({ commit: "  ", now })).toThrow(/commit is empty/);
  });
});
