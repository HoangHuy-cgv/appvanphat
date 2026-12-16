import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

const script = path.resolve(
  import.meta.dirname,
  "../../scripts/check-refusals.mjs",
);

function glossary(codes: string): string {
  return ["# Glossary", "", codes].join("\n");
}

function errorRow(code: string): string {
  return `| \`error/${code}\` | Message for ${code} |`;
}

function refusalRow(code: string): string {
  return `| \`refusal/${code}\` | Message for ${code} |`;
}

function fixtureRoot(options: {
  glossaryCodes: string;
  src?: string;
  test?: string;
}): string {
  const dir = path.join(
    os.tmpdir(),
    `check-refusals-${process.pid}-${Math.random().toString(36).slice(2)}`,
  );
  mkdirSync(path.join(dir, "docs", "business"), { recursive: true });
  mkdirSync(path.join(dir, "src"), { recursive: true });
  mkdirSync(path.join(dir, "tests", "unit"), { recursive: true });
  writeFileSync(
    path.join(dir, "docs", "business", "glossary.md"),
    glossary(options.glossaryCodes),
  );
  writeFileSync(
    path.join(dir, "src", "emit.ts"),
    options.src ?? "export const x = 1;\n",
  );
  writeFileSync(
    path.join(dir, "tests", "unit", "probe.test.ts"),
    options.test ?? "import { it } from 'vitest';\n",
  );
  return dir;
}

function run(root?: string) {
  return spawnSync(
    process.execPath,
    [script, ...(root === undefined ? [] : [root])],
    {
      encoding: "utf8",
      timeout: 60000,
    },
  );
}

describe("check-refusals golden fixtures", () => {
  it("passes a declared code asserted against an application call", () => {
    const root = fixtureRoot({
      glossaryCodes: errorRow("ok_probe"),
      src: 'export function run() { return { code: "ok_probe" }; }\n',
      test: "import { expect, it } from 'vitest';\nimport { run } from '../../src/emit';\nit('calls the application', () => { expect(run().code).toBe('ok_probe'); });\n",
    });
    const runResult = run(root);
    expect(runResult.status).toBe(0);
    expect(runResult.stdout).toContain("refusal codes: ok");
  });

  it.each([
    "// ok_probe",
    "it('ok_probe', () => {});",
    "it('fake', () => { expect('ok_probe').toBe('ok_probe'); });",
    "it.skip('skipped', () => { expect(run().error).toBe('ok_probe'); });",
    "describe.skip('skipped suite', () => { it('nested', () => { expect(run().error).toBe('ok_probe'); }); });",
    "it('unreachable', () => { if (false) expect(run().error).toBe('ok_probe'); });",
    "it('local constant', () => { function fake() { return 'ok_probe'; } expect(fake()).toBe('ok_probe'); });",
    "it('negated', () => { expect(run().error).not.toBe('ok_probe'); });",
    "it('different code', () => { expect(run().error).toBe('other_probe'); }); // ok_probe",
    "it('unrelated result', () => { expect({status: run().status, error: 'ok_probe'}).toMatchObject({error: 'ok_probe'}); });",
  ])("rejects non-executable or unrelated evidence: %s", (evidence) => {
    const root = fixtureRoot({
      glossaryCodes: errorRow("ok_probe"),
      src: 'export function run() { return { error: "ok_probe" }; }\n',
      test:
        "import { describe, expect, it } from 'vitest';\nimport { run } from '../../src/emit';\n" +
        evidence,
    });
    const result = run(root);
    expect(result.stderr).toContain("ok_probe");
    expect(result.status).toBe(1);
  });

  it("fails an emitted code no test verifies", () => {
    const root = fixtureRoot({
      glossaryCodes: errorRow("lonely_probe"),
      src: 'export function run() { return { code: "lonely_probe" }; }\n',
    });
    const runResult = run(root);
    expect(runResult.status).toBe(1);
    expect(`${runResult.stdout}${runResult.stderr}`).toContain("lonely_probe");
    expect(`${runResult.stdout}${runResult.stderr}`).toContain("add the test");
  });

  it("fails a glossary code nothing emits", () => {
    const root = fixtureRoot({
      glossaryCodes: errorRow("ghost_probe"),
      src: "export const x = 1;\n",
    });
    const runResult = run(root);
    expect(runResult.status).toBe(1);
    expect(`${runResult.stdout}${runResult.stderr}`).toContain("ghost_probe");
    expect(`${runResult.stdout}${runResult.stderr}`).toContain(
      "nothing emits it",
    );
  });

  it("fails an undeclared error literal returned as a refusal", () => {
    const root = fixtureRoot({
      glossaryCodes: errorRow("ok_probe"),
      src: 'export function run(kind: string) { return { error: "mystery_probe" }; }\n\nexport const seen = "ok_probe";\n',
      test: "import { expect, it } from 'vitest';\nit('names both', () => { expect('ok_probe mystery_probe').toContain('probe'); });\n",
    });
    const runResult = run(root);
    expect(runResult.status).toBe(1);
    expect(`${runResult.stdout}${runResult.stderr}`).toContain("mystery_probe");
    expect(`${runResult.stdout}${runResult.stderr}`).toContain(
      "glossary has no row",
    );
  });

  it("fails a refusal code declared twice with different namespaces", () => {
    const root = fixtureRoot({
      glossaryCodes: [errorRow("two_face"), refusalRow("two_face")].join("\n"),
      src: 'export const seen = "two_face";\n',
      test: "import { expect, it } from 'vitest';\nit('names it', () => { expect('two_face').toContain('face'); });\n",
    });
    const runResult = run(root);
    expect(runResult.status).toBe(1);
    expect(`${runResult.stdout}${runResult.stderr}`).toContain("two messages");
  });
});

describe("check-refusals live repo", () => {
  it("holds on the real glossary and sources", () => {
    const runResult = run();
    expect(`${runResult.stdout}${runResult.stderr}`).toContain(
      "refusal codes: ok",
    );
    expect(runResult.status).toBe(0);
  });
});
