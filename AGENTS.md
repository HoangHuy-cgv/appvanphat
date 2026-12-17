# Bao Bì Vạn Phát v3

Index only. The compiler, ESLint, the architecture check, tests, and CI hold the
rules they can; this file holds the judgment they cannot and points to the rest.

## Commands

- `node scripts/wt-start.mjs <branch> [--parallel]` - worktree per job (`../worktrees/`); `pnpm pr:merge <num>` auto-cleans after merge (or run `--cleanup <branch> [--force-branch]` manually).
- `gh pr create --draft --base main --title ... --body ...` - solo-dev batch PR: push WIP to a Draft PR (CI skips heavy checks/E2E while Draft), then mark `gh pr ready` once local checks pass so full E2E runs once before `pnpm pr:merge <num>`.
- `pnpm check:fast` - local static gates (enforced by `.githooks/pre-push`); pair with targeted `vitest run <files>`. Full `pnpm check` + 4-shard E2E run once when PR is Ready for review.
- `pnpm labels` - regenerate `src/labels/labels.ts` from `docs/business/glossary.md`.
- `pnpm db:migrate` - apply `drizzle/*.sql` to the local dev database.
- `pnpm test:e2e <spec>` - one browser spec (`ALLOW_LOCAL_E2E=1` on Linux).
- `pnpm verify:flow production` - run the production payment gate journey with sample data and a disposable local database. Prints the screenshot directory on success and exits nonzero on failure.
- `node scripts/control-v3.mjs doctor` - check the dev instance before driving UI.

## Boundaries | Enforced by

| Boundary                                                                                                          | Enforced by                                    |
| :---------------------------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| Business rules only from `docs/business/`; never invent a rule in code                                            | PR review; `gen-labels.mjs --check`            |
| Behavior change updates its owner doc; `src/\|api/\|app/` move should touch `docs/business/` or `docs/BACKLOG.md` | PR review; non-blocking doc-drift notice       |
| Never weaken an assertion or skip a check                                                                         | PR review                                      |
| `.cloudflare/state` never wiped; `.cloudflare/state-e2e` disposable                                               | `control-v3.mjs`                               |
| No `.log`/images/PDF/binary in `docs/proof/` (only `.md`/`.txt`)                                                  | `check-proof-logs.mjs`                         |
| TLA+ models live in `specs/tla/`; hash bump needs green TLC transcript cited in PR                                | `check-tla-freshness.mjs`                      |
| Labels match glossary; refusal codes + shrinking untested list kept                                               | `gen-labels.mjs --check`, `check-refusals.mjs` |
| Prose stays scannable: index over restated mechanisms                                                             | PR review                                      |
| No high-confidence secrets committed                                                                              | `check-secrets.mjs`                            |
| Solo-dev batch PR: group cohesive changes into 1 Draft PR; mark Ready for review only after local verification    | `.githooks/pre-push`; `check.yml` draft skip   |

## Pointers

- Rules: `docs/business/`; open work: `docs/BACKLOG.md`; gates: `docs/tech/ci-gates.md`.
- UI journeys: `tests/e2e/` is the single source of truth (targeted specs, never the whole suite locally).
- TLA+ specs: `specs/tla/` (freshness via `check-tla-freshness.mjs`).
- Setup: `docs/tech/setup-and-organization.md`.
- Labels: `docs/tech/labels.md`; modules: `docs/tech/module-spec.md`.
- Stack/limits: `docs/tech/stack.md`; backup drill: `docs/tech/backup-restore.md`.
