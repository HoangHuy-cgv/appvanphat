import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/check-proof-logs.mjs",
);
const fixtureRoot = mkdtempSync(path.join(os.tmpdir(), "check-proof-logs-"));

afterAll(() => rmSync(fixtureRoot, { recursive: true, force: true }));

function run() {
  return spawnSync(process.execPath, [script, fixtureRoot], {
    encoding: "utf8",
  });
}

function resetProof(files: Record<string, string> = {}) {
  rmSync(path.join(fixtureRoot, "docs"), { recursive: true, force: true });
  for (const [rel, source] of Object.entries(files)) {
    const file = path.join(fixtureRoot, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, source);
  }
}

describe("check-proof-logs", () => {
  it("passes when docs/proof/ holds summaries but no .log files", () => {
    resetProof({
      "docs/proof/wave3-verify/summary.md": "# proof summary\n",
      "docs/proof/wave3-verify/output.txt": "exit 0\n",
    });
    const result = run();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("no .log/image/binary files");
  });

  it("fails when a .log file is present anywhere under docs/proof/", () => {
    resetProof({
      "docs/proof/wave3-verify/summary.md": "# proof summary\n",
      "docs/proof/wave3-verify/run.log": "exit 0\n",
      "docs/proof/nested/deep/debug.log": "trace\n",
    });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("2 committed binary/log file(s)");
    expect(result.stderr).toContain("run.log");
    expect(result.stderr).toContain("debug.log");
  });

  it("rejects committed .png, .pdf, and .json artifacts under docs/proof/", () => {
    resetProof({
      "docs/proof/wave3-verify/summary.md": "# proof summary\n",
      "docs/proof/shot/before.png": "png-bytes\n",
      "docs/proof/shot/report.pdf": "pdf-bytes\n",
      "docs/proof/shot/snapshot.JSON": "{}\n",
    });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("3 committed binary/log file(s)");
    expect(result.stderr).toContain("before.png");
    expect(result.stderr).toContain("report.pdf");
    expect(result.stderr).toContain("snapshot.JSON");
  });

  it("accepts .md summaries while rejecting mixed binary alongside them", () => {
    resetProof({
      "docs/proof/wave3-verify/summary.md": "# proof summary\n",
      "docs/proof/wave3-verify/extra.PNG": "png-bytes\n",
    });
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("extra.PNG");
  });

  it("passes when docs/proof/ does not exist yet", () => {
    resetProof();
    const result = run();
    expect(result.status, result.stderr).toBe(0);
  });
});
