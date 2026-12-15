import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

function checkName(check) {
  return String(check.name ?? check.context ?? "check");
}

function checkConclusion(check) {
  return check.conclusion ?? check.state ?? check.status ?? "UNKNOWN";
}

export function evaluatePr(pr) {
  const failures = [];
  if (pr?.state !== "OPEN") {
    failures.push(`PR state is ${String(pr?.state ?? "UNKNOWN")}, not OPEN.`);
  }
  if (pr?.mergeable !== "MERGEABLE") {
    failures.push(
      `PR mergeable is ${String(pr?.mergeable ?? "UNKNOWN")}, not MERGEABLE.`,
    );
  }
  const checks = Array.isArray(pr?.statusCheckRollup)
    ? pr.statusCheckRollup
    : [];
  const ran = checks.filter((check) => checkConclusion(check) !== "SKIPPED");
  if (ran.length === 0) {
    failures.push("No non-skipped CI check has run on this PR.");
  }
  for (const check of ran) {
    const conclusion = checkConclusion(check);
    if (conclusion !== "SUCCESS") {
      failures.push(`${checkName(check)} is ${conclusion}, not SUCCESS.`);
    }
  }
  return failures;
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
  const view = spawnSync(
    "gh",
    ["pr", "view", pr, "--json", "state,mergeable,statusCheckRollup"],
    { encoding: "utf8" },
  );
  if (view.status !== 0) {
    process.stderr.write(view.stderr ?? "");
    process.exit(view.status ?? 1);
  }
  let data;
  try {
    data = JSON.parse(view.stdout);
  } catch (error) {
    console.error(`safe-merge: could not parse gh pr view output: ${error}`);
    process.exit(1);
  }
  const failures = evaluatePr(data);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`safe-merge: ${failure}`);
    process.exit(1);
  }
  if (dryRun) {
    console.log(`safe-merge: PR #${pr} is green; dry run made no merge.`);
    return;
  }
  const merge = spawnSync(
    "gh",
    ["pr", "merge", pr, "--squash", "--delete-branch"],
    { stdio: "inherit" },
  );
  process.exit(merge.status ?? 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
