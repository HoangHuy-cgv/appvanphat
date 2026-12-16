import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function source(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

function h1Count(text: string): number {
  return (text.match(/<h1[\s>]/g) ?? []).length;
}

const screens: Array<{ file: string; title: string }> = [
  {
    file: "src/modules/catalog/views/CatalogPage.tsx",
    title: 'labelFor("screen", "catalog")',
  },
  {
    file: "src/modules/sales/views/SalesFrame.tsx",
    title: 'labelFor("screen", "sales")',
  },
  {
    file: "src/modules/sales/views/QuotationFrame.tsx",
    title: 'labelFor("screen", "quotations")',
  },
  {
    file: "src/modules/purchase/views/PurchasePage.tsx",
    title: 'labelFor("screen", "purchase")',
  },
  {
    file: "src/modules/money/views/MoneyPage.tsx",
    title: 'labelFor("screen", "money")',
  },
  {
    file: "src/modules/money/views/BlowingPage.tsx",
    title: 'labelFor("screen", "blowing")',
  },
  {
    file: "src/modules/inventory/views/InventoryPage.tsx",
    title: 'labelFor("screen", "inventory")',
  },
  {
    file: "src/modules/inventory/views/DeliveryPage.tsx",
    title: 'labelFor("screen", "delivery")',
  },
  { file: "src/modules/access/views/HomePage.tsx", title: "Trang chủ" },
];

describe("ui page titles", () => {
  for (const screen of screens) {
    it(`${screen.file} renders exactly one h1 page title`, () => {
      const text = source(screen.file);
      expect(h1Count(text)).toBe(1);
      expect(text).toContain(screen.title);
    });
  }

  it("home keeps the employee name as a greeting, not the h1", () => {
    const text = source("src/modules/access/views/HomePage.tsx");
    expect(text).not.toMatch(/<h1[^>]*>\{me\.employee\.name\}/);
    expect(text).toContain("me.employee.name");
    expect(h1Count(text)).toBe(1);
  });
});
