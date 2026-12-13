import { describe, expect, it } from "vitest";
import {
  classifyBrowserScope,
  classifyTier,
  FULL_MATRIX,
  isPrintOnlyChange,
  isSharedInterfaceFile,
  LINT_RULE_GUARD_TEST,
  moduleE2eSpecs,
  TARGETED_MATRIX,
} from "../../scripts/ci-scope.mjs";
import { browserShardFailures } from "../../scripts/cloudflare/deploy-gate.mjs";
import { buildPrBody, detectUiChange } from "../../scripts/pr-open.mjs";
import { checkEvidence } from "../../scripts/check-pr-evidence.mjs";

describe("ci-scope", () => {
  it("targets single-module view changes and matching e2e specs", () => {
    const result = classifyBrowserScope([
      "src/modules/sales/views/SalesFrame.tsx",
      "src/modules/sales/views/OrderEdit.tsx",
      "src/modules/sales/views/sales.css",
      "tests/e2e/quotations.spec.ts",
    ]);
    expect(result.mode).toBe("targeted");
    expect(result.matrix).toEqual(TARGETED_MATRIX);
    expect(result.specs).toEqual([
      "tests/e2e/quotations.spec.ts",
      "tests/e2e/sales-edit-history.spec.ts",
      "tests/e2e/sales.spec.ts",
      "tests/e2e/tool-charge.spec.ts",
    ]);
  });

  it("ignores docs alongside a single-module view change", () => {
    const result = classifyBrowserScope([
      "src/modules/inventory/views/InventoryPage.tsx",
      "docs/business/inventory.md",
    ]);
    expect(result.mode).toBe("targeted");
    expect(result.specs).toEqual(["tests/e2e/inventory.spec.ts"]);
  });

  it("falls back to full 4-shard matrix across multiple modules", () => {
    const result = classifyBrowserScope([
      "src/modules/sales/views/SalesFrame.tsx",
      "src/modules/purchase/views/PurchasePage.tsx",
    ]);
    expect(result.mode).toBe("full");
    expect(result.matrix).toEqual(FULL_MATRIX);
    expect(result.specs).toEqual([]);
  });

  it("targets platform print view changes to print specs on one shard", () => {
    const result = classifyBrowserScope([
      "src/modules/platform/views/print/OrderPrint.tsx",
      "src/modules/platform/views/print/typst-template.ts",
    ]);
    expect(result.mode).toBe("targeted");
    expect(result.matrix).toEqual(TARGETED_MATRIX);
    expect(result.specs).toEqual([
      "tests/e2e/order-pdf-polish-proof.spec.ts",
      "tests/e2e/pdf-download.spec.ts",
      "tests/e2e/print-sheets.spec.ts",
    ]);
    expect(
      classifyBrowserScope([
        "src/modules/platform/views/print/OrderPrint.tsx",
        "src/modules/sales/views/SalesFrame.tsx",
      ]).mode,
    ).toBe("full");
  });

  it("falls back to full 4-shard matrix for shared platform views or non-view code", () => {
    expect(
      classifyBrowserScope(["src/modules/platform/views/Shell.tsx"]).mode,
    ).toBe("full");
    expect(
      classifyBrowserScope(["src/modules/sales/domain/pricing.ts"]).mode,
    ).toBe("full");
    expect(classifyBrowserScope(["api/routes/sales.ts"]).mode).toBe("full");
    expect(classifyBrowserScope(["drizzle/0010_add_col.sql"]).mode).toBe(
      "full",
    );
  });

  it("produces targeted single-shard check name accepted by deploy-gate", () => {
    expect(
      browserShardFailures([
        {
          name: "browser (1, 1)",
          conclusion: "success",
          started_at: "2026-12-06T00:00:00Z",
        },
      ]),
    ).toEqual([]);
    expect(
      browserShardFailures([
        {
          name: "browser (1, 1)",
          conclusion: "failure",
          started_at: "2026-12-06T00:00:00Z",
        },
      ]),
    ).toEqual(["browser"]);
  });
});

describe("ci-tier", () => {
  it("routes docs-only changes to the docs tier", () => {
    expect(classifyTier(["docs/business/sales.md", "README.md"])).toEqual({
      tier: "docs",
      module: null,
      unit: [],
      specs: [],
    });
  });

  it("routes lint/format config changes to the light tier", () => {
    expect(classifyTier(["knip.json"]).tier).toBe("light");
    expect(classifyTier(["docs/business/sales.md", ".prettierrc"]).tier).toBe(
      "light",
    );
  });

  it("routes TLA-only changes to the light tier without browser E2E", () => {
    expect(
      classifyTier([
        "specs/tla/cash-voucher-invariants/CashVoucherLifecycle.tla",
      ]).tier,
    ).toBe("light");
    expect(
      classifyTier([
        "specs/tla/order-production-delivery-invariants/model/OrderProductionDelivery.tla",
        "docs/tech/setup-and-organization.md",
      ]).tier,
    ).toBe("light");
  });

  it("routes eslint config changes to the module tier with the lint-rule guard", () => {
    expect(classifyTier(["eslint.config.js"])).toEqual({
      tier: "module",
      module: null,
      unit: [LINT_RULE_GUARD_TEST],
      specs: [],
    });
    expect(
      classifyTier(["eslint.config.js", "docs/business/sales.md"]),
    ).toEqual({
      tier: "module",
      module: null,
      unit: [LINT_RULE_GUARD_TEST],
      specs: [],
    });
    expect(LINT_RULE_GUARD_TEST).toBe("tests/unit/check-lint-rules.test.ts");
  });

  it("refuses the light tier when eslint config ships with app code", () => {
    expect(
      classifyTier([
        "eslint.config.js",
        "src/modules/inventory/views/InventoryPage.tsx",
      ]).tier,
    ).toBe("full");
  });

  it("escalates catalog and supply shared-interface changes to full", () => {
    for (const file of [
      "src/modules/catalog/schema.ts",
      "src/modules/catalog/public.ts",
      "src/modules/catalog/routes.ts",
      "src/modules/supply/public.ts",
      "src/modules/supply/schema.ts",
    ]) {
      expect(isSharedInterfaceFile(file)).toBe(true);
      expect(classifyTier([file])).toEqual({
        tier: "full",
        module: null,
        unit: [],
        specs: [],
      });
    }
  });

  it("keeps similarly named catalog view and test files on module routing", () => {
    expect(isSharedInterfaceFile("src/modules/catalog/public.css")).toBe(false);
    expect(
      isSharedInterfaceFile("src/modules/catalog/views/routes.test.ts"),
    ).toBe(false);
    expect(
      classifyTier(["src/modules/catalog/views/CatalogPage.tsx"]).tier,
    ).toBe("module");
    expect(classifyTier(["src/modules/supply/service/stock.ts"]).tier).toBe(
      "module",
    );
  });

  it("routes one isolated module to the module tier with affected unit paths", () => {
    expect(
      classifyTier([
        "src/modules/inventory/views/InventoryPage.tsx",
        "src/modules/inventory/service/stock.ts",
        "docs/business/inventory.md",
      ]),
    ).toEqual({
      tier: "module",
      module: "inventory",
      unit: ["src/modules/inventory", "tests/unit"],
      specs: ["tests/e2e/inventory.spec.ts"],
    });
  });

  it("routes a lone e2e spec change to the module tier with guard tests", () => {
    expect(classifyTier(["tests/e2e/quotations.spec.ts"])).toEqual({
      tier: "module",
      module: null,
      unit: ["tests/unit"],
      specs: ["tests/e2e/quotations.spec.ts"],
    });
  });

  it("routes docs plus unit-test-only edits to the module tier with zero E2E", () => {
    expect(
      classifyTier(["docs/business/sales.md", "tests/unit/ci-scope.test.ts"]),
    ).toEqual({
      tier: "module",
      module: null,
      unit: ["tests/unit/ci-scope.test.ts"],
      specs: [],
    });
    expect(
      classifyTier(["tests/unit/money-invariants-property.test.ts"]),
    ).toEqual({
      tier: "module",
      module: null,
      unit: ["tests/unit/money-invariants-property.test.ts"],
      specs: [],
    });
  });

  it("keeps the full tier when a unit test ships with runtime or config code", () => {
    expect(
      classifyTier(["tests/unit/ci-scope.test.ts", "scripts/ci-scope.mjs"])
        .tier,
    ).toBe("full");
    expect(
      classifyTier([
        "tests/unit/ci-scope.test.ts",
        "src/modules/sales/service/quote.ts",
      ]).tier,
    ).toBe("full");
  });

  it.each([
    ["auth views", "src/modules/access/views/Shell.tsx"],
    ["pricing code", "src/modules/sales/service/quote.ts"],
    ["billing code", "src/modules/money/service/ledger.ts"],
    ["cashier code", "src/modules/cash/service/till.ts"],
    ["migration", "drizzle/0010_add_col.sql"],
    ["shared platform", "src/modules/platform/views/Shell.tsx"],
    ["server route", "api/routes/sales.ts"],
    ["app shell", "app/routes.ts"],
    ["workflow", ".github/workflows/check.yml"],
    ["scope script", "scripts/ci-scope.mjs"],
    ["lockfile", "pnpm-lock.yaml"],
    ["build config", "vite.config.ts"],
    ["generated labels", "src/labels/labels.ts"],
  ])("routes high-risk change (%s) to the full tier", (_label, file) => {
    expect(
      classifyTier([file, "src/modules/inventory/views/Page.tsx"]),
    ).toEqual({ tier: "full", module: null, unit: [], specs: [] });
  });

  it("routes cross-module changes to the full tier", () => {
    expect(
      classifyTier([
        "src/modules/sales/views/SalesFrame.tsx",
        "src/modules/purchase/views/PurchasePage.tsx",
      ]).tier,
    ).toBe("full");
  });

  it("routes an unmapped new module to the full tier", () => {
    expect(classifyTier(["src/modules/brand-new/views/Page.tsx"]).tier).toBe(
      "full",
    );
  });

  it("defaults empty diffs to the full tier", () => {
    expect(classifyTier([]).tier).toBe("full");
  });

  it("covers the purchase page scenarios in the module tier", () => {
    const result = classifyTier([
      "src/modules/purchase/views/PurchasePage.tsx",
    ]);
    expect(result.tier).toBe("module");
    expect(result.module).toBe("purchase");
    expect(result.specs).toEqual([
      "tests/e2e/purchase-drawer-money.spec.ts",
      "tests/e2e/purchase-drawer-sync.spec.ts",
      "tests/e2e/purchase-invoice-autosave.spec.ts",
      "tests/e2e/purchase-tui-ngcs-guard.spec.ts",
      "tests/e2e/purchase-validation.spec.ts",
      "tests/e2e/purchase.spec.ts",
    ]);
  });

  it("skips E2E for unit-test-only edits inside reduced-tier modules", () => {
    expect(
      classifyTier(["src/modules/purchase/service/orders.test.ts"]),
    ).toEqual({
      tier: "module",
      module: "purchase",
      unit: ["src/modules/purchase", "tests/unit"],
      specs: [],
    });
    expect(
      classifyTier([
        "src/modules/catalog/model/product.test.ts",
        "docs/business/catalog.md",
      ]),
    ).toEqual({
      tier: "module",
      module: "catalog",
      unit: ["src/modules/catalog", "tests/unit"],
      specs: [],
    });
  });

  it("skips E2E for test-only edits spanning reduced-tier modules", () => {
    expect(
      classifyTier([
        "src/modules/purchase/service/orders.test.ts",
        "src/modules/supply/model/supply.test.ts",
      ]),
    ).toEqual({
      tier: "module",
      module: null,
      unit: ["src/modules/purchase", "src/modules/supply", "tests/unit"],
      specs: [],
    });
  });

  it("keeps E2E when a test-only edit touches app code or high-risk modules", () => {
    expect(
      classifyTier([
        "src/modules/purchase/service/orders.test.ts",
        "src/modules/purchase/service/orders.ts",
      ]).specs.length,
    ).toBeGreaterThan(0);
    expect(classifyTier(["src/modules/sales/service/quote.test.ts"]).tier).toBe(
      "full",
    );
  });

  it("scopes module E2E specs to the changed module plus touched specs", () => {
    expect(
      moduleE2eSpecs("inventory", [
        "src/modules/inventory/service/stock.ts",
        "tests/e2e/quotations.spec.ts",
      ]),
    ).toEqual(["tests/e2e/inventory.spec.ts", "tests/e2e/quotations.spec.ts"]);
  });

  it("escalates an oversized module spec set (> 8 specs) to the full tier", () => {
    expect(
      classifyTier([
        "src/modules/catalog/views/CatalogPage.tsx",
        "tests/e2e/sales.spec.ts",
      ]).tier,
    ).toBe("full");
  });

  it("keeps print-only changes on the full check tier", () => {
    expect(
      classifyTier([
        "src/modules/platform/views/print/OrderPrint.tsx",
        "docs/business/sales.md",
      ]).tier,
    ).toBe("full");
  });

  it("detects print-only changes for the targeted print-spec E2E", () => {
    expect(
      isPrintOnlyChange([
        "src/modules/platform/views/print/OrderPrint.tsx",
        "docs/business/sales.md",
      ]),
    ).toBe(true);
    expect(
      isPrintOnlyChange([
        "src/modules/platform/views/print/OrderPrint.tsx",
        "src/modules/sales/views/SalesFrame.tsx",
      ]),
    ).toBe(false);
    expect(
      isPrintOnlyChange([
        "src/modules/platform/views/print/OrderPrint.tsx",
        "tests/e2e/sales.spec.ts",
      ]),
    ).toBe(false);
    expect(isPrintOnlyChange(["docs/business/sales.md"])).toBe(false);
  });
});

describe("pr-open helpers", () => {
  it("detects UI changes matching check.yml", () => {
    expect(detectUiChange(["src/modules/sales/views/SalesFrame.tsx"])).toBe(
      true,
    );
    expect(
      detectUiChange(["scripts/ci-scope.mjs", "tests/unit/ci-scope.test.ts"]),
    ).toBe(false);
  });

  it("builds a UI PR body that passes checkEvidence using a tracked test path", () => {
    const body = buildPrBody({
      type: "bug-fix",
      doneCheck: "Dòng trục in hiển thị đủ số lượng và đơn giá",
      evidence: "pnpm check:fast + tests/e2e/quotations.spec.ts",
      repro: "Trước sửa chỉ hiện gạch ngang ở cột số lượng và đơn giá",
      after: "Sau sửa hiện đủ 2 trục và 2.500.000 đ",
      beforeAfter: "Trước: ảnh lỗi Sếp gửi / Sau: ảnh chụp dòng trục in mới",
      ui: true,
    });
    expect(checkEvidence(body, { ui: true, root: process.cwd() })).toEqual([]);
  });

  it("builds a non-UI PR body that passes checkEvidence", () => {
    const body = buildPrBody({
      type: "ci",
      doneCheck:
        "Targeted single-module UI E2E chạy 1 shard và pass deploy-gate",
      evidence: "pnpm check:fast + tests/unit/ci-scope.test.ts",
      ui: false,
    });
    expect(checkEvidence(body, { ui: false, root: process.cwd() })).toEqual([]);
  });
});
