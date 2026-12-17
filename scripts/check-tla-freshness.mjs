import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Two hash files, two meanings — never merge them:
// - scripts/tla-model-hashes.json: *.tla models only. A bump claims a TLC
//   proof, so cite the green TLC transcript (or scheduled tla.yml run) in
//   the PR. A hash bump alone is a rubber stamp, not evidence.
// - scripts/covered-code-hashes.json: drift baseline for the service and
//   business files the models cover. It is NOT TLC proof of the code.
//   A bump requires re-running the owning invariant skill (TLC for the
//   model plus the relevant tests) and citing that run in the PR.
// Run: node scripts/check-tla-freshness.mjs [repo-root] [--run-tlc].

const rootArg =
  process.argv[2] && !process.argv[2].startsWith("--")
    ? process.argv[2]
    : undefined;
const root = path.resolve(rootArg ?? path.join(import.meta.dirname, ".."));
export const COVERED_FILES = [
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
export const MODEL_DIRS = [
  "specs/tla/cash-voucher-invariants",
  "specs/tla/order-production-delivery-invariants/model",
];
const DIRS = MODEL_DIRS;

function sha16(file) {
  return createHash("sha256")
    .update(readFileSync(file))
    .digest("hex")
    .slice(0, 16);
}

export function collectModels(rootDir = root) {
  const models = [];
  for (const dir of DIRS) {
    const abs = path.join(rootDir, dir);
    if (!existsSync(abs)) continue;
    for (const f of readdirSync(abs)
      .filter((x) => x.endsWith(".tla"))
      .sort()) {
      models.push(path.join(dir, f));
    }
  }
  return models;
}

export function collectCoveredFiles() {
  return [...COVERED_FILES];
}

export function checkFreshness(rootDir = root) {
  const recorded = JSON.parse(
    readFileSync(
      path.join(rootDir, "scripts", "tla-model-hashes.json"),
      "utf8",
    ),
  );
  const covered = JSON.parse(
    readFileSync(
      path.join(rootDir, "scripts", "covered-code-hashes.json"),
      "utf8",
    ),
  );
  const failures = [];
  const models = collectModels(rootDir);
  for (const rel of models) {
    const abs = path.join(rootDir, rel);
    const cfgs = readdirSync(path.dirname(abs)).filter((f) =>
      f.endsWith(".cfg"),
    );
    if (cfgs.length === 0) failures.push(`${rel}: no .cfg beside model`);
    const want = recorded[rel];
    if (!want)
      failures.push(
        `${rel}: missing hash entry (update scripts/tla-model-hashes.json)`,
      );
    else if (want !== sha16(abs))
      failures.push(
        `${rel}: model changed since last TLC proof (hash ${want} != ${sha16(abs)}); re-run TLC, cite the green transcript in the PR, then update scripts/tla-model-hashes.json`,
      );
  }
  for (const rel of COVERED_FILES) {
    const abs = path.join(rootDir, rel);
    if (!existsSync(abs)) {
      failures.push(`${rel}: covered file missing on disk`);
      continue;
    }
    const want = covered[rel];
    if (!want)
      failures.push(
        `${rel}: missing hash entry (update scripts/covered-code-hashes.json)`,
      );
    else if (want !== sha16(abs))
      failures.push(
        `${rel}: covered file changed since recorded baseline (hash ${want} != ${sha16(abs)}); re-run the owning skill (TLC plus relevant tests), cite that run in the PR, then update scripts/covered-code-hashes.json — a hash bump alone is not TLC proof`,
      );
  }
  for (const rel of Object.keys(recorded)) {
    if (!existsSync(path.join(rootDir, rel)))
      failures.push(`${rel}: recorded but missing on disk`);
    else if (!models.includes(rel))
      failures.push(
        `${rel}: recorded in tla-model-hashes.json but not a TLA model (covered files belong in covered-code-hashes.json)`,
      );
  }
  for (const rel of Object.keys(covered)) {
    if (!existsSync(path.join(rootDir, rel)))
      failures.push(`${rel}: recorded but missing on disk`);
    else if (!COVERED_FILES.includes(rel))
      failures.push(
        `${rel}: recorded in covered-code-hashes.json but not a covered file (TLA models belong in tla-model-hashes.json)`,
      );
  }
  return failures;
}

// Guarded configs only: the ones asserting the fixed design, never *-broken / v1-*.
export const TLC_RUNS = [
  [
    "specs/tla/cash-voucher-invariants",
    "CashVoucherRefundDirectFull.cfg",
    "CashVoucherRefundDirect.tla",
  ],
  [
    "specs/tla/cash-voucher-invariants",
    "CashVoucherAllocateRecheck.cfg",
    "CashVoucherAllocate.tla",
  ],
  [
    "specs/tla/cash-voucher-invariants",
    "CashVoucherLifecycle.cfg",
    "CashVoucherLifecycle.tla",
  ],
  [
    "specs/tla/order-production-delivery-invariants/model",
    "v2-fixed.cfg",
    "OrderProductionDelivery.tla",
  ],
  [
    "specs/tla/order-production-delivery-invariants/model",
    "v2-pouch.cfg",
    "OrderProductionDelivery.tla",
  ],
];

export function runTlc(jar) {
  for (const [dir, cfg, tla] of TLC_RUNS) {
    const abs = path.join(root, dir);
    execFileSync(
      "java",
      [
        "-cp",
        jar,
        "tlc2.TLC",
        "-config",
        path.join(abs, cfg),
        "-workers",
        "auto",
        "-terse",
        path.join(abs, tla),
      ],
      { stdio: "inherit" },
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const failures = checkFreshness();
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log(
    `tla freshness: ${collectModels().length} models match recorded TLC hashes; ${COVERED_FILES.length} covered files match recorded baseline (baseline is not TLC proof)`,
  );
  if (process.argv.includes("--run-tlc")) {
    const jar =
      process.env.TLA_JAR ||
      path.join(process.env.HOME ?? "", "dev/artifacts/tla/tla2tools.jar");
    if (!existsSync(jar)) {
      console.error(`TLA_JAR not found: ${jar}`);
      process.exit(1);
    }
    runTlc(jar);
    console.log("tlc: guarded configs passed");
  }
}
