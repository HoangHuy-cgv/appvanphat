// Refusal codes: one glossary, one message per code, and every code asserted against application behavior.
// Fails when a code is emitted that the glossary does not declare, when the glossary declares a
// code nothing can emit (a label nobody can see), or when a new code has no behavior assertion.
// The `UNTESTED` list below is a ratchet: it may only shrink.
import fs from "node:fs";
import path from "node:path";
import { refusalEvidence } from "./refusal-evidence.mjs";

const root = path.resolve(
  process.argv[2] ?? path.join(import.meta.dirname, ".."),
);
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const glossary = read("docs/business/glossary.md");
const codesIn = (namespace) =>
  new Set(
    [
      ...glossary.matchAll(
        new RegExp(`^\\| \\\`${namespace}/([a-z0-9_]+)\\\``, "gm"),
      ),
    ].map((m) => m[1]),
  );
const errorCodes = codesIn("error");
const refusalCodes = codesIn("refusal");

// Codes that never reach a person through a label: dev and seed routes, and malformed bodies.
const INTERNAL = new Set([
  "bad_request",
  "forbidden",
  "not_dev",
  "dev_seed_missing",
  "dev_sign_in_failed",
  "real_data_present",
]);

// Two namespaces hold one code on purpose: a banner and a short chip say it differently.
const IN_BOTH = new Set(["no_permission"]);

// Emitted today, without a behavior assertion. Only delete from this list.
const UNTESTED = new Set([]);

const walk = (dir, out = []) => {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) return out;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!["node_modules", ".git", ".audit", "dist"].includes(entry.name))
        walk(rel, out);
    } else out.push(rel);
  }
  return out;
};

const isSource = (p) =>
  /\.(ts|tsx)$/.test(p) &&
  !/\.(test|spec)\.tsx?$/.test(p) &&
  path.basename(p) !== "labels.ts";
const sources = ["src", "api", "app"]
  .flatMap((dir) => walk(dir))
  .filter(isSource);
const unitTests = ["src", "api", "tests/unit"]
  .flatMap((dir) => walk(dir))
  .filter((p) => /\.test\.tsx?$/.test(p));
const browserTests = walk("tests/e2e").filter((p) =>
  /\.(test|spec)\.tsx?$/.test(p),
);
const tests = unitTests.concat(browserTests);

const sourceText = sources.map(read).join("\n");
const labels = new Map(
  [
    ...glossary.matchAll(
      /^\| `(?:error|refusal)\/([a-z0-9_]+)`\s*\|\s*([^|]+?)\s*\|/gm,
    ),
  ].map(([, code, label]) => [label, code]),
);
const evidence = refusalEvidence(root, tests, read, labels);
const word = (code) =>
  new RegExp(`(^|[^A-Za-z0-9_])${code}([^A-Za-z0-9_]|$)`, "m");
const emitted = (code) => word(code).test(sourceText);
const tested = (code) => evidence.has(code);

const failures = [];
const fail = (line) => failures.push(line);

const allCodes = new Set([...errorCodes, ...refusalCodes]);
for (const code of allCodes) {
  const inError = errorCodes.has(code);
  const inRefusal = refusalCodes.has(code);
  if (inError && inRefusal && !IN_BOTH.has(code))
    fail(`${code} has two messages: written in both error/ and refusal/`);
  if (!emitted(code))
    fail(
      `${inError ? "error" : "refusal"}/${code} is in the glossary but nothing emits it`,
    );
  if (!tested(code) && !UNTESTED.has(code) && !INTERNAL.has(code))
    fail(
      `${code} is emitted but no test asserts its behavior — add the test, do not extend UNTESTED`,
    );
}
for (const code of UNTESTED) {
  if (!allCodes.has(code))
    fail(
      `UNTESTED lists ${code}, which the glossary no longer declares — delete the line`,
    );
  else if (!emitted(code))
    fail(
      `UNTESTED lists ${code}, which nothing emits any more — delete the line`,
    );
  if (tested(code))
    fail(`UNTESTED lists ${code}, which a test now verifies — delete the line`);
}
// A literal returned as a refusal that the glossary never declares is the drift this check exists for.
for (const m of sourceText.matchAll(
  /error:\s*["'`]([a-z][a-z0-9_]{2,})["'`]/g,
)) {
  const code = m[1];
  if (allCodes.has(code) || INTERNAL.has(code)) continue;
  fail(`${code} is returned as { error } but the glossary has no row for it`);
}

if (failures.length) {
  console.error(`refusal codes: ${failures.length} problem(s)`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(
  `refusal codes: ok (${errorCodes.size} error, ${refusalCodes.size} refusal, ${UNTESTED.size} untested)`,
);
