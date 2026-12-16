import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");

function readSource(relative: string): string {
  return readFileSync(path.join(root, relative), "utf8");
}

function expectNoDevSessionCall(relative: string): void {
  expect(
    readSource(relative),
    `${relative} must not call /api/dev/session from browser code`,
  ).not.toContain("/api/dev/session");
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

describe("production skips POST /api/dev/session", () => {
  it("keeps the main.tsx browser entry free of /api/dev/session", () => {
    expectNoDevSessionCall("app/main.tsx");
  });

  it("keeps shellLoader free of a bare /api/dev/session retry", () => {
    expectNoDevSessionCall("src/modules/access/views/ShellLayout.tsx");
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

      it("contains no /api/dev/session call", () => {
        const files = listJsFiles(requireClientAssetsDir());
        expect(files.length, "expected built client js assets").toBeGreaterThan(
          0,
        );
        for (const file of files) {
          expect(
            readFileSync(file, "utf8"),
            path.relative(root, file),
          ).not.toContain("/api/dev/session");
        }
      });
    },
  );
});
