import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { planSteps } from "../../scripts/check.mjs";
import {
  COVERED_FILES,
  MODEL_DIRS,
} from "../../scripts/check-tla-freshness.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

function pullRequestPaths(yml: string): string[] {
  const lines = yml.split(/\r?\n/);
  const paths: string[] = [];
  let inPullRequest = false;
  let inPaths = false;
  for (const line of lines) {
    if (/^  pull_request:\s*$/.test(line)) {
      inPullRequest = true;
      continue;
    }
    if (!inPullRequest) continue;
    if (/^\S/.test(line)) break;
    if (/^    paths:\s*$/.test(line)) {
      inPaths = true;
      continue;
    }
    if (inPaths) {
      const match = line.match(/^\s+-\s+"([^"]+)"/);
      if (match?.[1]) paths.push(match[1]);
      else if (line.trim() !== "") inPaths = false;
    }
  }
  return paths;
}

function matchesPath(file: string, pattern: string): boolean {
  if (pattern.endsWith("/**")) {
    return file.startsWith(pattern.slice(0, -2));
  }
  return file === pattern;
}

describe("check.mjs phase sequencing", () => {
  it("keeps build in the parallel batch and unit tests in the post-build phase", () => {
    const plan = planSteps({ docsOnly: false, fast: false });
    expect(plan.parallel.map((step) => step.name)).toContain("build");
    expect(plan.parallel.map((step) => step.name)).not.toContain("unit tests");
    const unitTests = plan.afterParallel.find(
      (step) => step.name === "unit tests",
    );
    expect(unitTests?.after).toBe("build");
    expect(unitTests?.env?.CHECK_FULL).toBe("1");
  });

  it("fast skips unit tests and docs-only includes doc links", () => {
    expect(
      planSteps({ docsOnly: false, fast: true }).afterParallel,
    ).toHaveLength(0);
    const docsOnly = planSteps({ docsOnly: true, fast: false });
    expect(docsOnly.parallel.map((step) => step.name)).toContain("doc links");
  });
});

describe("TLA workflow PR path scope", () => {
  const paths = pullRequestPaths(read(".github/workflows/tla.yml"));

  it("triggers for every covered file and model directory", () => {
    for (const file of COVERED_FILES) {
      expect(paths).toContain(file);
    }
    for (const dir of MODEL_DIRS) {
      expect(paths).toContain(`${dir}/**`);
    }
  });

  it("stays out of non-TLA PRs such as docs or catalog changes", () => {
    for (const file of [
      "README.md",
      "docs/tech/ci-gates.md",
      "src/modules/catalog/entry.tsx",
    ]) {
      expect(paths.some((pattern) => matchesPath(file, pattern))).toBe(false);
    }
    expect(paths).not.toContain("**");
    expect(paths).not.toContain("**/*.md");
  });
});
