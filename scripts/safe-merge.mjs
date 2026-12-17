import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { COVERED_FILES, MODEL_DIRS } from "./check-tla-freshness.mjs";

const tlaFiles = new Set([
  ...COVERED_FILES,
  "scripts/check-tla-freshness.mjs",
  "scripts/tla-model-hashes.json",
  "scripts/covered-code-hashes.json",
]);

const browserJobs = Array.from(
  { length: 4 },
  (_, i) => `browser (${i + 1}, 4)`,
);
const scopedSkips = new Set(["browser", "policy", "warm-pnpm"]);

function ghJson(...args) {
  const result = spawnSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(result.error?.message ?? result.stderr.trim());
  }
  return JSON.parse(result.stdout);
}

function pages(endpoint) {
  return ghJson("api", "--paginate", "--slurp", endpoint);
}

function requireWorkflow(repo, head, workflow, requiredJobs) {
  const runs = pages(
    `repos/${repo}/actions/workflows/${workflow}/runs?event=pull_request&head_sha=${head.sha}&per_page=100`,
  )
    .flatMap((page) => page.workflow_runs)
    .filter(
      (run) =>
        run.event === "pull_request" &&
        run.head_sha === head.sha &&
        run.head_branch === head.ref &&
        run.head_repository?.full_name === head.repo.full_name,
    )
    .toSorted((a, b) => b.run_number - a.run_number);
  const run = runs[0];
  if (!run) throw new Error(`${workflow}: no run for head ${head.sha}.`);
  if (run.status !== "completed") {
    throw new Error(`${workflow}: ${run.status} for head ${head.sha}.`);
  }
  const jobs = pages(
    `repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`,
  ).flatMap((page) => page.jobs);
  const expectedJobs = jobs.some((job) => browserJobs.includes(job.name))
    ? [...requiredJobs, ...browserJobs]
    : requiredJobs;
  for (const name of expectedJobs) {
    if (!jobs.some((job) => job.name === name)) {
      throw new Error(`${workflow}: ${name}: missing for head ${head.sha}.`);
    }
  }
  for (const job of jobs) {
    if (
      job.status === "completed" &&
      (job.conclusion === "success" ||
        (job.conclusion === "skipped" && scopedSkips.has(job.name)))
    ) {
      continue;
    }
    throw new Error(
      `${workflow}: ${job.name} is ${job.conclusion ?? job.status} for head ${head.sha}.`,
    );
  }
  if (run.conclusion !== "success") {
    throw new Error(`${workflow}: ${run.conclusion} for head ${head.sha}.`);
  }
}

function verifyPr(repo, number) {
  const endpoint = `repos/${repo}/pulls/${number}`;
  const pr = ghJson("api", endpoint);
  if (pr.state !== "open") throw new Error("PR is not open.");
  if (pr.draft !== false) throw new Error("PR is draft.");
  if (pr.mergeable !== true) throw new Error("PR is not mergeable.");
  if (pr.base.ref !== "main" || !/^[0-9a-f]{40}$/.test(pr.head.sha)) {
    throw new Error("Expected a PR targeting main with a valid head SHA.");
  }

  const files = pages(`${endpoint}/files?per_page=100`).flat();
  if (files.length !== pr.changed_files) {
    throw new Error("Could not verify the complete PR file scope.");
  }
  const needsTla = files
    .flatMap(({ filename, previous_filename }) =>
      previous_filename ? [filename, previous_filename] : [filename],
    )
    .some(
      (file) =>
        tlaFiles.has(file) ||
        MODEL_DIRS.some((dir) => file.startsWith(`${dir}/`)),
    );

  requireWorkflow(repo, pr.head, "check.yml", [
    "scope",
    "check",
    "browser_gate",
  ]);
  if (needsTla) requireWorkflow(repo, pr.head, "tla.yml", ["tla"]);
  return {
    headSha: pr.head.sha,
    headRef: pr.head.ref,
    baseRef: pr.base.ref,
  };
}

function runPostMergeCleanup(pr, headRef, baseRef) {
  const cleanupScript = fileURLToPath(
    new URL("./wt-start.mjs", import.meta.url),
  );
  const cleanup = spawnSync(
    process.execPath,
    [cleanupScript, "--cleanup", headRef, "--base", baseRef, "--force-branch"],
    { encoding: "utf8" },
  );
  if ((cleanup.status ?? 1) !== 0) {
    const detail =
      cleanup.stderr?.trim() ||
      cleanup.stdout?.trim() ||
      cleanup.error?.message ||
      `exit code ${cleanup.status ?? 1}`;
    console.error(
      `safe-merge: PR #${pr} merged, but post-merge cleanup did not complete: ${detail}`,
    );
    return;
  }
  if (cleanup.stderr?.trim()) {
    process.stderr.write(cleanup.stderr);
  }
  if (cleanup.stdout?.trim()) {
    process.stdout.write(cleanup.stdout);
  }
}

function parseArgs(argv) {
  const opts = { pr: "", dryRun: false };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/safe-merge.mjs <pr-number> [--dry-run]");
      process.exit(0);
    } else if (!arg.startsWith("-") && !opts.pr) opts.pr = arg;
    else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  if (!/^\d+$/.test(opts.pr)) {
    console.error("Usage: node scripts/safe-merge.mjs <pr-number> [--dry-run]");
    process.exit(2);
  }
  return opts;
}

function main() {
  const { pr, dryRun } = parseArgs(process.argv.slice(2));
  try {
    const { nameWithOwner: repo } = ghJson(
      "repo",
      "view",
      "--json",
      "nameWithOwner",
    );
    const { headSha: head, headRef, baseRef } = verifyPr(repo, pr);
    if (dryRun) {
      console.log(
        `safe-merge: PR #${pr} head ${head} is green; dry run made no merge.`,
      );
      return;
    }
    const merge = spawnSync(
      "gh",
      [
        "pr",
        "merge",
        pr,
        "--repo",
        repo,
        "--squash",
        "--delete-branch",
        "--match-head-commit",
        head,
      ],
      { stdio: "inherit" },
    );
    if ((merge.status ?? 1) !== 0) {
      process.exitCode = merge.status ?? 1;
      return;
    }
    runPostMergeCleanup(pr, headRef, baseRef);
  } catch (error) {
    console.error(`safe-merge: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
