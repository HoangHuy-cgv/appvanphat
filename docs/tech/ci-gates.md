# CI gates and `main` protection

Verified 2026-12-16 using GitHub's repository, ruleset, branch rules, and
Dependabot APIs.

## Active GitHub ruleset `protect-main`

`HoangHuy-cgv/appvanphat` is public. The active
[`protect-main` ruleset](https://github.com/HoangHuy-cgv/appvanphat/rules/28334062)
targets `~DEFAULT_BRANCH`, currently `main`.

- GitHub blocks branch deletion and non-fast-forward updates.
- A pull request and squash merge are required. The required approval count is
  zero, and code-owner review is optional.
- GitHub requires `scope`, `check`, and `browser_gate`. The ruleset uses
  non-strict checks, so it does not require the branch to be up to date with
  `main` before merging.
- The ruleset has no bypass actors.

## Local and script guardrails

- `.githooks/pre-push` blocks direct updates to `main` by default.
  `scripts/wt-start.mjs` configures `core.hooksPath` for the repository.
- Use `pnpm pr:merge <num>` for ready PRs into `main`, or add `--dry-run` to
  verify without merging. `scripts/safe-merge.mjs` checks the latest matching
  pull request workflow run for the current head. It requires successful
  `scope`, `check`, and `browser_gate` jobs, all four browser shards when
  the matrix runs, and a successful `tla` job for changes in its path scope.
  That scope covers the files and model directories listed in
  `check-tla-freshness.mjs`, the freshness script, and both hash files.
- Missing, pending, or failed required runs or jobs block the helper. It accepts
  skips for the optional `browser`, `policy`, and `warm-pnpm` jobs and binds
  the squash merge to the verified SHA with `gh pr merge --match-head-commit`.

## What each required GitHub check proves

| Check          | What it verifies                                                                                                                            |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| `scope`        | Classifies the diff for browser and docs-only verification.                                                                                 |
| `check`        | Runs `node scripts/check.mjs --docs-only` for docs-only PRs and `pnpm check` for other ready PRs.                                           |
| `browser_gate` | Aggregates the browser result under one check name. It passes when the suite succeeds or is skipped by scope, and fails when a shard fails. |

## Dependency security status

Dependabot alerts are enabled, and the alerts API is accessible. Automatic
Dependabot security update PRs are disabled. Review alerts in the repository's
Security tab. The required status checks listed above do not include a
dependency-security verdict.

## Scheduled and coverage gates

- Full and fast checks run `pnpm lint`, which includes every `scripts/**/*.mjs` file. The docs-only suite keeps the script syntax check.
- ESLint's `local/no-test-skip` rule rejects `.skip`, `.only`, `.fixme`, and `.todo` on Vitest and Playwright test APIs. Full and fast checks both run this rule.
- The refusal check looks for positive assertions in registered Vitest or Playwright tests. Assert the exact code from an application result, or the corresponding glossary message on the rendered UI. The refusal check reads test structure. The Vitest and Playwright jobs execute those assertions.
- `check` also runs `scripts/check-secrets.mjs`, `scripts/check-tla-freshness.mjs`, `scripts/check-doc-links.mjs`, and vitest coverage thresholds from `vitest.config.ts`.
- `scripts/check.mjs` runs `binding types` first, then the parallel batch (including `build`), and only then `unit tests`. Unit tests get `CHECK_FULL=1`, so `tests/unit/bundle-splitting.test.ts` and `tests/unit/prod-no-dev-session.test.ts` fail loudly instead of skipping when the built client assets under `.cloudflare/output/*/workers/default/assets` are missing. Standalone targeted `vitest run <other-test>` locally stays usable without a build.
- `.github/workflows/tla.yml` runs guarded TLC configs weekly, on manual dispatch, and on ready pull requests whose paths touch any file in `COVERED_FILES` or `MODEL_DIRS` of `scripts/check-tla-freshness.mjs` (plus the freshness script and hash files). PRs outside those paths spend no TLC minutes.
- `scripts/check-doc-links.mjs` (also in `--docs-only`) rejects broken relative `.md` links across the repo.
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
