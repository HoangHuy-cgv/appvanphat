import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const flags = new Set(["--docs-only", "--fast"]);
for (const arg of process.argv.slice(2)) {
  if (!flags.has(arg)) {
    console.error(
      `unknown flag: ${arg}\nusage: node scripts/check.mjs [--docs-only|--fast]`,
    );
    process.exit(2);
  }
}
if (process.argv.includes("--docs-only") && process.argv.includes("--fast")) {
  console.error("--docs-only and --fast are different subsets; pass one");
  process.exit(2);
}
// A docs-only change cannot break the compiler, the linter, the build or vitest,
// so it runs the three checks that read files and prose.
const docsOnly = process.argv.includes("--docs-only");
// A fast pass on a small VPS skips the unit suite, which CI always runs.
const fast = process.argv.includes("--fast");

// At most this many independent steps run at once: enough to overlap the
// slow gates (typecheck, lint, build, unit tests) without starving a small
// runner or interleaving output beyond readability.
const PARALLEL_LIMIT = 4;

const steps = [
  { name: "format", command: "pnpm exec prettier --check --cache ." },
  { name: "architecture", command: "node scripts/check-architecture.mjs" },
  {
    name: "labels",
    command: "node scripts/gen-labels.mjs --check",
    docsOnly: true,
  },
  {
    name: "refusal codes",
    command: "node scripts/check-refusals.mjs",
    docsOnly: true,
  },
  {
    name: "proof logs",
    command: "node scripts/check-proof-logs.mjs",
    docsOnly: true,
  },
  { name: "binding types", command: "pnpm exec cf workers types" },
  { name: "typecheck", command: "pnpm exec tsc --noEmit" },
  { name: "lint", command: "pnpm lint" },
  { name: "dead code", command: "pnpm exec knip" },
  { name: "build", command: "pnpm build" },
  {
    name: "secret scan",
    command: "node scripts/check-secrets.mjs",
    docsOnly: true,
  },
  {
    name: "tla freshness",
    command: "node scripts/check-tla-freshness.mjs",
    docsOnly: true,
  },
  {
    // find, not a ** glob: this step spawns via /bin/sh (dash on the Ubuntu
    // runner), where ** is just * and would silently skip deeper nesting.
    name: "scripts syntax",
    command:
      'for f in $(find scripts -name "*.mjs" | sort); do node --check "$f" || exit 1; done',
    docsOnly: true,
  },
  {
    name: "unit tests",
    command: "pnpm exec vitest run --coverage",
    heavy: true,
  },
];

const selected = docsOnly
  ? steps.filter((step) => step.docsOnly === true)
  : fast
    ? steps.filter((step) => step.heavy !== true)
    : steps;

// Binding types generate the worker bindings other steps consume, so they
// run alone first; everything after them is independent and runs in parallel.
const sequential = docsOnly
  ? []
  : selected.filter((step) => step.name === "binding types");
const parallel = docsOnly
  ? selected
  : selected.filter((step) => step.name !== "binding types");

function runStep(step) {
  return new Promise((resolve) => {
    const startedAt = performance.now();
    const child = spawn(step.command, {
      cwd: root,
      shell: true,
      encoding: "utf8",
      env: { ...process.env, FORCE_COLOR: "0" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      resolve({
        name: step.name,
        command: step.command,
        code: 1,
        ms: Math.round(performance.now() - startedAt),
        stdout,
        stderr: `${stderr}${error.message}\n`,
      });
    });
    child.on("close", (code) => {
      resolve({
        name: step.name,
        command: step.command,
        code: code ?? 1,
        ms: Math.round(performance.now() - startedAt),
        stdout,
        stderr,
      });
    });
  });
}

async function runPool(pool) {
  const results = new Array(pool.length);
  let next = 0;
  async function worker() {
    while (next < pool.length) {
      const index = next;
      next += 1;
      results[index] = await runStep(pool[index]);
    }
  }
  const workers = Math.min(PARALLEL_LIMIT, pool.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

function printResult(result) {
  console.log(`\n== ${result.name}\n$ ${result.command}`);
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  console.log(`exit ${result.code} (${result.ms} ms)`);
}

const results = [];
for (const step of sequential) {
  const result = await runStep(step);
  printResult(result);
  results.push(result);
}
if (parallel.length > 0) {
  if (sequential.length > 0) {
    console.log(
      `\n== parallel batch: ${parallel.length} steps, at most ${PARALLEL_LIMIT} at a time`,
    );
  }
  const settled = await runPool(parallel);
  for (const result of settled) {
    printResult(result);
    results.push(result);
  }
}

const failures = results.filter((result) => result.code !== 0);
const totalMs = results.reduce((sum, result) => sum + result.ms, 0);
console.log("\n== summary");
for (const result of results) {
  console.log(
    `  ${result.code === 0 ? "pass" : "FAIL"}  ${result.name}  ${result.ms} ms`,
  );
}
console.log(
  `  ${failures.length === 0 ? "pass" : "FAIL"}  TOTAL  ${totalMs} ms`,
);
process.exit(failures.length === 0 ? 0 : 1);
