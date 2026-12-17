import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const sha = "a".repeat(40);
const oldSha = "b".repeat(40);
const script = new URL("../../scripts/safe-merge.mjs", import.meta.url);

function git(cwd: string, args: string[]) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function setupGitFixture(
  dir: string,
  options: { withWorktree?: boolean; dirtyWorktree?: boolean } = {},
) {
  const originDir = join(dir, "origin.git");
  const mainRoot = join(dir, "dev", "appvanphat");
  const worktreesDir = resolve(mainRoot, "..", "worktrees");
  mkdirSync(join(dir, "dev"), { recursive: true });

  git(dir, ["init", "--bare", "--initial-branch=main", originDir]);
  git(dir, ["clone", originDir, mainRoot]);
  git(mainRoot, ["config", "user.name", "Test User"]);
  git(mainRoot, ["config", "user.email", "test@example.com"]);
  writeFileSync(join(mainRoot, "README.md"), "init\n");
  git(mainRoot, ["add", "README.md"]);
  git(mainRoot, ["commit", "-m", "initial"]);
  git(mainRoot, ["push", "-u", "origin", "main"]);

  let featureWtPath: string | null = null;
  if (options.withWorktree) {
    mkdirSync(worktreesDir, { recursive: true });
    featureWtPath = join(worktreesDir, "appvanphat-feature");
    git(mainRoot, [
      "worktree",
      "add",
      "-b",
      "feature",
      featureWtPath,
      "origin/main",
    ]);
    writeFileSync(join(featureWtPath, "feat.txt"), "feature\n");
    git(featureWtPath, ["add", "feat.txt"]);
    git(featureWtPath, ["commit", "-m", "feature commit"]);
    if (options.dirtyWorktree) {
      writeFileSync(join(featureWtPath, "uncommitted.txt"), "dirty\n");
    }
  }

  return { originDir, mainRoot, featureWtPath };
}

function runFixture(
  scenario: string,
  options: { withWorktree?: boolean; dirtyWorktree?: boolean } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "safe-merge-"));
  try {
    const { mainRoot, featureWtPath } = setupGitFixture(dir, options);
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
    const selected = { ...run, id: { "check.yml": 42, "tla.yml": 44 }[workflow] };
    const runs = [selected];
    if (workflow === "check.yml" && scenario === "stale") selected.head_sha = oldSha;
    if (workflow === "check.yml" && scenario === "pending") {
      runs.push({ ...selected, run_number: 3, status: "in_progress", conclusion: null });
    }
    if ((workflow === "tla.yml" && scenario !== "tla-green") || (workflow === "check.yml" && scenario === "missing")) runs.length = 0;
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
    const result = spawnSync(process.execPath, [script.pathname, "7"], {
      cwd: mainRoot,
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      encoding: "utf8",
    });
    const worktreeExists = featureWtPath ? existsSync(featureWtPath) : false;
    const branchList = git(mainRoot, ["branch", "--list", "feature"]);
    return { result, worktreeExists, branchList };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("safe-merge CLI", () => {
  it.each(["green", "browser-green", "tla-green"])(
    "merges the verified head and cleans up worktree/branch for %s",
    (scenario) => {
      const { result, worktreeExists, branchList } = runFixture(scenario, {
        withWorktree: true,
      });
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
      const [mergeArgsLine = "", cleanupLine = ""] = result.stdout
        .trim()
        .split("\n");
      expect(JSON.parse(mergeArgsLine)).toEqual([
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
      expect(cleanupLine).toContain("CLEANED main=");
      expect(worktreeExists).toBe(false);
      expect(branchList).toBe("");
    },
  );

  it("succeeds cleanly when no local worktree exists for the merged branch", () => {
    const { result, worktreeExists, branchList } = runFixture("green", {
      withWorktree: false,
    });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("CLEANED main=");
    expect(worktreeExists).toBe(false);
    expect(branchList).toBe("");
  });

  it("warns without failing the merge when post-merge cleanup hits a dirty worktree", () => {
    const { result, worktreeExists } = runFixture("green", {
      withWorktree: true,
      dirtyWorktree: true,
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain(
      "PR #7 merged, but post-merge cleanup did not complete",
    );
    expect(result.stderr).toContain("Refusing to modify dirty worktree");
    expect(worktreeExists).toBe(true);
  });

  it.each([
    ["missing", "check.yml: no run"],
    ["missing-job", "browser_gate: missing"],
    ["missing-shard", "browser (2, 4): missing"],
    ["failed-job", "check is failure"],
    ["skipped-check", "check is skipped"],
    ["pending", "check.yml: in_progress"],
    ["stale", "check.yml: no run"],
    ["tla-rename", "tla.yml: no run"],
    ["closed", "not open"],
    ["conflict", "not mergeable"],
    ["draft", "draft"],
  ])("refuses %s before invoking merge", (scenario, reason) => {
    const { result } = runFixture(scenario);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(reason);
    expect(result.stdout).toBe("");
  });

  it("propagates a server rejection if the head changes before merge", () => {
    const { result, worktreeExists } = runFixture("head-change", {
      withWorktree: true,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("head commit changed");
    expect(result.stdout).toContain(sha);
    expect(worktreeExists).toBe(true);
  });
});
