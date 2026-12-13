// Evidence gate: non-UI PRs pass on CI green; UI PRs need pasted screenshots.
import { pathToFileURL } from "node:url";

export const DEFAULT_REPO = "HoangHuy-cgv/baobivanphat-v3";

const ATTACHMENT_PATTERN =
  /https:\/\/github\.com\/user-attachments\/(?:assets|files)\/[^\s)"'`<>]+|https:\/\/(?:private-)?user-images\.githubusercontent\.com\/[^\s)"'`<>]+/;

const URL_PATTERN = /https?:\/\/[^\s)"'`<>]+/g;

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
  const { text, ui, repo } = resolveArgs(body, options);
  if (!ui) return [];
  if (ATTACHMENT_PATTERN.test(text)) return [];
  const prefix = `https://github.com/${String(repo).toLowerCase()}/actions/runs/`;
  const urls = text.match(URL_PATTERN) ?? [];
  if (urls.some((url) => url.toLowerCase().startsWith(prefix))) return [];
  return [
    "UI change needs proof: paste before/after screenshots into the PR description via GitHub (github.com/user-attachments/...) or link a same-repo Actions run (github.com/HoangHuy-cgv/baobivanphat-v3/actions/runs/...). CI green alone is not UI proof.",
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
