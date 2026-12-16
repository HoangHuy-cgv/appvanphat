#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function versionDocument({ commit, now }) {
  const resolved = String(commit ?? "").trim();
  if (!resolved) {
    throw new Error(
      "build version: commit is empty; refusing to stamp the build",
    );
  }
  return { commit: resolved, builtAt: now.toISOString() };
}

export function versionFile({ commit, now }) {
  return `${JSON.stringify(versionDocument({ commit, now }), null, 2)}\n`;
}

function resolveCommit() {
  const fromCi = (process.env.WORKERS_CI_COMMIT_SHA || "").trim();
  if (fromCi) return fromCi;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "";
  }
}

function main() {
  const file = path.resolve(import.meta.dirname, "../../public/version.json");
  try {
    const commit = resolveCommit();
    if (!commit) {
      throw new Error(
        "cannot resolve the commit (WORKERS_CI_COMMIT_SHA is unset and git rev-parse HEAD failed)",
      );
    }
    writeFileSync(file, versionFile({ commit, now: new Date() }));
    console.log(`build version: stamped ${commit}`);
  } catch (error) {
    console.error(
      `build version: ${error.message}; refusing to write public/version.json`,
    );
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
