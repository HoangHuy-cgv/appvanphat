#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

function runGit(cwd, args, options = {}) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: options.inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
}

function listWorktrees(cwd) {
  const out = runGit(cwd, ["worktree", "list", "--porcelain"]);
  const entries = [];
  let current = null;
  for (const rawLine of out.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      if (current) entries.push(current);
      current = null;
      continue;
    }
    if (line.startsWith("worktree ")) {
      current = {
        path: line.slice("worktree ".length).trim(),
        branch: null,
      };
    } else if (current && line.startsWith("branch refs/heads/")) {
      current.branch = line.slice("branch refs/heads/".length).trim();
    }
  }
  if (current) entries.push(current);
  return entries;
}

function mainWorktreeRoot(cwd) {
  const first = listWorktrees(cwd)[0];
  if (!first) throw new Error("Could not resolve main git worktree");
  return first.path;
}

function slugify(branch) {
  return branch
    .replace(/^[^/]+\//, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

function syncDevVars(mainRoot, targetRoot) {
  const src = path.join(mainRoot, ".dev.vars");
  const dst = path.join(targetRoot, ".dev.vars");
  if (existsSync(src) && !existsSync(dst)) {
    copyFileSync(src, dst);
    chmodSync(dst, 0o600);
    return "copied";
  }
  return existsSync(dst) ? "present" : "missing-source";
}

function ensureDeps(targetRoot) {
  if (existsSync(path.join(targetRoot, "node_modules"))) {
    return "present";
  }
  execFileSync("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
    cwd: targetRoot,
    stdio: "inherit",
  });
  return "installed";
}

function ensureHooksPath(rootDir) {
  runGit(rootDir, ["config", "core.hooksPath", ".githooks"]);
}

function failIfDirty(targetRoot) {
  const dirty = runGit(targetRoot, ["status", "--porcelain"]).trim();
  if (dirty) {
    console.error(`Refusing to modify dirty worktree ${targetRoot}:\n${dirty}`);
    process.exit(1);
  }
}

function branchExists(cwd, branch) {
  try {
    runGit(cwd, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}

function deleteLocalBranch(mainRoot, branch, forceBranch) {
  if (!branchExists(mainRoot, branch)) return "absent";
  try {
    runGit(mainRoot, ["branch", "-d", branch]);
    return "deleted";
  } catch {
    if (!forceBranch) {
      // Branch may be squash-merged or have unmerged commits; leave forced deletion explicit.
      return "kept";
    }
    runGit(mainRoot, ["branch", "-D", branch]);
    return "force-deleted";
  }
}

function fastForwardMain(mainRoot, base) {
  const currentBranch = runGit(mainRoot, ["branch", "--show-current"]).trim();
  if (currentBranch !== base) {
    console.error(
      `wt-start: skipping fast-forward of ${mainRoot} (checked out on "${currentBranch || "detached"}", expected "${base}").`,
    );
    return "skipped-branch";
  }
  const dirty = runGit(mainRoot, ["status", "--porcelain"]).trim();
  if (dirty) {
    console.error(
      `wt-start: skipping fast-forward of dirty main worktree ${mainRoot}.`,
    );
    return "skipped-dirty";
  }
  runGit(mainRoot, ["merge", "--ff-only", `origin/${base}`]);
  return "fast-forwarded";
}

function parseArgs(argv) {
  const opts = {
    base: "main",
    parallel: false,
    cleanup: false,
    forceBranch: false,
    dryRun: false,
    target: "",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base" && argv[i + 1]) {
      opts.base = argv[++i];
    } else if (arg === "--parallel") {
      opts.parallel = true;
    } else if (arg === "--cleanup") {
      opts.cleanup = true;
    } else if (arg === "--force-branch") {
      opts.forceBranch = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "Usage:",
          "  node scripts/wt-start.mjs <branch> [--base main] [--parallel] [--dry-run]",
          "  node scripts/wt-start.mjs --cleanup <branch-or-worktree-path> [--base main] [--force-branch]",
        ].join("\n"),
      );
      process.exit(0);
    } else if (!arg.startsWith("-") && !opts.target) {
      opts.target = arg;
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const mainRoot = mainWorktreeRoot(process.cwd());
  const repoName = path.basename(mainRoot);
  const worktreesDir = path.resolve(mainRoot, "..", "worktrees");
  const hotPath = path.join(worktreesDir, `${repoName}-ui-hot`);

  if (opts.cleanup) {
    const target = opts.target;
    if (!target) {
      console.error(
        "Usage: node scripts/wt-start.mjs --cleanup <branch-or-worktree-path> [--base main] [--force-branch]",
      );
      process.exit(2);
    }
    runGit(mainRoot, ["fetch", "origin", opts.base]);
    const resolvedMain = path.resolve(mainRoot);
    const resolvedHot = path.resolve(hotPath);
    if (path.resolve(target) === resolvedHot) {
      if (existsSync(hotPath)) {
        failIfDirty(hotPath);
        runGit(hotPath, ["checkout", "--detach", `origin/${opts.base}`]);
      }
    } else if (existsSync(target) && path.resolve(target) !== resolvedMain) {
      failIfDirty(target);
      runGit(mainRoot, ["worktree", "remove", target]);
    } else {
      const matchedWorktrees = listWorktrees(mainRoot).filter(
        (wt) => wt.branch === target && path.resolve(wt.path) !== resolvedMain,
      );
      for (const wt of matchedWorktrees) {
        if (!existsSync(wt.path)) continue;
        failIfDirty(wt.path);
        if (path.resolve(wt.path) === resolvedHot) {
          runGit(wt.path, ["checkout", "--detach", `origin/${opts.base}`]);
        } else {
          runGit(mainRoot, ["worktree", "remove", wt.path]);
        }
      }
      const parallelPath = path.join(
        worktreesDir,
        `${repoName}-${slugify(target)}`,
      );
      if (existsSync(parallelPath)) {
        failIfDirty(parallelPath);
        runGit(mainRoot, ["worktree", "remove", parallelPath]);
      }
      deleteLocalBranch(mainRoot, target, opts.forceBranch);
    }
    runGit(mainRoot, ["worktree", "prune"]);
    fastForwardMain(mainRoot, opts.base);
    console.log(`CLEANED main=${mainRoot} hot=${hotPath}`);
    return;
  }

  if (!opts.target) {
    console.error(
      "Usage: node scripts/wt-start.mjs <branch> [--base main] [--parallel]",
    );
    process.exit(2);
  }

  const branch = opts.target;
  const slug = slugify(branch);
  const targetPath = opts.parallel
    ? path.join(worktreesDir, `${repoName}-${slug}`)
    : hotPath;

  if (opts.dryRun) {
    console.log(
      JSON.stringify({
        mainRoot,
        targetPath,
        branch,
        base: opts.base,
        mode: opts.parallel ? "parallel" : "hot",
      }),
    );
    return;
  }

  mkdirSync(worktreesDir, { recursive: true });
  runGit(mainRoot, ["fetch", "origin", opts.base]);

  if (existsSync(targetPath)) {
    failIfDirty(targetPath);
    runGit(targetPath, ["checkout", "-B", branch, `origin/${opts.base}`]);
  } else {
    runGit(mainRoot, [
      "worktree",
      "add",
      "-B",
      branch,
      targetPath,
      `origin/${opts.base}`,
    ]);
  }

  ensureHooksPath(targetPath);
  const devVars = syncDevVars(mainRoot, targetPath);
  const deps = ensureDeps(targetPath);
  console.log(`WORKTREE=${targetPath}`);
  console.log(`BRANCH=${branch}`);
  console.log(`DEV_VARS=${devVars}`);
  console.log(`DEPS=${deps}`);
  console.log("HOOKS=core.hooksPath=.githooks");
}

main();
