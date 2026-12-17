import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const rawPkgVersion =
  pkg.devDependencies?.["@playwright/test"] ??
  pkg.dependencies?.["@playwright/test"];
const pkgMatch = rawPkgVersion?.match(/^[\^~]?(\d+\.\d+\.\d+)$/);
if (!pkgMatch) {
  console.error(
    `playwright version: could not parse @playwright/test version in package.json (${String(rawPkgVersion)})`,
  );
  process.exit(1);
}

const workflow = readFileSync(
  path.join(root, ".github/workflows/check.yml"),
  "utf8",
);
const imageMatch = workflow.match(
  /mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-/,
);
if (!imageMatch) {
  console.error(
    "playwright version: could not find mcr.microsoft.com/playwright:vX.Y.Z-... in .github/workflows/check.yml",
  );
  process.exit(1);
}

if (pkgMatch[1] !== imageMatch[1]) {
  console.error(
    `playwright version mismatch: package.json has @playwright/test@${pkgMatch[1]} but .github/workflows/check.yml uses mcr.microsoft.com/playwright:v${imageMatch[1]}`,
  );
  process.exit(1);
}

console.log(`playwright version ok: ${pkgMatch[1]}`);
