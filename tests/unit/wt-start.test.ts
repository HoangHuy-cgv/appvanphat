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

import { afterEach, describe, expect, it } from "vitest";

const script = new URL("../../scripts/wt-start.mjs", import.meta.url);
const tempRoots: string[] = [];

function git(cwd: string, args: string[]) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function createRepoFixture() {
  const baseDir = mkdtempSync(join(tmpdir(), "wt-start-"));
  tempRoots.push(baseDir);

  const originDir = join(baseDir, "origin.git");
  const mainRoot = join(baseDir, "dev", "appvanphat");
  mkdirSync(join(baseDir, "dev"), { recursive: true });

  git(baseDir, ["init", "--bare", "--initial-branch=main", originDir]);
  git(baseDir, ["clone", originDir, mainRoot]);
  git(mainRoot, ["config", "user.name", "Test User"]);
  git(mainRoot, ["config", "user.email", "test@example.com"]);

  writeFileSync(join(mainRoot, "README.md"), "initial\n");
  git(mainRoot, ["add", "README.md"]);
  git(mainRoot, ["commit", "-m", "initial commit"]);
  git(mainRoot, ["push", "-u", "origin", "main"]);

  return {
    baseDir,
    originDir,
    mainRoot,
    worktreesDir: resolve(mainRoot, "..", "worktrees"),
  };
}

function simulateSquashMergeOnOrigin(
  baseDir: string,
  originDir: string,
  filename: string,
  content: string,
) {
  const remoteClone = join(baseDir, "remote-pusher");
  git(baseDir, ["clone", originDir, remoteClone]);
  git(remoteClone, ["config", "user.name", "Test User"]);
  git(remoteClone, ["config", "user.email", "test@example.com"]);
  writeFileSync(join(remoteClone, filename), content);
  git(remoteClone, ["add", filename]);
  git(remoteClone, ["commit", "-m", "squash merge on origin"]);
  git(remoteClone, ["push", "origin", "main"]);
  const headSha = git(remoteClone, ["rev-parse", "HEAD"]);
  rmSync(remoteClone, { recursive: true, force: true });
  return headSha;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    const dir = tempRoots.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("wt-start CLI", () => {
  it("resolves worktreesDir to ../worktrees relative to mainRoot", () => {
    const { mainRoot, worktreesDir } = createRepoFixture();

    const hot = spawnSync(
      process.execPath,
      [script.pathname, "feat/demo", "--dry-run"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(hot.status).toBe(0);
    expect(JSON.parse(hot.stdout)).toEqual({
      mainRoot,
      targetPath: join(worktreesDir, "appvanphat-ui-hot"),
      branch: "feat/demo",
      base: "main",
      mode: "hot",
    });

    const parallel = spawnSync(
      process.execPath,
      [script.pathname, "feat/demo", "--parallel", "--dry-run"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(parallel.status).toBe(0);
    expect(JSON.parse(parallel.stdout)).toEqual({
      mainRoot,
      targetPath: join(worktreesDir, "appvanphat-demo"),
      branch: "feat/demo",
      base: "main",
      mode: "parallel",
    });
  });

  it("removes matching worktree, force-deletes squash-merged branch, and fast-forwards main", () => {
    const { baseDir, originDir, mainRoot, worktreesDir } = createRepoFixture();
    const customWtPath = join(worktreesDir, "appvanphat-custom-wt");
    mkdirSync(worktreesDir, { recursive: true });
    git(mainRoot, [
      "worktree",
      "add",
      "-b",
      "chore/squash-test",
      customWtPath,
      "origin/main",
    ]);
    writeFileSync(join(customWtPath, "feature.txt"), "work\n");
    git(customWtPath, ["add", "feature.txt"]);
    git(customWtPath, ["commit", "-m", "feature work"]);

    const newOriginHead = simulateSquashMergeOnOrigin(
      baseDir,
      originDir,
      "feature.txt",
      "squashed work\n",
    );

    const res = spawnSync(
      process.execPath,
      [script.pathname, "--cleanup", "chore/squash-test", "--force-branch"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(res.status).toBe(0);
    expect(res.stderr).toBe("");
    expect(existsSync(customWtPath)).toBe(false);
    expect(git(mainRoot, ["branch", "--list", "chore/squash-test"])).toBe("");
    expect(git(mainRoot, ["rev-parse", "HEAD"])).toBe(newOriginHead);
  });

  it("keeps unmerged/squash-merged branch when --force-branch is not passed", () => {
    const { mainRoot, worktreesDir } = createRepoFixture();
    const wtPath = join(worktreesDir, "appvanphat-keep-branch");
    mkdirSync(worktreesDir, { recursive: true });
    git(mainRoot, [
      "worktree",
      "add",
      "-b",
      "chore/keep-branch",
      wtPath,
      "origin/main",
    ]);
    writeFileSync(join(wtPath, "note.txt"), "unmerged\n");
    git(wtPath, ["add", "note.txt"]);
    git(wtPath, ["commit", "-m", "local commit"]);

    const res = spawnSync(
      process.execPath,
      [script.pathname, "--cleanup", "chore/keep-branch"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(res.status).toBe(0);
    expect(existsSync(wtPath)).toBe(false);
    expect(git(mainRoot, ["branch", "--list", "chore/keep-branch"])).toContain(
      "chore/keep-branch",
    );
  });

  it("refuses to remove a dirty worktree even with --force-branch", () => {
    const { mainRoot, worktreesDir } = createRepoFixture();
    const wtPath = join(worktreesDir, "appvanphat-dirty-wt");
    mkdirSync(worktreesDir, { recursive: true });
    git(mainRoot, [
      "worktree",
      "add",
      "-b",
      "chore/dirty-wt",
      wtPath,
      "origin/main",
    ]);
    writeFileSync(join(wtPath, "uncommitted.txt"), "dirty\n");

    const res = spawnSync(
      process.execPath,
      [script.pathname, "--cleanup", "chore/dirty-wt", "--force-branch"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("Refusing to modify dirty worktree");
    expect(existsSync(wtPath)).toBe(true);
  });

  it("detaches ui-hot worktree instead of removing it", () => {
    const { mainRoot, worktreesDir } = createRepoFixture();
    const hotPath = join(worktreesDir, "appvanphat-ui-hot");
    mkdirSync(worktreesDir, { recursive: true });
    git(mainRoot, [
      "worktree",
      "add",
      "-b",
      "feat/hot-branch",
      hotPath,
      "origin/main",
    ]);

    const res = spawnSync(
      process.execPath,
      [script.pathname, "--cleanup", "feat/hot-branch", "--force-branch"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(res.status).toBe(0);
    expect(existsSync(hotPath)).toBe(true);
    expect(git(hotPath, ["branch", "--show-current"])).toBe("");
    expect(git(mainRoot, ["branch", "--list", "feat/hot-branch"])).toBe("");
  });

  it("handles cleanup gracefully when no local worktree exists and skips ff if main is dirty", () => {
    const { baseDir, originDir, mainRoot } = createRepoFixture();
    const newOriginHead = simulateSquashMergeOnOrigin(
      baseDir,
      originDir,
      "remote.txt",
      "from remote\n",
    );

    const cleanRes = spawnSync(
      process.execPath,
      [script.pathname, "--cleanup", "feat/no-local-wt", "--force-branch"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(cleanRes.status).toBe(0);
    expect(cleanRes.stderr).toBe("");
    expect(git(mainRoot, ["rev-parse", "HEAD"])).toBe(newOriginHead);

    writeFileSync(join(mainRoot, "dirty.txt"), "wip\n");
    const dirtyMainRes = spawnSync(
      process.execPath,
      [script.pathname, "--cleanup", "feat/no-local-wt", "--force-branch"],
      { cwd: mainRoot, encoding: "utf8" },
    );
    expect(dirtyMainRes.status).toBe(0);
    expect(dirtyMainRes.stderr).toContain(
      "skipping fast-forward of dirty main",
    );
  });
});
