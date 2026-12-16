import { readdirSync, readFileSync, statSync } from "node:fs";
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

function viewFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      viewFiles(full, out);
    } else if (entry.endsWith(".tsx") && !entry.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

describe("UI TBL-01: scoped column headers on data tables", () => {
  it("emits zero bare th elements across module views", () => {
    const bare: string[] = [];
    let scoped = 0;
    for (const file of viewFiles(path.join(repoRoot, "src", "modules"))) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/<th(?=[\s>])/g)) {
        const tag = text.slice(match.index, text.indexOf(">", match.index) + 1);
        if (tag.includes("scope=")) scoped += 1;
        else bare.push(`${path.relative(repoRoot, file)}: ${tag}`);
      }
    }
    expect(bare).toEqual([]);
    expect(scoped).toBeGreaterThan(100);
  });

  it("gives every catalog table an accessible label", () => {
    for (const [rel, label] of [
      ["src/modules/catalog/views/partner/Table.tsx", "Danh sách đối tác"],
      ["src/modules/catalog/views/material/Table.tsx", "Danh sách vật tư"],
      ["src/modules/catalog/views/product/Table.tsx", "Danh sách sản phẩm"],
      ["src/modules/catalog/views/print-tool/Table.tsx", "Danh sách trục in"],
    ] as const) {
      expect(source(rel)).toContain(`label="${label}"`);
    }
  });

  it("renders the label as aria-label on the table element", () => {
    const tsx = source("src/modules/platform/views/CatalogTable.tsx");
    expect(tsx).toContain("label?: string");
    expect(tsx).toContain("aria-label={label}");
    expect(tsx).toContain("<table");
  });
});

describe("UI SKIP-01: skip-to-content link in shell layout", () => {
  const shell = () => source("src/modules/access/views/ShellLayout.tsx");

  it("renders the skip link as the first focusable element targeting main", () => {
    const tsx = shell();
    const linkAt = tsx.indexOf('href="#main-content"');
    expect(linkAt).toBeGreaterThanOrEqual(0);
    expect(tsx).toContain("Bỏ qua tới nội dung");
    expect(tsx.indexOf('className="skip-link"')).toBeLessThan(
      tsx.indexOf('className="shell__topbar"'),
    );
    expect(tsx).toContain('id="main-content"');
    expect(tsx).toContain("tabIndex={-1}");
    expect(tsx.indexOf('href="#main-content"')).toBeLessThan(
      tsx.indexOf('id="main-content"'),
    );
  });

  it("keeps the skip link visually hidden until focused", () => {
    const css = source("src/modules/access/views/screens.css");
    expect(css).toContain(".skip-link");
    expect(css).toMatch(/\.skip-link:focus,\s*\.skip-link:focus-visible/);
    expect(css).toContain("translateY(-300%)");
    expect(css).toMatch(/\.skip-link:focus[\s\S]*?transform: none/);
  });
});

describe("UI META-01: index.html metadata", () => {
  const html = () => source("index.html");

  it("adds description and theme-color matching the dark canvas", () => {
    expect(html()).toContain('name="description"');
    expect(html()).toMatch(/<meta\s+name="description"\s+content="[^"]{20,}"/s);
    expect(html()).toContain('name="theme-color" content="#110f0d"');
  });

  it("keeps lang, title, favicon and font preload intact", () => {
    expect(html()).toContain('<html lang="vi">');
    expect(html()).toContain("<title>Vạn Phát v3</title>");
    expect(html()).toContain('rel="icon" href="/favicon.svg"');
    expect(html()).toContain("/fonts/be-vietnam-pro.css");
  });
});
