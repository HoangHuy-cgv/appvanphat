import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("Lauren Tan order 1-3 gates", () => {
  it("coverage thresholds sit below the measured baseline (2026-12-10: 70.86/61.89/70.35/72.78)", () => {
    const cfg = read("vitest.config.ts");
    expect(cfg).toContain('provider: "v8"');
    expect(cfg).toContain("statements: 68");
    expect(cfg).toContain("branches: 60");
    expect(read("package.json")).toContain("@vitest/coverage-v8");
  });

  it("mobile E2E spec exists, is sharded exactly once, and runs at 390px", () => {
    expect(existsSync(path.join(root, "tests/e2e/mobile-smoke.spec.ts"))).toBe(
      true,
    );
    expect(read("playwright.config.ts")).toContain("390");
    const shards = read("scripts/e2e-shards.mjs");
    expect(shards.match(/mobile-smoke/g)?.length).toBe(1);
  });

  it("secret scan and TLA freshness scripts pass on the current tree", () => {
    expect(
      execFileSync("node", ["scripts/check-secrets.mjs"], {
        cwd: root,
        encoding: "utf8",
      }),
    ).toContain("no high-confidence");
    const freshness = execFileSync(
      "node",
      ["scripts/check-tla-freshness.mjs"],
      { cwd: root, encoding: "utf8" },
    );
    expect(freshness).toContain("models match recorded TLC hashes");
    expect(freshness).toContain("covered files match recorded baseline");
  });

  it("TLA workflow is scheduled and path-scoped for TLA PRs", () => {
    const yml = read(".github/workflows/tla.yml");
    expect(yml).toContain("schedule:");
    expect(yml).toContain("pull_request:");
    expect(yml).toContain("paths:");
    expect(yml).toContain("--run-tlc");
  });

  it("backup drill dry-run prints export/restore/delete steps and refuses real runs", () => {
    const out = execFileSync(
      "node",
      ["scripts/d1-backup-drill.mjs", "--dry-run"],
      { cwd: root, encoding: "utf8" },
    );
    expect(out).toContain("REST /export");
    expect(out).toContain("REST /import");
    expect(out).toContain("PRAGMA foreign_key_check");
    expect(out).toContain("Delete the drill database");
    expect(() =>
      execFileSync("node", ["scripts/d1-backup-drill.mjs"], {
        cwd: root,
        encoding: "utf8",
        stdio: "pipe",
      }),
    ).toThrow();
  });

  it("setup guide exists and names the removed conflicting file", () => {
    const guide = read("docs/tech/setup-and-organization.md");
    expect(guide).toContain("390px");
    expect(guide).toContain("wave1-format-node-pin");
    expect(
      existsSync(
        path.join(root, "docs/proof/wave1-format-node-pin/SUMMARY.md"),
      ),
    ).toBe(false);
  });
});
