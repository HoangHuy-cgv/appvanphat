import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const RUNTIME_PATH_PATTERN = /^(?:src|api|app)\//;
const DOC_PATH_PATTERN = /^(?:docs\/business\/|docs\/BACKLOG\.md$)/;

export function isDocDrift(files) {
  const changed = [...files].map((file) => String(file).trim()).filter(Boolean);
  const touchesRuntime = changed.some((file) =>
    RUNTIME_PATH_PATTERN.test(file),
  );
  if (!touchesRuntime) return false;
  return !changed.some((file) => DOC_PATH_PATTERN.test(file));
}

export function docDriftNotice(files) {
  if (!isDocDrift(files)) return "";
  const message =
    "This PR changes src/, api/, or app/ without touching docs/business/ or docs/BACKLOG.md. Confirm the owning doc is still accurate.";
  return `::notice title=Doc drift::${message}`;
}

function readChangedFiles(argv) {
  if (argv.length > 0) return argv;
  return readFileSync(0, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function main() {
  try {
    const notice = docDriftNotice(readChangedFiles(process.argv.slice(2)));
    if (notice) console.log(notice);
  } catch (error) {
    console.log(
      `::notice title=Doc drift::Could not inspect changed files: ${error}`,
    );
  }
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
