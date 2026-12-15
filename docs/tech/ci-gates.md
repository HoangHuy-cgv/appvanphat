# CI gates and `main` protection

Verified 2026-12-08 with `gh api repos/HoangHuy-cgv/baobivanphat-v3/rulesets/28334062`.
Re-verify with that call before promising anything about merge safety.

## Ruleset `protect-main`

- Target: `~DEFAULT_BRANCH` (follows the default branch), enforcement `active`.
- `deletion` and `non_fast_forward` are refused.
- `pull_request`: squash merges only, no required reviewers, no code-owner review.
- `required_status_checks` (non-strict, run on the PR head, not the merged tip):
  `check`, `scope`, `policy`, `evidence`, `browser_gate`. Every one must be green.
- `bypass_actors: []` — nobody bypasses, not even admins. A red gate means fix
  the PR, never force-push to `main`.

## What each gate proves

| Check          | Answers                                                                                                                    |
| :------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `scope`        | Which suites the diff needs: `browser` on app changes, `docs-only` when every path is docs/TLA/markdown.                   |
| `check`        | `node scripts/check.mjs --docs-only` for docs-only, else full `pnpm check`.                                                |
| `policy`       | Refuses a direct code push to `main` with no merged PR behind it.                                                          |
| `evidence`     | Runs `scripts/check-pr-evidence.mjs`: UI PRs need pasted screenshots; non-UI PRs pass on CI green.                         |
| `browser_gate` | Carries the browser verdict under one fixed name so a skipped matrix still reads as a pass and a failed shard still fails. |

## Scheduled and coverage gates

- `check` also runs `scripts/check-secrets.mjs`, `scripts/check-tla-freshness.mjs`, `scripts/check-doc-links.mjs`, and vitest coverage thresholds from `vitest.config.ts`.
- `scripts/check.mjs` runs `binding types` first, then the parallel batch (including `build`), and only then `unit tests`. Unit tests get `CHECK_FULL=1`, so `tests/unit/bundle-splitting.test.ts` and `tests/unit/prod-no-dev-session.test.ts` fail loudly instead of skipping when the built client assets under `.cloudflare/output/*/workers/default/assets` are missing. Standalone targeted `vitest run <other-test>` locally stays usable without a build.
- `.github/workflows/tla.yml` runs guarded TLC configs weekly, on manual dispatch, and on pull requests whose paths touch any file in `COVERED_FILES` or `MODEL_DIRS` of `scripts/check-tla-freshness.mjs` (plus the freshness script and hash files). PRs outside those paths spend no TLC minutes.
- `scripts/check-doc-links.mjs` (also in `--docs-only`) rejects broken relative `.md` links across the repo.
- Playwright `mobile-390` project runs `tests/e2e/mobile-smoke.spec.ts`.

## For agents

The merge loop (one job one PR) lives in `AGENTS.md`; this file owns only the gate list above.

- Never push to `main`, never `--no-verify`, never ask Sếp to bypass a gate.
