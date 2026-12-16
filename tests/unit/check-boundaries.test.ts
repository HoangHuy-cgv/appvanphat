import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/check-architecture.mjs",
);
const fixtureRoot = mkdtempSync(path.join(os.tmpdir(), "check-boundaries-"));

afterAll(() => rmSync(fixtureRoot, { recursive: true, force: true }));

function run(files: Record<string, string>) {
  for (const dir of ["src", "app", "api", "scripts"]) {
    rmSync(path.join(fixtureRoot, dir), { recursive: true, force: true });
  }
  for (const [rel, source] of Object.entries(files)) {
    const file = path.join(fixtureRoot, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, source);
  }
  return spawnSync(process.execPath, [script, fixtureRoot], {
    encoding: "utf8",
  });
}

const cleanFiles: Record<string, string> = {
  "src/modules/platform/public.ts": "export const a = 1;\n",
  "src/modules/b/public.ts":
    'import { a } from "../platform/public";\nexport const b = a;\n',
  "app/main.tsx":
    'import { a } from "../src/modules/platform/public.ts";\nconst entries = import.meta.glob("../src/modules/*/entry.tsx");\nexport const main = [a, entries];\n',
  "api/index.ts":
    'import { a } from "../src/modules/platform/public.ts";\nconst routes = import.meta.glob("../src/modules/*/routes.ts");\nexport const index = [a, routes];\n',
  "scripts/tool.mjs": "export const tool = 1;\n",
};

describe("check-boundaries", () => {
  it("accepts a clean tree across app, api, scripts, and modules", () => {
    const result = run(cleanFiles);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("Architecture OK");
  });

  it("refuses a forbidden app -> api edge, then passes again after removal", () => {
    const planted = run({
      ...cleanFiles,
      "api/app.ts": "export const app = 1;\n",
      "app/screen.tsx":
        'import { app } from "../api/app.ts";\nexport const screen = app;\n',
    });
    expect(planted.status, planted.stderr).toBe(1);
    expect(planted.stderr).toContain('forbidden boundary edge "app -> api"');

    const removed = run(cleanFiles);
    expect(removed.status, removed.stderr).toBe(0);
    expect(removed.stdout).toContain("Architecture OK");
  });

  it("refuses a forbidden scripts -> api edge", () => {
    const result = run({
      ...cleanFiles,
      "api/app.ts": "export const app = 1;\n",
      "scripts/tool.mjs":
        'import { app } from "../api/app.ts";\nexport const tool = app;\n',
    });
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('forbidden boundary edge "scripts -> api"');
  });

  it("refuses a module importing a root", () => {
    const result = run({
      ...cleanFiles,
      "api/app.ts": "export const app = 1;\n",
      "src/modules/a/public.ts":
        'import { app } from "../../../api/app.ts";\nexport const a = app;\n',
    });
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain(
      'forbidden boundary edge "src/modules -> api"',
    );
  });

  it("refuses server code importing client UI values but allows import type", () => {
    const refused = run({
      ...cleanFiles,
      "src/modules/c/views/Widget.tsx": "export const Widget = 1;\n",
      "src/modules/c/service/read.ts":
        'import { Widget } from "../views/Widget.tsx";\nexport const read = Widget;\n',
    });
    expect(refused.status, refused.stderr).toBe(1);
    expect(refused.stderr).toContain("must not depend on client UI");

    const allowed = run({
      ...cleanFiles,
      "src/modules/c/views/types.ts": "export type Row = { id: string };\n",
      "src/modules/c/service/read.ts":
        'import type { Row } from "../views/types.ts";\nexport const read = (_row: Row) => _row.id;\n',
    });
    expect(allowed.status, allowed.stderr).toBe(0);
    expect(allowed.stdout).toContain("Architecture OK");
  });
});
