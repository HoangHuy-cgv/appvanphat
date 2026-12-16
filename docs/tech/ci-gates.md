# CI gates and `main` protection

Verified 2026-12-15 with `gh repo view HoangHuy-cgv/baobivanphat-v3 --json visibility,isPrivate`
and `gh api repos/HoangHuy-cgv/baobivanphat-v3/rulesets/28334062`. Re-verify with
those calls before promising anything about merge safety.

## Ruleset `protect-main` (spec; inactive while private on GitHub Free)

`HoangHuy-cgv/baobivanphat-v3` is `private` on GitHub Free. The ruleset API returns
HTTP 403 ("Upgrade to GitHub Pro or make this repository public to enable this
feature."), so `protect-main` is not enforced server-side today. It becomes
active only if the repo goes public or the account moves to GitHub Pro.

- Target: `~DEFAULT_BRANCH` (follows the default branch), enforcement `active`.
- `deletion` and `non_fast_forward` are refused.
- `pull_request`: squash merges only, no required reviewers, no code-owner review.
- `required_status_checks` (non-strict, run on the PR head, not the merged tip):
  `check`, `scope`, `policy`, `evidence`, `browser_gate`. Every one must be green.
- `bypass_actors: []` — nobody bypasses, not even admins. A red gate means fix
  the PR, never force-push to `main`.

## Local and script guardrails (active at $0/mo)

- `.githooks/pre-push` blocks direct pushes and deletions on `refs/heads/main`
  with a message to open a PR. Override only with `ALLOW_MAIN_PUSH=1`.
- `scripts/wt-start.mjs` runs `git config core.hooksPath .githooks` idempotently
  for every worktree, so the tracked hook is enabled without per-clone setup.
- Use `pnpm pr:merge <num>` for PRs into `main`. Add `--dry-run` to verify
  without merging. The helper requires `scope`, `check`, `browser_gate`, and
  `evidence` from the current head's PR workflow runs, plus `tla` for changes in
  its path scope. `browser_gate` carries the verdict for the scoped matrix.
  Missing required jobs or runs, pending work, and failed runs block the merge.
  The helper uses `gh pr merge --match-head-commit <sha>` to bind the squash merge
  to the verified commit. This guard applies when operators use the helper.
- The CI `policy` gate still refuses a direct code push to `main` with no merged
  PR behind it. The spec above stays the target once server-side rules work.

## What each gate proves

| Check          | Answers                                                                                                                                                      |
| :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scope`        | Which suites the diff needs: `browser` on app changes, `docs-only` when every path is docs/TLA/markdown.                                                     |
| `check`        | `node scripts/check.mjs --docs-only` for docs-only, else full `pnpm check`.                                                                                  |
| `policy`       | Refuses a direct code push to `main` with no merged PR behind it.                                                                                            |
| `evidence`     | Runs `scripts/check-pr-evidence.mjs`: UI PRs require concrete observations, test results, and two verifiable screenshots. Description edits rerun this gate. |
| `browser_gate` | Carries the browser verdict under one fixed name so a skipped matrix still reads as a pass and a failed shard still fails.                                   |

## UI evidence

- Review comparable before/after screenshots locally and share them via MausBot. Fill in `Visual observation:` with what you saw and `Test result:` with what ran and its outcome. Write each entry on one line.
- In `Before screenshot:` and `After screenshot:`, paste plain same-repository GitHub blob links with full commit SHAs. Keep the files on an evidence branch outside the product PR, using distinct PNG/JPEG paths with simple names and keeping each file at or below 1 MB.
- CI uses its read-only repository token to check each file through the GitHub Contents API. It requires the PNG/JPEG file signature. It fails closed on missing files, API errors, or invalid descriptions. The text check is heuristic. Reviewers still verify the screenshots depict the claimed states and the test actually ran.
- For PRs outside UI scope, the regular CI jobs provide verification.

## Dependency security status

Dependabot Alerts are disabled for this repository (GitHub API returned HTTP 403 on 2026-12-16). The current GitHub checks provide no dependency-security verdict for CI to require. That gate remains unavailable until a repository service publishes a trusted pass/fail status.

## Scheduled and coverage gates

- Full and fast checks run `pnpm lint`, which includes every `scripts/**/*.mjs` file. The docs-only suite keeps the script syntax check.
- The refusal check looks for positive assertions in registered Vitest or Playwright tests. Assert the exact code from an application result, or the corresponding glossary message on the rendered UI. The refusal check reads test structure. The Vitest and Playwright jobs execute those assertions.
- `check` also runs `scripts/check-secrets.mjs`, `scripts/check-tla-freshness.mjs`, `scripts/check-doc-links.mjs`, and vitest coverage thresholds from `vitest.config.ts`.
- `scripts/check.mjs` runs `binding types` first, then the parallel batch (including `build`), and only then `unit tests`. Unit tests get `CHECK_FULL=1`, so `tests/unit/bundle-splitting.test.ts` and `tests/unit/prod-no-dev-session.test.ts` fail loudly instead of skipping when the built client assets under `.cloudflare/output/*/workers/default/assets` are missing. Standalone targeted `vitest run <other-test>` locally stays usable without a build.
- `.github/workflows/tla.yml` runs guarded TLC configs weekly, on manual dispatch, and on pull requests whose paths touch any file in `COVERED_FILES` or `MODEL_DIRS` of `scripts/check-tla-freshness.mjs` (plus the freshness script and hash files). PRs outside those paths spend no TLC minutes.
- `scripts/check-doc-links.mjs` (also in `--docs-only`) rejects broken relative `.md` links across the repo.
- `.github/workflows/evidence.yml` runs `scripts/check-doc-drift-notice.mjs`: a non-blocking `::notice::` (always exit 0) when a PR touches `src/`, `api/`, or `app/` without touching `docs/business/` or `docs/BACKLOG.md`.
- `scripts/check-architecture.mjs` enforces a non-increasing ceiling on non-`const` `as <Type>` casts in production TS/TSX files (`src/`, `api/`, `app/`, excluding tests). Remove an existing cast rather than raising the ceiling.
- Playwright `mobile-390` project runs `tests/e2e/mobile-smoke.spec.ts`.

## Quarterly rule ablation

Once a quarter, prune rules that checks already enforce:

- [ ] For each `AGENTS.md` row, name its enforcement; delete wording a strict ESLint rule, `check-architecture.mjs`, or a test already fails without.
- [ ] For each prose-only rule with no recent violation, either encode it as a cheap check or drop it.
- [ ] Keep `AGENTS.md` an index of judgment rules only, at or below 40 lines.

## For agents

The merge loop (one job one PR) lives in `AGENTS.md`; this file owns only the gate list above.

- Never push to `main`, never `--no-verify`, never ask Sếp to bypass a gate.
