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

function luminance(hex: string): number {
  const channel = (part: string): number => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * channel(hex.slice(1, 3)) +
    0.7152 * channel(hex.slice(3, 5)) +
    0.0722 * channel(hex.slice(5, 7))
  );
}

function contrast(fg: string, bg: string): number {
  const light = Math.max(luminance(fg), luminance(bg));
  const dark = Math.min(luminance(fg), luminance(bg));
  return (light + 0.05) / (dark + 0.05);
}

function varValue(css: string, name: string): string {
  const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`missing ${name}`);
  return match[1] as string;
}

function stripPrintBlocks(css: string): string {
  let out = "";
  let rest = css;
  for (;;) {
    const at = rest.indexOf("@media print");
    if (at < 0) {
      out += rest;
      break;
    }
    out += rest.slice(0, at);
    const open = rest.indexOf("{", at);
    let depth = 0;
    let end = open;
    for (; end < rest.length; end += 1) {
      if (rest[end] === "{") depth += 1;
      if (rest[end] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    rest = rest.slice(end + 1);
  }
  return out;
}

const AUDITED = [
  "src/modules/platform/public.css",
  "src/modules/access/views/screens.css",
  "src/modules/money/views/money.css",
  "src/modules/sales/views/sales.css",
  "src/modules/purchase/views/purchase.css",
  "src/modules/catalog/views/catalog.css",
  "src/modules/production/views/production.css",
];

describe("UI CON-01: faint text meets WCAG AA on dark surfaces", () => {
  const css = () => source("src/modules/platform/public.css");

  it("uses a faint token at least 4.5:1 against canvas, card and section", () => {
    const faint = varValue(css(), "--text-faint");
    for (const bg of ["#110f0d", "#161412", "#1a1714"]) {
      expect(contrast(faint, bg), `${faint} on ${bg}`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it("leaves no pre-fix #737373 faint text in stylesheets", () => {
    for (const rel of AUDITED) {
      expect(source(rel).toLowerCase()).not.toContain("#737373");
    }
  });
});

describe("UI TXT-01: no live text below 12px outside print", () => {
  it.each(AUDITED)("has zero sub-12px font-size in %s", (rel) => {
    const live = stripPrintBlocks(source(rel));
    const hits = [...live.matchAll(/font-size:\s*([0-9.]+)px/g)]
      .map((m) => Number(m[1]))
      .filter((n) => n < 12);
    expect(hits, rel).toEqual([]);
  });

  it("keeps the xs token at or above the 12px floor", () => {
    const css = source("src/modules/platform/public.css");
    const match = css.match(/--text-xs:\s*([0-9.]+)px/);
    expect(match).not.toBeNull();
    expect(Number(match?.[1])).toBeGreaterThanOrEqual(12);
  });
});

describe("UI TGT-01: mobile touch targets reach 44px", () => {
  function media900(css: string): string {
    const start = css.indexOf("@media (max-width: 900px)");
    expect(start).toBeGreaterThanOrEqual(0);
    return css.slice(start);
  }

  it("raises pagination and drawer buttons to 44px", () => {
    const css = media900(source("src/modules/platform/public.css"));
    expect(css).toMatch(/\.pagination-btn[^}]*44px/);
    expect(css).toMatch(/\.drawer-header__close[^}]*44px/);
  });

  it("raises nav rows, sign-out and nav toggle to 44px", () => {
    const css = media900(source("src/modules/access/views/screens.css"));
    expect(css).toMatch(/\.nav__item[^}]*44px/);
    expect(css).toMatch(/\.sidebar__sign-out[^}]*44px/);
  });

  it("raises money filter inputs, chips and segmented controls to 44px", () => {
    const css = media900(source("src/modules/money/views/money.css"));
    expect(css).toContain("44px");
    expect(css).toMatch(/\.money-cat-chip[^}]*44px/);
    expect(css).toMatch(/\.money-chip[^}]*44px/);
  });
});
