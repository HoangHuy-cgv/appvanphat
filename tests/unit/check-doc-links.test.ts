import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/check-doc-links.mjs",
);
const fixtures: string[] = [];

afterAll(() => {
  for (const dir of fixtures) rmSync(dir, { recursive: true, force: true });
});

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "check-doc-links-"));
  fixtures.push(dir);
  for (const [rel, source] of Object.entries(files)) {
    const file = path.join(dir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, source);
  }
  return dir;
}

function run(root?: string) {
  return spawnSync(process.execPath, root ? [script, root] : [script], {
    encoding: "utf8",
  });
}

describe("check-doc-links", () => {
  it("passes when relative markdown links resolve", () => {
    const root = fixture({
      "README.md":
        "# Index\n\n- [Guide](docs/guide.md)\n- [Section](docs/guide.md#rules)\n- [External](https://example.com/a.md)\n- [Anchor](#top)\n",
      "docs/guide.md": "# Guide\n\nBack to [README](../README.md).\n",
    });
    const result = run(root);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("all links resolve");
  });

  it("fails when a relative markdown link points at a missing file", () => {
    const root = fixture({
      "README.md": "# Index\n\n- [Missing](docs/missing.md)\n",
    });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("README.md");
    expect(result.stderr).toContain("docs/missing.md");
    expect(result.stderr).toContain("broken relative markdown link");
  });

  it("checks reference-style definitions and nested docs", () => {
    const root = fixture({
      "docs/a.md":
        "See [rule][rule-ref].\n\n[rule-ref]: ../business/rules.md\n",
    });
    expect(run(root).status).toBe(1);
    const fixed = fixture({
      "docs/a.md":
        "See [rule][rule-ref].\n\n[rule-ref]: ../business/rules.md\n",
      "business/rules.md": "# Rules\n",
    });
    expect(run(fixed).status).toBe(0);
  });

  it("passes on the live repo", () => {
    const result = run();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("all links resolve");
  });
});
