import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const require = createRequire(import.meta.url);
const eslint = path.join(
  path.dirname(require.resolve("eslint/package.json")),
  "bin/eslint.js",
);

function lint(file: string, input: string) {
  const result = spawnSync(
    process.execPath,
    [eslint, "--stdin", "--stdin-filename", file],
    { cwd: root, input, encoding: "utf8" },
  );
  expect(result.error).toBeUndefined();
  return result;
}

it.each([
  ["src/example.test.ts", "it.skip('unit', () => {});"],
  ["api/example.test.ts", "describe.only('integration', () => {});"],
  ["tests/e2e/example.spec.ts", "test.fixme('browser', () => {});"],
  ["tests/e2e/example.spec.ts", "test.describe.only('browser', () => {});"],
  ["tests/unit/example.test.ts", "test['skip'].each([])('unit', () => {});"],
  ["tests/unit/example.test.ts", "test.only.each([])('unit', () => {});"],
  ["tests/unit/example.test.ts", "test.todo('existing restriction');"],
  [
    "tests/e2e/example.spec.ts",
    "import { test as browserTest } from './fixture'; browserTest.skip('browser', () => {});",
  ],
  [
    "tests/unit/example.test.ts",
    "import * as vitest from 'vitest'; vitest.suite.only('unit', () => {});",
  ],
])("rejects forbidden test modifiers in %s: %s", (file, input) => {
  const { status, stdout } = lint(file, input);
  expect(status, stdout).toBe(1);
  expect(stdout).toContain("local/no-test-skip");
});

it("allows ordinary tests, comments, fixture strings, and unrelated methods", () => {
  const { status, stdout, stderr } = lint(
    "tests/unit/example.test.ts",
    `
      // it.skip('example');
      test('test.fixme is forbidden', () => {
        expect("describe.only('example')").toContain('example');
        iterator.skip(1);
      });
    `,
  );
  expect(status, stdout + stderr).toBe(0);
});
