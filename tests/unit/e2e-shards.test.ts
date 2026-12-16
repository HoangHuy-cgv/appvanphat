import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  allSpecFiles,
  checkCoverage,
  E2E_SHARDS,
  shardSpecs,
} from "../../scripts/e2e-shards.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

describe("e2e shard manifest", () => {
  it("keeps four shards", () => {
    expect(E2E_SHARDS).toHaveLength(4);
  });

  it("covers every spec file exactly once", () => {
    const { missing, duplicates, unknown } = checkCoverage(ROOT);
    expect({ missing, duplicates, unknown }).toEqual({
      missing: [],
      duplicates: [],
      unknown: [],
    });
    expect(E2E_SHARDS.flat()).toHaveLength(allSpecFiles(ROOT).length);
  });

  it("returns the pinned specs per shard", () => {
    expect(shardSpecs(1)).toEqual(E2E_SHARDS[0]);
    expect(shardSpecs(4)).toEqual(E2E_SHARDS[3]);
    expect(() => shardSpecs(5)).toThrow();
  });
});
