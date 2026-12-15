import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const headersFile = path.join(repoRoot, "public/_headers");

function headersText(): string {
  return readFileSync(headersFile, "utf8").replace(/\r\n/g, "\n");
}

const staticDirectives = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "script-src 'self' https://static.cloudflareinsights.com 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://cloudflareinsights.com",
  "object-src 'none'",
];

describe("static Content-Security-Policy", () => {
  it("stamps a strict policy on every static response", () => {
    const text = headersText();
    const globalBlock = text.slice(text.indexOf("/*"));
    expect(globalBlock).toContain("Content-Security-Policy:");
    for (const directive of staticDirectives) {
      expect(globalBlock).toContain(directive);
    }
    expect(globalBlock).toContain("https://static.cloudflareinsights.com");
    expect(globalBlock).toContain("https://cloudflareinsights.com");
  });

  it("is copied verbatim into the build output", () => {
    const builtCandidates = [
      path.join(
        repoRoot,
        ".cloudflare/output/v0/workers/default/assets/_headers",
      ),
      path.join(repoRoot, "dist/_headers"),
    ];
    const built = builtCandidates.find((file) => existsSync(file));
    if (built === undefined) {
      expect(headersText()).toContain("Content-Security-Policy:");
      return;
    }
    expect(readFileSync(built, "utf8").replace(/\r\n/g, "\n")).toBe(
      headersText(),
    );
  });
});

function headerRules(): Array<{
  pattern: string;
  ops: Array<{ detach: boolean; name: string; value: string }>;
}> {
  const rules: Array<{
    pattern: string;
    ops: Array<{ detach: boolean; name: string; value: string }>;
  }> = [];
  let current: (typeof rules)[number] | null = null;
  for (const raw of headersText().split("\n")) {
    if (raw.trim() === "" || raw.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(raw)) {
      current = { pattern: raw.trim(), ops: [] };
      rules.push(current);
      continue;
    }
    if (current === null) continue;
    const line = raw.trim();
    const detach = line.startsWith("! ");
    if (detach) {
      current.ops.push({
        detach: true,
        name: line.slice(2).trim().toLowerCase(),
        value: "",
      });
      continue;
    }
    const colon = line.indexOf(":");
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    current.ops.push({ detach, name, value });
  }
  return rules;
}

function matchesPattern(pattern: string, url: string): boolean {
  const escaped = pattern
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${escaped.join(".*")}$`).test(url);
}

function headersFor(url: string): Record<string, string> {
  const values = new Map<string, string[]>();
  for (const rule of headerRules()) {
    if (!matchesPattern(rule.pattern, url)) continue;
    for (const op of rule.ops) {
      if (op.detach) {
        values.delete(op.name);
      } else {
        values.set(op.name, [...(values.get(op.name) ?? []), op.value]);
      }
    }
  }
  return Object.fromEntries(
    [...values].map(([name, parts]) => [name, parts.join(", ")]),
  );
}

describe("static cache-control headers", () => {
  it("revalidates the SPA entry documents instead of caching them", () => {
    expect(headersFor("/")["cache-control"]).toBe("no-cache");
    expect(headersFor("/index.html")["cache-control"]).toBe("no-cache");
  });

  it("removes the dead version.json rule", () => {
    expect(headersText()).not.toContain("/version.json");
  });

  it("keeps hashed assets and font binaries immutable", () => {
    expect(headersFor("/assets/index-abc123.js")["cache-control"]).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(headersFor("/fonts/be-vietnam-pro-400.woff2")["cache-control"]).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(headersFor("/fonts/be-vietnam-pro-700.ttf")["cache-control"]).toBe(
      "public, max-age=31536000, immutable",
    );
  });

  it("revalidates the unhashed font stylesheet and brand assets", () => {
    expect(headersFor("/fonts/be-vietnam-pro.css")["cache-control"]).toBe(
      "no-cache",
    );
    expect(
      headersFor("/fonts/be-vietnam-pro.css")["cache-control"],
    ).not.toContain("immutable");
    expect(headersFor("/brand/logo-vanphat-mark.svg")["cache-control"]).toBe(
      "public, max-age=3600, must-revalidate",
    );
    expect(
      headersFor("/brand/login-factory-diagonal.webp")["cache-control"],
    ).not.toContain("immutable");
  });
});
