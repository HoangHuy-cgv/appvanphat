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

const shellTsx = () => source("src/modules/access/views/ShellLayout.tsx");
const shellCss = () => source("src/modules/access/views/screens.css");

describe("shell responsive nav (UI RWD-01)", () => {
  it("exposes an accessible nav toggle wired to the sidebar", () => {
    const tsx = shellTsx();
    expect(tsx).toContain('data-testid="shell-nav-toggle"');
    expect(tsx).toContain("aria-expanded");
    expect(tsx).toContain('aria-controls="shell-nav"');
    expect(tsx).toContain("Mở menu");
    expect(tsx).toContain("Đóng menu");
    expect(tsx).toContain('id="shell-nav"');
    expect(tsx).toContain("Escape");
  });

  it("closes the drawer on nav click and backdrop click", () => {
    const tsx = shellTsx();
    expect(tsx).toContain("shell__backdrop");
    expect(tsx).toContain("setNavOpen(false)");
  });

  it("collapses the sidebar under 900px with full-width main content", () => {
    const css = shellCss();
    expect(css).toMatch(/@media\s*\(\s*max-width:\s*900px\s*\)/);
    expect(css).toContain("translateX(-100%)");
    expect(css).toContain("sidebar--open");
    expect(css).toContain(".shell__main");
  });

  it("keeps data tables scrollable instead of clipping on mobile", () => {
    const css = shellCss();
    expect(css).toContain("overflow-x: auto");
  });
});

describe("blowing nav group styles (UI NAV-01)", () => {
  it("defines CSS for every nav group class used by ShellLayout", () => {
    const css = shellCss();
    for (const cls of [".nav__group", ".nav__sep", ".nav__heading"]) {
      expect(css).toContain(cls);
    }
  });

  it("keeps the heading icon from overlapping the label", () => {
    const css = shellCss();
    const headingBlock = css.slice(css.indexOf(".nav__heading"));
    expect(headingBlock).toContain("gap:");
    expect(headingBlock).toContain("white-space: nowrap");
  });
});

describe("module filter stacking under 900px", () => {
  it("stacks platform, money and sales toolbars on narrow screens", () => {
    for (const rel of [
      "src/modules/platform/public.css",
      "src/modules/money/views/money.css",
      "src/modules/sales/views/sales.css",
    ]) {
      expect(source(rel)).toMatch(/@media\s*\(\s*max-width:\s*900px\s*\)/);
    }
  });

  it("lets the money status seg group wrap instead of spilling over Lap phieu", () => {
    const css = source("src/modules/money/views/money.css");
    const block = css.slice(
      css.indexOf(".money-page .catalog-toolbar .seg-group"),
    );
    expect(block).toContain("height: auto");
    expect(block).toContain("min-height: 36px");
    expect(block).toContain("flex-wrap: wrap");
  });

  it("keeps all catalog tabs readable at 390px without edge clipping", () => {
    const css = source("src/modules/platform/public.css");
    expect(css).toContain("flex-wrap: wrap");
    expect(css).toContain("row-gap: 8px");
  });
});
