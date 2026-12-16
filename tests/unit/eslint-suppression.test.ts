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

const RULE = "local/no-unjustified-suppression";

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

function expectError(code: string, messagePart: string) {
  const messages = lint("src/modules/demo/views/Widget.tsx", code);
  const matching = messages.filter((message) => message.ruleId === RULE);
  expect(
    matching.map((message) => `${String(message.ruleId)}: ${message.message}`),
  ).not.toHaveLength(0);
  expect(
    matching.some((message) => message.message.includes(messagePart)),
    `expected a ${RULE} error containing ${JSON.stringify(messagePart)}, got ${JSON.stringify(messages)}`,
  ).toBe(true);
}

function expectClean(code: string) {
  const messages = lint("src/modules/demo/views/Widget.tsx", code);
  expect(messages.filter((message) => message.ruleId === RULE)).toEqual([]);
}

describe("local/no-unjustified-suppression", () => {
  it("rejects a bare eslint-disable with no reason", () => {
    expectError(
      "// eslint-disable-next-line no-console\nconsole.log(1);\n",
      "until YYYY-MM-DD",
    );
  });

  it("rejects a bare @ts-expect-error with no reason", () => {
    expectError(
      "// @ts-expect-error\nexport const field = 1;\n",
      "until YYYY-MM-DD",
    );
  });

  it("rejects a reasoned suppression with no expiry date", () => {
    expectError(
      "// eslint-disable-next-line no-console -- the deploy CLI prints one line\nconsole.log(1);\n",
      "until YYYY-MM-DD",
    );
  });

  it("rejects a malformed expiry date", () => {
    expectError(
      "// eslint-disable-next-line no-console -- temporary diagnostic until 2099-13-99\nconsole.log(1);\n",
      "until YYYY-MM-DD",
    );
  });

  it("rejects an expired suppression", () => {
    expectError(
      "// eslint-disable-next-line no-console -- temporary diagnostic until 2020-01-01\nconsole.log(1);\n",
      "expired",
    );
  });

  it("accepts a justified suppression with a future until date", () => {
    expectClean(
      "// eslint-disable-next-line no-console -- temporary diagnostic until 2099-12-31\nconsole.log(1);\n",
    );
  });

  it("accepts a justified @ts-expect-error with a future until date", () => {
    expectClean(
      "// @ts-expect-error -- the upstream type omits the field the worker reads until 2099-12-31\nexport const field = 1;\n",
    );
  });

  it("ignores ordinary comments", () => {
    expectClean("// the next line rounds up\nexport const rounded = 1;\n");
  });
});
