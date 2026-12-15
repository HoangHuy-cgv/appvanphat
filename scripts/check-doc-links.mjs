import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Relative markdown links must resolve to a file on disk. External URLs,
// anchors, and non-markdown assets stay out of scope.
// Run: node scripts/check-doc-links.mjs [repo-root].

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".cloudflare",
  ".audit",
  "coverage",
  "dist",
  "playwright-report",
  "test-results",
]);

export function collectMarkdownFiles(rootDir) {
  const found = [];
  function walk(dir, relDir) {
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry)) continue;
      const full = path.join(dir, entry);
      const rel = relDir ? `${relDir}/${entry}` : entry;
      if (statSync(full).isDirectory()) walk(full, rel);
      else if (entry.toLowerCase().endsWith(".md")) found.push(rel);
    }
  }
  walk(rootDir, "");
  return found.sort();
}

function extractLinkTargets(text) {
  const targets = [];
  const inline = /\]\(\s*(<[^>]+>|[^)\s]+)/g;
  for (const match of text.matchAll(inline)) targets.push(match[1]);
  const reference = /^\s*\[[^\]]+\]:\s*(<[^>]+>|\S+)/gm;
  for (const match of text.matchAll(reference)) targets.push(match[1]);
  return targets;
}

export function checkDocLinks(rootDir) {
  const failures = [];
  for (const rel of collectMarkdownFiles(rootDir)) {
    const abs = path.join(rootDir, rel);
    const text = readFileSync(abs, "utf8");
    for (const raw of extractLinkTargets(text)) {
      const target = raw.trim().replace(/^<|>$/g, "");
      if (!target || target.startsWith("#")) continue;
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) {
        continue;
      }
      const withoutFragment = target.split(/[?#]/)[0];
      if (!withoutFragment.toLowerCase().endsWith(".md")) continue;
      let decoded = withoutFragment;
      try {
        decoded = decodeURIComponent(withoutFragment);
      } catch {
        // Keep the raw target so the failure names what the file wrote.
      }
      const resolved = path.resolve(path.dirname(abs), decoded);
      if (!existsSync(resolved)) {
        failures.push(`${rel}: broken relative markdown link "${target}"`);
      }
    }
  }
  return failures;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const rootArg =
    process.argv[2] && !process.argv[2].startsWith("--")
      ? process.argv[2]
      : undefined;
  const root = path.resolve(rootArg ?? path.join(import.meta.dirname, ".."));
  const failures = checkDocLinks(root);
  if (failures.length > 0) {
    console.error(
      `doc-links: ${failures.length} broken relative markdown link(s)`,
    );
    for (const failure of failures) console.error(`  ${failure}`);
    process.exit(1);
  }
  const count = collectMarkdownFiles(root).length;
  console.log(`doc-links: ${count} markdown files checked, all links resolve`);
}
