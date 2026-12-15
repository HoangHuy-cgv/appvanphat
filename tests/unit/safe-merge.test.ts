import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const sha = "a".repeat(40);
const oldSha = "b".repeat(40);
const script = new URL("../../scripts/safe-merge.mjs", import.meta.url);

function runFixture(scenario: string) {
  const dir = mkdtempSync(join(tmpdir(), "safe-merge-"));
  try {
    writeFileSync(
      join(dir, "gh"),
      `#!/usr/bin/env node
const args = process.argv.slice(2);
const sha = ${JSON.stringify(sha)};
const oldSha = ${JSON.stringify(oldSha)};
const scenario = ${JSON.stringify(scenario)};
const repo = "owner/project";
const open = { state: "open", draft: false, mergeable: true, changed_files: 1,
  head: { sha, ref: "feature", repo: { full_name: repo } }, base: { ref: "main" } };
const run = { id: 42, run_number: 2, run_attempt: 1, event: "pull_request",
  head_sha: sha, head_branch: "feature", head_repository: { full_name: repo },
  status: "completed", conclusion: "success" };
const job = (name, conclusion = "success") => ({ name, conclusion, status: "completed" });
let out;
if (args[0] === "repo") out = { nameWithOwner: repo };
else if (args[0] === "api") {
  const endpoint = args.at(-1);
  if (endpoint.endsWith("/pulls/7")) out = {
    ...open,
    state: scenario === "closed" ? "closed" : "open",
    mergeable: scenario !== "conflict",
    draft: scenario === "draft",
  };
  else if (endpoint.includes("/files?")) out = [[{
    filename: "docs/notes.md",
    ...(scenario.startsWith("tla-") ? { previous_filename: "docs/business/money.md" } : {}),
  }]];
  else if (endpoint.includes("/workflows/")) {
    const workflow = endpoint.split("/").at(-2);
    const selected = { ...run, id: { "check.yml": 42, "evidence.yml": 43, "tla.yml": 44 }[workflow] };
    const runs = [selected];
    if (workflow === "check.yml" && scenario === "stale") selected.head_sha = oldSha;
    if (workflow === "evidence.yml" && scenario === "pending") {
      runs.push({ ...selected, run_number: 3, status: "in_progress", conclusion: null });
    }
    if ((workflow === "tla.yml" && scenario !== "tla-green") || (workflow === "evidence.yml" && scenario === "missing")) runs.length = 0;
    out = [{ workflow_runs: runs }];
  } else if (endpoint.includes("/jobs?")) {
    let jobs = [job("scope"), job("check"), job("browser_gate"), job("policy", "skipped")];
    if (scenario === "missing-job") jobs = jobs.filter((item) => item.name !== "browser_gate");
    if (scenario === "failed-job") jobs[1] = job("check", "failure");
    if (scenario === "skipped-check") jobs[1] = job("check", "skipped");
    if (scenario === "missing-shard") jobs.push(job("browser (1, 4)"));
    if (scenario === "browser-green") {
      for (let i = 1; i <= 4; i++) jobs.push(job("browser (" + i + ", 4)"));
    }
    if (endpoint.includes("/43/")) jobs = [job("evidence")];
    if (endpoint.includes("/44/")) jobs = [job("tla")];
    out = [{ jobs }];
  }
} else if (args[0] === "pr" && args[1] === "view") {
  out = { state: "OPEN", mergeable: "MERGEABLE", headRefOid: sha,
    statusCheckRollup: [job("scope", "SUCCESS")] };
} else if (args[0] === "pr" && args[1] === "merge") {
  console.log(JSON.stringify(args));
  if (args.includes("--match-head-commit") && args[args.indexOf("--match-head-commit") + 1] !== (scenario === "head-change" ? oldSha : sha)) {
    console.error("head commit changed");
    process.exit(1);
  }
  process.exit(0);
}
if (out === undefined) {
  console.error("Unexpected command", args);
  process.exit(99);
}
console.log(JSON.stringify(out));
`,
      { mode: 0o755 },
    );
    return spawnSync(process.execPath, [script.pathname, "7"], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      encoding: "utf8",
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("safe-merge CLI", () => {
  it.each(["green", "browser-green", "tla-green"])(
    "merges the verified head for %s",
    (scenario) => {
      const result = runFixture(scenario);
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual([
        "pr",
        "merge",
        "7",
        "--repo",
        "owner/project",
        "--squash",
        "--delete-branch",
        "--match-head-commit",
        sha,
      ]);
    },
  );

  it.each([
    ["missing", "evidence.yml: no run"],
    ["missing-job", "browser_gate: missing"],
    ["missing-shard", "browser (2, 4): missing"],
    ["failed-job", "check is failure"],
    ["skipped-check", "check is skipped"],
    ["pending", "evidence.yml: in_progress"],
    ["stale", "check.yml: no run"],
    ["tla-rename", "tla.yml: no run"],
    ["closed", "not open"],
    ["conflict", "not mergeable"],
    ["draft", "draft"],
  ])("refuses %s before invoking merge", (scenario, reason) => {
    const result = runFixture(scenario);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(reason);
    expect(result.stdout).toBe("");
  });

  it("propagates a server rejection if the head changes before merge", () => {
    const result = runFixture("head-change");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("head commit changed");
    expect(result.stdout).toContain(sha);
  });
});
