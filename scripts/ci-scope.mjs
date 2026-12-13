import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const MODULE_E2E_SPECS = {
  access: [
    "tests/e2e/first-sign-in.spec.ts",
    "tests/e2e/sign-in-lockout.spec.ts",
  ],
  cash: ["tests/e2e/money.spec.ts", "tests/e2e/money-opening-balances.spec.ts"],
  catalog: [
    "tests/e2e/catalog-screen-access.spec.ts",
    "tests/e2e/employee-master.spec.ts",
    "tests/e2e/material-master.spec.ts",
    "tests/e2e/partner-authority.spec.ts",
    "tests/e2e/partner-master.spec.ts",
    "tests/e2e/print-tool-master.spec.ts",
    "tests/e2e/product-bom.spec.ts",
    "tests/e2e/product-master.spec.ts",
  ],
  inventory: ["tests/e2e/inventory.spec.ts"],
  money: [
    "tests/e2e/money.spec.ts",
    "tests/e2e/money-opening-balances.spec.ts",
  ],
  production: [
    "tests/e2e/production-board.spec.ts",
    "tests/e2e/blowing-month-close.spec.ts",
  ],
  purchase: [
    "tests/e2e/purchase.spec.ts",
    "tests/e2e/purchase-drawer-money.spec.ts",
    "tests/e2e/purchase-drawer-sync.spec.ts",
    "tests/e2e/purchase-invoice-autosave.spec.ts",
    "tests/e2e/purchase-tui-ngcs-guard.spec.ts",
    "tests/e2e/purchase-validation.spec.ts",
  ],
  sales: [
    "tests/e2e/sales.spec.ts",
    "tests/e2e/quotations.spec.ts",
    "tests/e2e/sales-edit-history.spec.ts",
    "tests/e2e/tool-charge.spec.ts",
  ],
  supply: ["tests/e2e/delivery.spec.ts", "tests/e2e/film-trades.spec.ts"],
};

export const PRINT_E2E_SPECS = [
  "tests/e2e/order-pdf-polish-proof.spec.ts",
  "tests/e2e/pdf-download.spec.ts",
  "tests/e2e/print-sheets.spec.ts",
];

export const FULL_MATRIX = { shardIndex: [1, 2, 3, 4], shardTotal: [4] };
export const TARGETED_MATRIX = { shardIndex: [1], shardTotal: [1] };

const PRINT_VIEW_PATTERN = /^src\/modules\/platform\/views\/print\/.+$/;
const VIEW_PATTERN = /^src\/modules\/([^/]+)\/views\/.+$/;
const E2E_SPEC_PATTERN = /^tests\/e2e\/[^/]+\.spec\.ts$/;
const DOC_PATTERN = /^(?:docs\/|.*\.md$)/;

// Tier routing: docs -> doc checks only; light -> static checks only;
// module -> static checks + affected unit tests + targeted E2E;
// full -> every check plus the full 4-shard E2E suite.
export const TIERS = ["docs", "light", "module", "full"];

// A change touching any of these always runs the full tier with zero
// reduction: auth/authz, pricing/quoting/billing, schema/migrations,
// shared core libraries, CI/workflow definitions, lockfiles/root build
// config. Print views are the one platform exception: they keep the
// targeted print-spec routing below.
const HIGH_RISK_PATTERNS = [
  /^src\/modules\/(access|money|sales|cash|fixture)\//,
  /^src\/modules\/platform\//,
  /^src\/(labels|testing)\//,
  /^(api|app|drizzle)\//,
  /^\.github\/workflows\//,
  /^scripts\//,
  /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|vite\.config\.[a-z]+|vitest\.config\.[a-z]+|playwright\.config\.[a-z]+|tsconfig\.json|wrangler\.[a-z]+|cloudflare\.config\.ts|drizzle\.config\.ts|index\.html)$/,
];

// Files that cannot change app behavior. eslint.config.js is deliberately not
// here: the light tier skips vitest, so a weakened lint rule would pass
// silently. It routes to the module tier with the lint-rule guard test below.
// TLA+ specs under specs/tla/ prove concurrency offline; they run static plus
// freshness checks instead of browser E2E.
export const LIGHT_PATTERNS = [
  /^(?:docs\/|.*\.md$)/,
  /^\.vscode\//,
  /^\.github\/(ISSUE_TEMPLATE\/|PULL_REQUEST_TEMPLATE)/,
  /^(\.prettierrc.*|prettier\.config\.[a-z]+|knip\.json)$/,
  /^specs\/tla\//,
];

// Single-module tier is limited to modules with a proven E2E spec mapping
// that are not high-risk above. Anything unmapped falls back to full.
const SINGLE_MODULE_ALLOWLIST = new Set([
  "catalog",
  "inventory",
  "production",
  "purchase",
  "supply",
]);

// A shared module's public interface (schema, public API surface, route
// table) is consumed by sales, money, fixtures and core APIs, so any change
// here always runs the full tier even though catalog/supply themselves are
// module-tier eligible. Module-root only: similarly named view or test files
// (public.css, views/routes.test.ts) keep their normal routing.
const SHARED_INTERFACE_PATTERN =
  /^src\/modules\/(catalog|supply)\/(public|routes|schema)\.ts$/;

// Weakening an ESLint rule must fail loudly: an eslint.config.js change runs
// the lint-rule protection suite instead of the light tier (which skips
// vitest entirely).
export const LINT_RULE_GUARD_TEST = "tests/unit/check-lint-rules.test.ts";
const LINT_CONFIG_PATTERN = /^eslint\.config\.js$/;

// A *.test.ts/*.spec.ts edit under a reduced-tier module cannot change app
// behavior, so it runs the module unit paths with zero E2E.
const MODULE_TEST_PATTERN =
  /^src\/modules\/([^/]+)\/.*\.(test|spec)\.[cm]?[jt]sx?$/;

const MODULE_PATH_PATTERN = /^src\/modules\/([^/]+)\//;
const UNIT_GUARD_DIR = "tests/unit";

// A touched unit test cannot change app behavior, so a PR that only edits
// docs and/or tests/unit test files runs the module tier (static checks plus
// the touched unit tests) with zero E2E instead of the full tier.
const UNIT_TEST_PATTERN = /^tests\/unit\/.+\.test\.ts$/;

export function isHighRiskFile(file) {
  if (PRINT_VIEW_PATTERN.test(file)) return false;
  return HIGH_RISK_PATTERNS.some((pattern) => pattern.test(file));
}

export function isLightFile(file) {
  return LIGHT_PATTERNS.some((pattern) => pattern.test(file));
}

export function isSharedInterfaceFile(file) {
  return SHARED_INTERFACE_PATTERN.test(file);
}

export function cleanPaths(changedFiles) {
  return changedFiles.map((file) => file.trim()).filter(Boolean);
}

export function isPrintOnlyChange(changedFiles) {
  const files = cleanPaths(changedFiles);
  return (
    files.length > 0 &&
    files.every(
      (file) => DOC_PATTERN.test(file) || PRINT_VIEW_PATTERN.test(file),
    ) &&
    files.some((file) => PRINT_VIEW_PATTERN.test(file))
  );
}

export function moduleE2eSpecs(module, changedFiles) {
  const specs = new Set(MODULE_E2E_SPECS[module] ?? []);
  for (const file of cleanPaths(changedFiles)) {
    if (E2E_SPEC_PATTERN.test(file)) specs.add(file);
  }
  return [...specs].sort();
}

export function classifyTier(changedFiles) {
  const files = cleanPaths(changedFiles);
  if (files.length === 0) {
    return { tier: "full", module: null, unit: [], specs: [] };
  }
  if (!files.some((file) => !DOC_PATTERN.test(file))) {
    return { tier: "docs", module: null, unit: [], specs: [] };
  }
  if (
    files.some((file) => UNIT_TEST_PATTERN.test(file)) &&
    files.every(
      (file) => DOC_PATTERN.test(file) || UNIT_TEST_PATTERN.test(file),
    )
  ) {
    return {
      tier: "module",
      module: null,
      unit: files.filter((file) => UNIT_TEST_PATTERN.test(file)).sort(),
      specs: [],
    };
  }
  if (files.some(isHighRiskFile)) {
    return { tier: "full", module: null, unit: [], specs: [] };
  }
  if (files.some(isSharedInterfaceFile)) {
    return { tier: "full", module: null, unit: [], specs: [] };
  }
  if (
    files.some((file) => LINT_CONFIG_PATTERN.test(file)) &&
    files.every(
      (file) =>
        DOC_PATTERN.test(file) ||
        isLightFile(file) ||
        LINT_CONFIG_PATTERN.test(file),
    )
  ) {
    return {
      tier: "module",
      module: null,
      unit: [LINT_RULE_GUARD_TEST],
      specs: [],
    };
  }
  if (files.every(isLightFile)) {
    return { tier: "light", module: null, unit: [], specs: [] };
  }
  const rest = files.filter(
    (file) => !DOC_PATTERN.test(file) && !isLightFile(file),
  );
  const testModules = new Set();
  const testOnly =
    rest.length > 0 &&
    rest.every((file) => {
      const match = MODULE_TEST_PATTERN.exec(file);
      if (match === null || !SINGLE_MODULE_ALLOWLIST.has(match[1])) {
        return false;
      }
      testModules.add(match[1]);
      return true;
    });
  if (testOnly) {
    const modules = [...testModules].sort();
    if (modules.length === 1) {
      const [module] = modules;
      return {
        tier: "module",
        module,
        unit: [`src/modules/${module}`, UNIT_GUARD_DIR],
        specs: [],
      };
    }
    return {
      tier: "module",
      module: null,
      unit: [
        ...modules.map((module) => `src/modules/${module}`),
        UNIT_GUARD_DIR,
      ],
      specs: [],
    };
  }
  const modules = new Set();
  let hasSpecOnly = false;
  for (const file of files) {
    if (DOC_PATTERN.test(file)) continue;
    if (file.startsWith(`${UNIT_GUARD_DIR}/`)) continue;
    const moduleMatch = MODULE_PATH_PATTERN.exec(file);
    if (moduleMatch) {
      modules.add(moduleMatch[1]);
      continue;
    }
    if (E2E_SPEC_PATTERN.test(file)) {
      hasSpecOnly = true;
      continue;
    }
    return { tier: "full", module: null, unit: [], specs: [] };
  }
  if (modules.size === 1) {
    const [module] = modules;
    if (SINGLE_MODULE_ALLOWLIST.has(module)) {
      const specs = moduleE2eSpecs(module, files);
      // Fail-closed: an oversized targeted set (> 8 specs) escalates to
      // full tier so the PR runs full check + full 4-shard E2E, never zero E2E.
      if (specs.length > 8) {
        return { tier: "full", module: null, unit: [], specs: [] };
      }
      return {
        tier: "module",
        module,
        unit: [`src/modules/${module}`, UNIT_GUARD_DIR],
        specs,
      };
    }
  }
  if (modules.size === 0 && hasSpecOnly) {
    const specs = moduleE2eSpecs("__none__", files);
    if (specs.length > 8) {
      return { tier: "full", module: null, unit: [], specs: [] };
    }
    return {
      tier: "module",
      module: null,
      unit: [UNIT_GUARD_DIR],
      specs,
    };
  }
  return { tier: "full", module: null, unit: [], specs: [] };
}

export function classifyBrowserScope(changedFiles) {
  const files = changedFiles.map((file) => file.trim()).filter(Boolean);
  if (files.length === 0) {
    return { mode: "full", matrix: FULL_MATRIX, specs: [] };
  }

  const modules = new Set();
  const specs = new Set();
  let hasRuntimeTarget = false;

  for (const file of files) {
    if (DOC_PATTERN.test(file)) {
      continue;
    }
    if (PRINT_VIEW_PATTERN.test(file)) {
      modules.add("platform:print");
      if (modules.size > 1) {
        return { mode: "full", matrix: FULL_MATRIX, specs: [] };
      }
      for (const spec of PRINT_E2E_SPECS) specs.add(spec);
      hasRuntimeTarget = true;
      continue;
    }
    const viewMatch = VIEW_PATTERN.exec(file);
    if (viewMatch) {
      const mod = viewMatch[1];
      const mapped = MODULE_E2E_SPECS[mod];
      if (!mapped) {
        return { mode: "full", matrix: FULL_MATRIX, specs: [] };
      }
      modules.add(mod);
      if (modules.size > 1) {
        return { mode: "full", matrix: FULL_MATRIX, specs: [] };
      }
      for (const spec of mapped) specs.add(spec);
      hasRuntimeTarget = true;
      continue;
    }
    if (E2E_SPEC_PATTERN.test(file)) {
      specs.add(file);
      hasRuntimeTarget = true;
      continue;
    }
    return { mode: "full", matrix: FULL_MATRIX, specs: [] };
  }

  const orderedSpecs = [...specs].sort();
  if (
    !hasRuntimeTarget ||
    orderedSpecs.length === 0 ||
    orderedSpecs.length > 8
  ) {
    return { mode: "full", matrix: FULL_MATRIX, specs: [] };
  }
  return { mode: "targeted", matrix: TARGETED_MATRIX, specs: orderedSpecs };
}

function main() {
  const args = process.argv.slice(2);
  const files =
    args.length > 0
      ? args
      : readFileSync(0, "utf8")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
  const result = classifyBrowserScope(files);
  const tier = classifyTier(files);
  process.stdout.write(`browser-mode=${result.mode}\n`);
  process.stdout.write(`browser-matrix=${JSON.stringify(result.matrix)}\n`);
  process.stdout.write(`browser-specs=${result.specs.join(" ")}\n`);
  process.stdout.write(`tier=${tier.tier}\n`);
  process.stdout.write(`unit=${tier.unit.join(" ")}\n`);
  process.stdout.write(`module=${tier.module ?? ""}\n`);
  process.stdout.write(`module-specs=${tier.specs.join(" ")}\n`);
  process.stdout.write(`print-only=${isPrintOnlyChange(files)}\n`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
