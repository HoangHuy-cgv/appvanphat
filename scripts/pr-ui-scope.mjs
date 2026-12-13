import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const TEST_PATTERN = /\.(test|spec)\.[cm]?[jt]sx?$/;
const UI_PATH_PATTERN = /^(?:src\/modules\/[^/]+\/views\/|app\/|public\/)/;
const VIEW_PATH_PATTERN = /^src\/modules\/[^/]+\/views\//;
const VIEW_MODEL_PATTERN =
  /(?:-model|\.model|\.types|\.helpers|-helpers)\.[cm]?ts$/;

export function isUiFile(file) {
  const path = String(file).trim();
  if (!path || TEST_PATTERN.test(path)) return false;
  if (!UI_PATH_PATTERN.test(path)) return false;
  if (VIEW_PATH_PATTERN.test(path) && VIEW_MODEL_PATTERN.test(path))
    return false;
  return true;
}

export function isUiChange(files) {
  return [...files].some((file) => isUiFile(file));
}

function main() {
  const args = process.argv.slice(2);
  const files =
    args.length > 0
      ? args
      : readFileSync(0, "utf8")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
  process.stdout.write(`ui=${isUiChange(files)}\n`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
