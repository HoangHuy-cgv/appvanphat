// Evidence gate: non-UI PRs pass on CI green; UI PRs need pasted screenshots.
import { pathToFileURL } from "node:url";

export const DEFAULT_REPO = "HoangHuy-cgv/baobivanphat-v3";

const ATTACHMENT_PATTERN =
  /https:\/\/github\.com\/user-attachments\/(?:assets|files)\/[^\s)"'`<>]+|https:\/\/(?:private-)?user-images\.githubusercontent\.com\/[^\s)"'`<>]+/;

function resolveArgs(body, options) {
  if (body !== null && typeof body === "object" && "body" in body) {
    const opts = body;
    return {
      text: String(opts.body ?? ""),
      ui: opts.ui ?? false,
      repo: opts.repo ?? opts.expectedRepo ?? DEFAULT_REPO,
    };
  }
  return {
    text: String(body ?? ""),
    ui: options.ui ?? false,
    repo:
      options.repo ??
      options.expectedRepo ??
      process.env.GITHUB_REPOSITORY ??
      DEFAULT_REPO,
  };
}

export function checkEvidence(body, options = {}) {
  const { text, ui } = resolveArgs(body, options);
  if (!ui) return [];
  if (ATTACHMENT_PATTERN.test(text)) return [];
  return [
    "UI change needs proof: paste before/after screenshots into the PR description via GitHub (github.com/user-attachments/...). A CI run URL is not screenshot proof.",
  ];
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
      ? "evidence: UI screenshots present."
      : "evidence: non-UI PR; CI checks are the proof.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
