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

function mainWorktreeRoot(cwd) {
  const out = runGit(cwd, ["worktree", "list", "--porcelain"]);
  const first = out.split(/\r?\n/).find((line) => line.startsWith("worktree "));
  if (!first) throw new Error("Could not resolve main git worktree");
  return first.slice("worktree ".length).trim();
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
    console.error(`Refusing to switch dirty worktree ${targetRoot}:\n${dirty}`);
    process.exit(1);
  }
}

function parseArgs(argv) {
  const opts = {
    base: "main",
    parallel: false,
    cleanup: false,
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
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "Usage:",
          "  node scripts/wt-start.mjs <branch> [--base main] [--parallel] [--dry-run]",
          "  node scripts/wt-start.mjs --cleanup <branch-or-worktree-path> [--base main]",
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
  const worktreesDir = path.resolve(mainRoot, "..", "..", "worktrees");
  const hotPath = path.join(worktreesDir, `${repoName}-ui-hot`);

  if (opts.cleanup) {
    const target = opts.target;
    if (!target) {
      console.error(
        "Usage: node scripts/wt-start.mjs --cleanup <branch-or-worktree-path>",
      );
      process.exit(2);
    }
    runGit(mainRoot, ["fetch", "origin", opts.base]);
    if (path.resolve(target) === hotPath) {
      if (existsSync(hotPath)) {
        failIfDirty(hotPath);
        runGit(hotPath, ["checkout", "--detach", `origin/${opts.base}`]);
      }
    } else if (existsSync(target) && path.resolve(target) !== mainRoot) {
      failIfDirty(target);
      runGit(mainRoot, ["worktree", "remove", target]);
    } else {
      if (existsSync(hotPath)) {
        const currentBranch = runGit(hotPath, [
          "branch",
          "--show-current",
        ]).trim();
        if (currentBranch === target) {
          failIfDirty(hotPath);
          runGit(hotPath, ["checkout", "--detach", `origin/${opts.base}`]);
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
      try {
        runGit(mainRoot, ["branch", "-d", target]);
      } catch {
        // Branch may already be deleted or squash-merged; leave forced deletion explicit.
      }
    }
    runGit(mainRoot, ["worktree", "prune"]);
    runGit(mainRoot, ["pull", "--ff-only", "origin", opts.base]);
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
