// Explicit 4-way split of the Playwright E2E suite.
//
// Playwright's built-in `--shard=i/4` stripes tests in file order and lands
// unevenly. This manifest pins every spec file to one shard so the four CI
// browser jobs each carry ~126s of measured test time (~3m per job with
// setup+boot overhead).
//
// Source of the per-spec seconds below: post-#516 green 4-shard run
// 49347934885 list-reporter output, summed per spec file (72 tests, 504.5s
// total; no retries, no failures). Shard sums after greedy 4-way partition
// with swap improvement: 126.0s / 126.0s / 126.2s / 126.3s (spread 0.3s),
// vs 119.1s / 133.0s / 111.3s / 141.1s (spread 29.8s) under the old
// assignment with the same timings. Re-measure with:
//   gh api repos/HoangHuy-cgv/appvanphat/actions/jobs/<id>/logs
// and re-run the greedy partition when the suite changes shape. Keep every
// tests/e2e/*.spec.ts listed exactly once; `node scripts/e2e-shards.mjs
// --check` (and tests/unit/e2e-shards.test.ts) enforces that.

import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SPEC = (name, _seconds) => `tests/e2e/${name}.spec.ts`;

export const E2E_SHARDS = [
  [
    // Shard 1: measured 126.0s.
    SPEC("sales", 51.0),
    SPEC("pdf-download", 21.1),
    SPEC("partner-authority", 13.2),
    SPEC("product-bom", 11.3),
    SPEC("print-tool-master", 8.2),
    SPEC("toolbar-single-row", 8.0),
    SPEC("partner-debt-statement", 4.9),
    SPEC("ui-tbl-skip-meta", 3.2),
    SPEC("sales-edit-history", 2.9),
    SPEC("table-csv-export", 2.2),
    SPEC("laminated-pouch-flow"),
  ],
  [
    // Shard 2: measured 126.0s.
    SPEC("money", 52.1),
    SPEC("product-master", 21.9),
    SPEC("partner-master", 18.4),
    SPEC("nav-labels", 9.0),
    SPEC("material-master", 8.1),
    SPEC("purchase-invoice-autosave", 7.5),
    SPEC("concurrent-edit", 4.4),
    SPEC("first-sign-in", 2.6),
    SPEC("sign-in-lockout", 2.0),
    SPEC("frontend-fast-nav", 5.0),
  ],
  [
    // Shard 3: measured 126.2s.
    SPEC("production-board", 50.0),
    SPEC("print-sheets", 22.2),
    SPEC("inventory", 19.2),
    SPEC("offline-graceful", 8.8),
    SPEC("employee-master", 8.4),
    SPEC("purchase-drawer-sync", 7.0),
    SPEC("tool-charge", 5.4),
    SPEC("money-opening-balances", 2.7),
    SPEC("mobile-smoke", 2.5),
    SPEC("mobile-director-redesign", 36.0),
  ],
  [
    // Shard 4: measured 126.3s.
    SPEC("quotations", 31.6),
    SPEC("purchase", 31.0),
    SPEC("blowing-month-close", 20.0),
    SPEC("film-trades", 12.4),
    SPEC("catalog-screen-access", 8.6),
    SPEC("purchase-validation", 8.0),
    SPEC("delivery", 5.8),
    SPEC("order-pdf-polish-proof", 4.3),
    SPEC("purchase-drawer-money", 2.6),
    SPEC("purchase-tui-ngcs-guard", 2.0),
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
