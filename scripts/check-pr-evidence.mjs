import { pathToFileURL } from "node:url";

const REQUIRED_FIELDS = ["Visual observation", "Test result"];

export function checkEvidence(body, options = {}) {
  const { body: text, ui } =
    body !== null && typeof body === "object" ? body : { body, ...options };
  if (!ui) return [];

  const visibleBody = String(text ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "");
  const missing = REQUIRED_FIELDS.filter(
    (field) =>
      !new RegExp(
        String.raw`^[ \t]*(?:[-*][ \t]+)?${field}:[ \t]*[^\s]`,
        "m",
      ).test(visibleBody),
  );
  return missing.length === 0
    ? []
    : [`UI PR description needs a non-empty entry for: ${missing.join(", ")}.`];
}

function main() {
  const ui = process.env.PR_UI === "true";
  const failures = checkEvidence(process.env.PR_BODY ?? "", { ui });
  if (failures.length > 0) {
    for (const failure of failures) console.error(`::error::${failure}`);
    process.exit(1);
  }
  console.log(
    ui
      ? "evidence: visual observation and test result present."
      : "evidence: non-UI PR; CI checks are the proof.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
