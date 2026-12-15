import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");

function readSource(relative: string): string {
  return readFileSync(path.join(root, relative), "utf8");
}

const featureModules = [
  "catalog",
  "inventory",
  "money",
  "production",
  "purchase",
  "sales",
];

function findClientAssetsDir(): string | null {
  const outputRoot = path.join(root, ".cloudflare/output");
  if (!existsSync(outputRoot)) return null;
  for (const version of readdirSync(outputRoot).sort().reverse()) {
    const candidate = path.join(outputRoot, version, "workers/default/assets");
    if (existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  return null;
}

const clientAssetsDir = findClientAssetsDir();
const builtAssetsRequired =
  Boolean(process.env.CI) || process.env.CHECK_FULL === "1";
const hasBuiltAssets = clientAssetsDir !== null;

function requireClientAssetsDir(): string {
  if (clientAssetsDir !== null) return clientAssetsDir;
  throw new Error(
    "missing built client assets under .cloudflare/output/*/workers/default/assets; run pnpm build before unit tests",
  );
}

function listJsFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...listJsFiles(full));
    else if (full.endsWith(".js")) found.push(full);
  }
  return found;
}

function findEntryChunk(): string {
  const assetsDir = requireClientAssetsDir();
  const html = readFileSync(path.join(assetsDir, "index.html"), "utf8");
  const match = html.match(/<script[^>]*\bsrc="([^"]+\.js)"/);
  expect(
    match,
    "index.html should reference the client entry chunk",
  ).not.toBeNull();
  const src = match?.[1] ?? "";
  expect(
    src.endsWith(".js"),
    "index.html should reference the client entry chunk",
  ).toBe(true);
  const referenced = path.join(assetsDir, src.replace(/^\//, ""));
  expect(existsSync(referenced), `entry chunk ${src} should exist`).toBe(true);
  return referenced;
}

describe("route-level code splitting", () => {
  it("discovers module entries through a non-eager import.meta.glob", () => {
    const source = readSource("app/main.tsx");
    expect(source).toContain("import.meta.glob");
    expect(
      source,
      "entries must stay lazy so views split into their own chunks",
    ).not.toContain("eager: true");
  });

  it("keeps a HydrateFallback on the shell route for lazy descendants", () => {
    expect(readSource("app/main.tsx")).toContain("HydrateFallback");
  });

  it("keeps the shell contract on the access entry", () => {
    const source = readSource("src/modules/access/entry.tsx");
    expect(source).toContain("shell");
    expect(source).toContain("publicRoutes");
  });

  it.each(featureModules)("loads the %s screen through route lazy()", (mod) => {
    const source = readSource(`src/modules/${mod}/entry.tsx`);
    expect(source, `${mod}/entry.tsx should define lazy routes`).toContain(
      "lazy:",
    );
    expect(
      source.match(/^\s*import\s[^;]*from\s*["']\.\/views\//m),
      `${mod}/entry.tsx should not bundle views eagerly`,
    ).toBeNull();
  });

  describe.skipIf(!hasBuiltAssets && !builtAssetsRequired)(
    "production client bundle",
    () => {
      it("requires built client assets in CI and full checks", () => {
        expect(
          clientAssetsDir,
          "missing built client assets under .cloudflare/output/*/workers/default/assets; run pnpm build before unit tests",
        ).not.toBeNull();
      });

      it("emits one small entry chunk plus separate lazy screen chunks", () => {
        const files = listJsFiles(
          path.join(requireClientAssetsDir(), "assets"),
        );
        expect(
          files.length,
          "expected split client chunks",
        ).toBeGreaterThanOrEqual(12);
        for (const name of [
          "CatalogPage",
          "InventoryPage",
          "MoneyPage",
          "BlowingPage",
          "ProductionPage",
          "PurchasePage",
          "SalesPage",
        ]) {
          expect(
            files.some((file) => path.basename(file).startsWith(name)),
            `expected a lazy chunk for ${name}`,
          ).toBe(true);
        }
      });

      it("keeps the entry chunk below the regression ceiling", () => {
        const entry = findEntryChunk();
        const raw = statSync(entry).size;
        const gzip = gzipSync(readFileSync(entry)).length;
        expect(
          raw,
          "entry chunk should stay split (was ~793 KB monolithic)",
        ).toBeLessThan(300 * 1024);
        expect(
          gzip,
          "entry chunk gzip should stay split (was ~205 KB monolithic)",
        ).toBeLessThan(100 * 1024);
      });
    },
  );
});
