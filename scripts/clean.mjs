import { rmSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const targets = ["test-results", "playwright-report", ".audit/playwright"];

for (const rel of targets) {
  rmSync(path.join(root, rel), { recursive: true, force: true });
}

console.log(`clean: removed ${targets.join(", ")} (missing entries skipped)`);
