import { describe, expect, it } from "vitest";
import { isUiChange, isUiFile } from "../../scripts/pr-ui-scope.mjs";

describe("pr-ui-scope", () => {
  it.each([
    ["src/modules/purchase/views/purchase-pdf-model.ts", false],
    ["src/modules/sales/views/sales-pdf-model.ts", false],
    ["src/modules/sales/views/sales-pdf-model.test.ts", false],
    ["src/modules/sales/data/calc.ts", false],
    ["scripts/ci-scope.mjs", false],
    ["src/modules/sales/views/SalesPage.tsx", true],
    ["src/modules/catalog/views/catalog.css", true],
    ["src/modules/catalog/views/labels.ts", true],
    ["src/modules/sales/views/quote.helpers.tsx", true],
    ["src/modules/platform/views/print/sheet.typst", true],
    ["app/main.tsx", true],
    ["public/brand/logo.svg", true],
  ])("isUiFile(%s) === %s", (file, expected) => {
    expect(isUiFile(file)).toBe(expected);
  });

  it("detects a UI change across a file list", () => {
    expect(
      isUiChange([
        "src/modules/purchase/views/purchase-pdf-model.ts",
        "src/modules/sales/views/sales-pdf-model.ts",
      ]),
    ).toBe(false);
    expect(
      isUiChange([
        "src/modules/purchase/views/purchase-pdf-model.ts",
        "src/modules/sales/views/SalesPage.tsx",
      ]),
    ).toBe(true);
    expect(isUiChange([])).toBe(false);
  });
});
