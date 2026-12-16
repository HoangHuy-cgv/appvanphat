import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");

// High-confidence secret shapes only. Placeholder/test fixtures are skipped
// by path so a fake seed password in a spec cannot pose as a leak.
const PATTERNS = [
  {
    name: "private-key",
    re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  },
  { name: "aws-access-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "github-token", re: /\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]{20,}\b/ },
  {
    name: "cloudflare-token-shape",
    re: /\b[A-Za-z0-9_-]{37,}\b(?=.*(?:api[_-]?token|bearer))/i,
  },
  { name: "committed-dev-vars", re: null },
];
const SKIP = /(^|\/)(tests\/e2e\/|tests\/unit\/|docs\/proof\/)/;
const TEXT = /\.(?:ts|tsx|js|mjs|json|md|yml|yaml|toml|sh|sql|html|css)$/;

export function trackedFiles(cwd = root) {
  return execFileSync("git", ["ls-files"], { cwd, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

export function scan(
  files,
  read = (f) => readFileSync(path.join(root, f), "utf8"),
) {
  const hits = [];
  for (const file of files) {
    if (file === ".dev.vars" || file.endsWith("/.dev.vars")) {
      hits.push(`${file}: committed-dev-vars`);
      continue;
    }
    if (SKIP.test(file) || !TEXT.test(file)) continue;
    let text;
    try {
      text = read(file);
    } catch {
      continue;
    }
    for (const p of PATTERNS) {
      if (p.re && p.re.test(text)) hits.push(`${file}: ${p.name}`);
    }
  }
  return hits;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const hits = scan(trackedFiles());
  if (hits.length) {
    console.error(hits.join("\n"));
    process.exit(1);
  }
  console.log("secret scan: no high-confidence secrets in tracked files");
}
