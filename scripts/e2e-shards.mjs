// Explicit 4-way split of the Playwright E2E suite.
//
// Playwright's built-in `--shard=i/4` stripes tests in file order and lands
// unevenly: PR #434 CI (run 48336799734) measured shard test-times of
// ~102s / ~199s / ~66s / ~102s (jobs 2m38s / 4m12s / 1m56s / 2m53s with
// setup+boot overhead). This manifest pins every spec file to one shard so
// the four CI browser jobs each carry ~120s of measured test time
// (~2m55s per job with overhead).
//
// Source of the per-spec seconds below: PR #434 run 48336799734 list-reporter
// output, summed per spec file (67 tests, 479s total). Re-measure with:
//   gh api repos/HoangHuy-cgv/baobivanphat-v3/actions/jobs/<id>/logs
// and re-run the greedy partition when the suite changes shape. Keep every
// tests/e2e/*.spec.ts listed exactly once; `node scripts/e2e-shards.mjs
// --check` (and tests/unit/e2e-shards.test.ts) enforces that.

import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SPEC = (name, _seconds) => `tests/e2e/${name}.spec.ts`;

export const E2E_SHARDS = [
  [
    // Shard 1: measured 119.6s.
    SPEC("production-board", 55.7),
    SPEC("partner-master", 20.2),
    SPEC("inventory", 14.2),
    SPEC("offline-graceful", 10.0),
    SPEC("mobile-smoke", 2.0),
    SPEC("purchase-invoice-autosave", 8.1),
    SPEC("material-master", 5.4),
    SPEC("purchase-drawer-money", 3.6),
    SPEC("purchase-tui-ngcs-guard", 2.4),
  ],
  [
    // Shard 2: measured 119.7s.
    SPEC("sales", 46.7),
    SPEC("product-master", 23.6),
    SPEC("blowing-month-close", 15.4),
    SPEC("film-trades", 10.2),
    SPEC("purchase-validation", 8.1),
    SPEC("delivery", 5.6),
    SPEC("employee-master", 4.7),
    SPEC("sales-edit-history", 3.4),
    SPEC("first-sign-in", 2.0),
  ],
  [
    // Shard 3: measured 119.7s.
    SPEC("purchase", 37.0),
    SPEC("print-sheets", 27.5),
    SPEC("partner-debt-statement", 10.5),
    SPEC("partner-authority", 16.8),
    SPEC("toolbar-single-row", 12.0),
    SPEC("catalog-screen-access", 9.2),
    SPEC("nav-labels", 8.0),
    SPEC("tool-charge", 7.6),
    SPEC("order-pdf-polish-proof", 4.7),
    SPEC("sign-in-lockout", 2.8),
    SPEC("money-opening-balances", 2.1),
  ],
  [
    // Shard 4: measured 119.8s.
    SPEC("quotations", 34.2),
    SPEC("money", 29.1),
    SPEC("pdf-download", 20.2),
    SPEC("product-bom", 11.6),
    SPEC("print-tool-master", 8.7),
    SPEC("purchase-drawer-sync", 7.1),
    SPEC("concurrent-edit", 3.7),
    SPEC("ui-tbl-skip-meta", 3.1),
    SPEC("table-csv-export", 2.1),
  ],
];

export function shardSpecs(index) {
  const shard = E2E_SHARDS[index - 1];
  if (shard === undefined) throw new Error(`unknown e2e shard ${index}`);
  return [...shard];
}

export function allSpecFiles(root) {
  return readdirSync(path.join(root, "tests/e2e"))
    .filter((file) => file.endsWith(".spec.ts"))
    .map((file) => `tests/e2e/${file}`)
    .sort();
}

export function checkCoverage(root) {
  const listed = E2E_SHARDS.flat().sort();
  const onDisk = allSpecFiles(root);
  const missing = onDisk.filter((file) => !listed.includes(file));
  const counts = new Map();
  for (const file of listed) counts.set(file, (counts.get(file) ?? 0) + 1);
  const duplicates = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([file]) => file);
  const unknown = listed.filter((file) => !onDisk.includes(file));
  return { missing, duplicates, unknown };
}

function main() {
  const args = process.argv.slice(2);
  const root = path.resolve(import.meta.dirname, "..");
  if (args.includes("--check")) {
    const { missing, duplicates, unknown } = checkCoverage(root);
    if (missing.length > 0) console.error(`missing: ${missing.join(" ")}`);
    if (duplicates.length > 0)
      console.error(`duplicates: ${duplicates.join(" ")}`);
    if (unknown.length > 0) console.error(`unknown: ${unknown.join(" ")}`);
    if (missing.length + duplicates.length + unknown.length > 0)
      process.exit(1);
    console.log(
      `e2e shards cover all ${allSpecFiles(root).length} spec files exactly once`,
    );
    return;
  }
  const index = Number(args[0]);
  process.stdout.write(`${shardSpecs(index).join(" ")}\n`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
