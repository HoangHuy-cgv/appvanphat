import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function source(rel: string): string {
  return readFileSync(path.join(repoRoot, rel), "utf8").replace(/\r\n/g, "\n");
}

function media900Block(css: string): string {
  const start = css.indexOf("@media (max-width: 900px)");
  expect(start).toBeGreaterThanOrEqual(0);
  return css.slice(start);
}

describe("UI PAG-01: Pagination hides itself on short lists", () => {
  const pagination = () => source("src/modules/platform/views/Pagination.tsx");

  it("returns null when pageCount <= 1", () => {
    expect(pagination()).toContain("if (pageCount <= 1) return null");
  });

  it("still renders the pager otherwise", () => {
    const tsx = pagination();
    expect(tsx).toContain("pagination-bar");
    expect(tsx).toContain("Trước");
    expect(tsx).toContain("Sau");
  });
});

describe("UI FOC-01: drawer traps focus and returns it on close", () => {
  const drawer = () => source("src/modules/platform/views/Drawer.tsx");

  it("saves the opener element when the drawer opens", () => {
    const tsx = drawer();
    expect(tsx).toContain("activeElement");
    expect(tsx).toContain("opener");
  });

  it("restores focus to the opener when the drawer closes", () => {
    const tsx = drawer();
    expect(tsx).toContain("isConnected");
    expect(tsx).toMatch(/opener\.current[^\n]*\.focus\(\)/);
  });

  it("wraps Tab and Shift+Tab inside the open drawer", () => {
    const tsx = drawer();
    expect(tsx).toContain('"Tab"');
    expect(tsx).toContain("shiftKey");
    expect(tsx).toContain("preventDefault");
    expect(tsx).toContain("querySelectorAll");
  });

  it("keeps Escape-to-close working", () => {
    expect(drawer()).toContain('"Escape"');
  });

  it("rings pagination buttons and drawer buttons on focus-visible", () => {
    const css = source("src/modules/platform/public.css");
    expect(css).toContain(".pagination-btn:focus-visible");
    expect(css).toContain(".drawer-header__close:focus-visible");
    expect(css).toContain(".drawer-header__print:focus-visible");
  });

  it("rings nav links, the mobile nav toggle and the sign-out button", () => {
    const css = source("src/modules/access/views/screens.css");
    expect(css).toContain(".nav__item:focus-visible");
    expect(css).toContain(".shell__nav-toggle:focus-visible");
    expect(css).toContain(".sidebar__sign-out:focus-visible");
  });
});

describe("UI INP-01: mobile inputs use 16px to avoid iOS auto-zoom", () => {
  const files = ["src/modules/platform/public.css"];

  for (const file of files) {
    it(`${file} forces 16px form text under 900px`, () => {
      const block = media900Block(source(file));
      expect(block).toContain("font-size: 16px");
      for (const selector of [
        'input[type="text"]',
        'input[type="search"]',
        'input[type="number"]',
        "select",
        "textarea",
      ]) {
        expect(block).toContain(selector);
      }
    });
  }

  it("money overrides beat the module-specific 13px input rules", () => {
    const block = media900Block(source("src/modules/money/views/money.css"));
    expect(block).toContain(".money-drawer-form .field__input");
    expect(block).toContain(".money-month-select");
  });

  it("sales overrides beat the module-specific 13px input rules", () => {
    const block = media900Block(source("src/modules/sales/views/sales.css"));
    expect(block).toContain(".order-add .field__input");
    expect(block).toContain(".unit-box__input");
  });
});

describe("UI LBL-01: drawer forms expose persistent visible labels", () => {
  const forms = [
    "src/modules/catalog/views/partner/Form.tsx",
    "src/modules/catalog/views/material/Drawers.tsx",
    "src/modules/catalog/views/print-tool/Drawers.tsx",
    "src/modules/catalog/views/employee/Drawers.tsx",
  ];

  for (const file of forms) {
    it(`${file} wraps every field in a visible label`, () => {
      const tsx = source(file);
      expect(tsx).toMatch(/<label[^>]*className="inline-row/);
      expect(tsx).toContain("inline-row__label");
    });

    it(`${file} keeps aria-labels, ids, names, placeholders and testids intact`, () => {
      const tsx = source(file);
      expect(tsx).toContain("aria-label");
      expect(tsx).toContain("data-testid");
      expect(tsx).toContain("placeholder");
    });
  }

  it("material number boxes bind their visible prefix to the input", () => {
    const tsx = source("src/modules/catalog/views/material/Drawers.tsx");
    expect(tsx).toContain("inline-row__label");
    expect(tsx).toMatch(/<label[^>]*htmlFor/);
  });

  it("partner and print-tool forms keep the ids E2E locators use", () => {
    expect(source("src/modules/catalog/views/partner/Form.tsx")).toContain(
      "${scope}-name",
    );
    expect(
      source("src/modules/catalog/views/print-tool/Drawers.tsx"),
    ).toContain("${scope}-code");
  });
});
