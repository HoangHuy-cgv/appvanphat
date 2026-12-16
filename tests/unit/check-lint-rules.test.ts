import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(import.meta.url);
const eslintBin = path.join(
  path.dirname(require.resolve("eslint/package.json")),
  "bin/eslint.js",
);

interface LintMessage {
  ruleId: string | null;
  message: string;
}

interface LintResult {
  messages: LintMessage[];
}

function lint(stdinFilename: string, code: string): LintMessage[] {
  const run = spawnSync(
    process.execPath,
    [
      eslintBin,
      "--format",
      "json",
      "--stdin",
      "--stdin-filename",
      stdinFilename,
    ],
    { cwd: root, input: code, encoding: "utf8" },
  );
  expect(run.error).toBeUndefined();
  expect(run.stdout).toContain('"messages"');
  const parsed = JSON.parse(String(run.stdout)) as LintResult[];
  const first = parsed.at(0);
  expect(first).toBeDefined();
  if (first === undefined) throw new Error("eslint returned no results");
  return first.messages;
}

function expectRule(
  stdinFilename: string,
  code: string,
  ruleId: string,
  messagePart: string,
) {
  const messages = lint(stdinFilename, code);
  const matching = messages.filter((message) => message.ruleId === ruleId);
  expect(
    matching.map((message) => `${String(message.ruleId)}: ${message.message}`),
  ).not.toHaveLength(0);
  expect(
    matching.some((message) => message.message.includes(messagePart)),
    `expected a ${ruleId} error containing ${JSON.stringify(messagePart)}, got ${JSON.stringify(messages)}`,
  ).toBe(true);
}

describe("check-lint-rules", () => {
  it("refuses a view importing from service/", () => {
    expectRule(
      "src/modules/demo/views/BadService.tsx",
      'import { loadThing } from "../service/thing";\nexport function BadService() {\n  return loadThing.name;\n}\n',
      "no-restricted-imports",
      "service/",
    );
  });

  it("refuses a view importing from schema", () => {
    expectRule(
      "src/modules/demo/views/BadSchema.tsx",
      'import { schema } from "../schema";\nexport const shaped = schema;\n',
      "no-restricted-imports",
      "schema.ts",
    );
  });

  it("refuses a model importing from views/", () => {
    expectRule(
      "src/modules/demo/model/calc.ts",
      'import { Widget } from "../views/Widget";\nexport const calculated = Widget;\n',
      "no-restricted-imports",
      "views",
    );
  });

  it("refuses a model importing a tsx module", () => {
    expectRule(
      "src/modules/demo/model/shape.ts",
      'import { Widget } from "./Widget.tsx";\nexport const shaped = Widget;\n',
      "no-restricted-imports",
      ".tsx",
    );
  });

  it("refuses useEffect in browser modules", () => {
    expectRule(
      "src/modules/demo/views/Effect.tsx",
      "export function Counter() {\n  useEffect(() => {}, []);\n  return null;\n}\n",
      "no-restricted-syntax",
      "useEffect is banned",
    );
  });

  it("refuses an explicit any annotation", () => {
    expectRule(
      "src/modules/demo/model/types.ts",
      "export type Loose = any;\n",
      "no-restricted-syntax",
      "Do not use",
    );
  });

  it("refuses an async promise executor", () => {
    expectRule(
      "src/modules/demo/model/async.ts",
      "export const pending = new Promise(async (resolve) => resolve(1));\n",
      "local/no-async-promise-executor",
      "must not be async",
    );
  });

  it("refuses an async filter callback", () => {
    expectRule(
      "src/modules/demo/model/async.ts",
      "export const kept = [1].filter(async (n) => n > 0);\n",
      "local/no-async-array-callback",
      ".filter()",
    );
  });

  it("refuses a floating single-handler then", () => {
    expectRule(
      "src/modules/demo/model/async.ts",
      "export function run(job: Promise<number>) {\n  job.then((n) => console.log(n));\n}\n",
      "local/no-floating-then",
      "no rejection handler",
    );
  });
});
