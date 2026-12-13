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

const clientAssetsDir = path.join(
  root,
  ".cloudflare/output/v0/workers/default/assets",
);

describe("production skips POST /api/dev/session", () => {
  it("keeps the main.tsx browser entry free of /api/dev/session", () => {
    expectNoDevSessionCall("app/main.tsx");
  });

  it("keeps shellLoader free of a bare /api/dev/session retry", () => {
    expectNoDevSessionCall("src/modules/access/views/ShellLayout.tsx");
  });

  describe.runIf(existsSync(clientAssetsDir))(
    "production client bundle",
    () => {
      it("contains no /api/dev/session call", () => {
        const files = listJsFiles(clientAssetsDir);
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
