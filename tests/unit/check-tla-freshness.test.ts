import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const script = path.join(root, "scripts", "check-tla-freshness.mjs");

const COVERED_FILES = [
  "docs/business/flow.md",
  "docs/business/money.md",
  "docs/business/supply.md",
  "src/modules/cash/service/vouchers.ts",
  "src/modules/money/service/blowing-close.ts",
  "src/modules/money/service/refund-credit.ts",
  "src/modules/money/service/refunds.ts",
  "src/modules/money/service/voucher-draft-update.ts",
  "src/modules/money/service/voucher-lifecycle.ts",
  "src/modules/money/service/voucher-posted-allocation.ts",
  "src/modules/production/service/close.ts",
  "src/modules/production/service/orders.ts",
  "src/modules/production/service/stages.ts",
  "src/modules/sales/model/delivery.ts",
  "src/modules/sales/model/order.ts",
  "src/modules/sales/service/cancel.ts",
  "src/modules/sales/service/deliveries.ts",
  "src/modules/supply/service/stock.ts",
];

const MODELS = [
  "specs/tla/cash-voucher-invariants/CashVoucherLifecycle.tla",
  "specs/tla/order-production-delivery-invariants/model/OrderProductionDelivery.tla",
];

const fixtures: string[] = [];

afterAll(() => {
  for (const dir of fixtures) rmSync(dir, { recursive: true, force: true });
});

function sha16(file: string): string {
  return createHash("sha256")
    .update(readFileSync(file))
    .digest("hex")
    .slice(0, 16);
}

function writeFixtureFile(fixtureRoot: string, rel: string, text: string) {
  const file = path.join(fixtureRoot, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function fixtureRoot(
  mutate?: (
    dir: string,
    modelHashes: Record<string, string>,
    coveredHashes: Record<string, string>,
  ) => void,
): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "check-tla-freshness-"));
  fixtures.push(dir);
  const contents = new Map<string, string>();
  for (const rel of MODELS) contents.set(rel, `---- ${rel} ----\n`);
  for (const rel of COVERED_FILES) contents.set(rel, `covered ${rel}\n`);
  for (const [rel, text] of contents) writeFixtureFile(dir, rel, text);
  for (const rel of MODELS) {
    const cfg = rel.replace(/\.tla$/, ".cfg");
    writeFixtureFile(dir, cfg, "SPECIFICATION Spec\n");
  }
  const modelHashes: Record<string, string> = {};
  for (const rel of MODELS) modelHashes[rel] = sha16(path.join(dir, rel));
  const coveredHashes: Record<string, string> = {};
  for (const rel of COVERED_FILES)
    coveredHashes[rel] = sha16(path.join(dir, rel));
  mutate?.(dir, modelHashes, coveredHashes);
  writeFixtureFile(
    dir,
    "scripts/tla-model-hashes.json",
    `${JSON.stringify(modelHashes, null, 2)}\n`,
  );
  writeFixtureFile(
    dir,
    "scripts/covered-code-hashes.json",
    `${JSON.stringify(coveredHashes, null, 2)}\n`,
  );
  return dir;
}

function run(fixture?: string) {
  return spawnSync(process.execPath, fixture ? [script, fixture] : [script], {
    cwd: root,
    encoding: "utf8",
    timeout: 60000,
  });
}

describe("check-tla-freshness fixtures", () => {
  it("passes when models and covered files match recorded hashes", () => {
    const result = run(fixtureRoot());
    expect(result.stdout).toContain("models match recorded TLC hashes");
    expect(result.stdout).toContain("covered files match recorded baseline");
    expect(result.stdout).toContain("baseline is not TLC proof");
    expect(result.status).toBe(0);
  });

  it("fails when a covered service file changes after the baseline", () => {
    const dir = fixtureRoot();
    writeFixtureFile(
      dir,
      "src/modules/money/service/refunds.ts",
      "covered changed\n",
    );
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("src/modules/money/service/refunds.ts");
    expect(result.stderr).toContain("covered file changed");
  });

  it("fails when a covered business doc changes after the baseline", () => {
    const dir = fixtureRoot();
    writeFixtureFile(dir, "docs/business/money.md", "changed rule\n");
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("docs/business/money.md");
    expect(result.stderr).toContain("covered file changed");
  });

  it("fails when a covered file has no hash entry", () => {
    const dir = fixtureRoot((_dir, _modelHashes, coveredHashes) => {
      delete coveredHashes["src/modules/supply/service/stock.ts"];
    });
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("src/modules/supply/service/stock.ts");
    expect(result.stderr).toContain("missing hash entry");
  });

  it("fails when a covered file is missing on disk", () => {
    const dir = fixtureRoot();
    rmSync(path.join(dir, "docs/business/flow.md"));
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("docs/business/flow.md");
    expect(result.stderr).toContain("covered file missing");
  });

  it("fails when a model changes after the proof", () => {
    const dir = fixtureRoot();
    const changedModel =
      "specs/tla/cash-voucher-invariants/CashVoucherLifecycle.tla";
    writeFixtureFile(dir, changedModel, "---- changed model ----\n");
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(changedModel);
    expect(result.stderr).toContain("model changed");
  });
});

describe("check-tla-freshness live repo", () => {
  it("records hashes for every model and covered file, split by meaning", () => {
    const recorded: Record<string, string> = JSON.parse(
      readFileSync(path.join(root, "scripts", "tla-model-hashes.json"), "utf8"),
    );
    const covered: Record<string, string> = JSON.parse(
      readFileSync(
        path.join(root, "scripts", "covered-code-hashes.json"),
        "utf8",
      ),
    );
    for (const rel of MODELS) {
      expect(recorded[rel]).toMatch(/^[0-9a-f]{16}$/);
      expect(covered[rel]).toBeUndefined();
    }
    for (const rel of COVERED_FILES) {
      expect(covered[rel]).toMatch(/^[0-9a-f]{16}$/);
      expect(recorded[rel]).toBeUndefined();
    }
  });

  it("passes on the real tree", () => {
    const result = run();
    expect(result.stdout).toContain("models match recorded TLC hashes");
    expect(result.stdout).toContain("covered files match recorded baseline");
    expect(result.status).toBe(0);
  });
});
