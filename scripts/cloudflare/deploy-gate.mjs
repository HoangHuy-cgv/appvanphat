#!/usr/bin/env node
// Ask GitHub whether this commit is a merged pull request whose head checks are
// green. Exit 0 means the deploy may skip the duplicate pnpm check; any other
// outcome exits 1 and the caller runs the check.
import { pathToFileURL } from "node:url";

const owner = "HoangHuy-cgv";
const repo = "baobivanphat-v3";

// The fixed-name jobs in .github/workflows/check.yml that must be green on the
// PR head before the deploy may skip the duplicate pnpm check. browser_gate
// carries the matrix verdict, but the shards themselves are checked separately
// below (fail closed: no shard may be missing or off-green).
export const REQUIRED_GATE_CHECKS = [
  "scope",
  "check",
  "browser_gate",
  "evidence",
];

const green = (run) => ["success", "skipped"].includes(run.conclusion);

function latestRunsByName(runs) {
  const newest = new Map();
  for (const entry of runs) {
    const prev = newest.get(entry.name);
    if (!prev || entry.started_at >= prev.started_at) {
      newest.set(entry.name, entry);
    }
  }
  return newest;
}

export function namedCheckFailures(runs) {
  const newest = latestRunsByName(runs);
  return REQUIRED_GATE_CHECKS.filter((name) => {
    const run = newest.get(name);
    if (!run) return true;
    if (name === "check") return run.conclusion !== "success";
    return !green(run);
  });
}

// The browser job is a matrix: one check run per shard, named "browser (i, M)"
// (or plain "browser" when the matrix has a single shard). A re-run adds a
// second run for the same name, so read the newest. Returns [] when the shards
// are complete and green, ["browser"] otherwise.
export function browserShardFailures(runs) {
  const shards = runs.filter(
    (entry) => entry.name === "browser" || entry.name.startsWith("browser ("),
  );
  if (!shards.length) {
    return ["browser"];
  }
  const newest = latestRunsByName(shards);
  const exact = newest.get("browser");
  if (exact && !green(exact)) return ["browser"];
  const numbered = [...newest.values()].filter(
    (entry) => entry.name !== "browser",
  );
  const parsed = numbered.map((entry) => {
    const match = /^browser \((\d+), (\d+)\)$/.exec(entry.name);
    return {
      entry,
      index: match ? Number(match[1]) : 0,
      total: match ? Number(match[2]) : 0,
    };
  });
  if (parsed.some((part) => !part.index || !part.total)) {
    return ["browser"];
  }
  if (parsed.length) {
    const total = parsed[0].total;
    const indices = parsed.map((part) => part.index).sort((a, b) => a - b);
    const complete =
      parsed.length === total &&
      parsed.every((part) => part.total === total) &&
      indices.every((value, position) => value === position + 1);
    if (!complete || parsed.some((part) => !green(part.entry)))
      return ["browser"];
  }
  return [];
}

const runCheck = (reason) => {
  console.log(reason);
  process.exit(1);
};

// Query closed PRs first because commits/{sha}/pulls can lag for minutes right
// after a merge lands; fall back to the commit-association endpoint if needed.
export async function findMergedPr(get, ownerName, repoName, sha) {
  const sameCommit = (value) =>
    typeof value === "string" && (value === sha || value.startsWith(sha));
  const isMatch = (entry) =>
    Boolean(entry.merged_at && sameCommit(entry.merge_commit_sha));

  const closed = await get(
    `/repos/${ownerName}/${repoName}/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=30`,
  );
  const direct = closed.find(isMatch);
  if (direct) return direct;

  const pulls = await get(
    `/repos/${ownerName}/${repoName}/commits/${sha}/pulls`,
  );
  return pulls.find(isMatch);
}

async function main() {
  const sha = process.env.WORKERS_CI_COMMIT_SHA || "";
  const token = process.env.GITHUB_READ_TOKEN || "";
  if (!sha)
    runCheck("deploy gate: WORKERS_CI_COMMIT_SHA is missing; run pnpm check");
  if (!token)
    runCheck("deploy gate: GITHUB_READ_TOKEN is missing; run pnpm check");

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "baobivanphat-deploy-gate",
  };

  const get = async (path) => {
    const response = await fetch(`https://api.github.com${path}`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`${response.status} ${path}`);
    return response.json();
  };

  try {
    const pr = await findMergedPr(get, owner, repo, sha);
    if (!pr)
      runCheck(`deploy gate: ${sha} is not a merged PR commit; run pnpm check`);

    const data = await get(
      `/repos/${owner}/${repo}/commits/${pr.head.sha}/check-runs?per_page=100`,
    );
    const runs = data.check_runs || [];
    const failed = [...namedCheckFailures(runs), ...browserShardFailures(runs)];

    if (failed.length) {
      runCheck(
        `deploy gate: ${failed.join(", ")} not green on ${pr.head.sha}; run pnpm check`,
      );
    }
    console.log(
      `deploy gate: PR #${pr.number} head ${pr.head.sha} is green; skip pnpm check`,
    );
    process.exit(0);
  } catch (error) {
    runCheck(
      `deploy gate: GitHub read failed (${error.message}); run pnpm check`,
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
