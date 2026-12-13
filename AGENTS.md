# Bao Bì Vạn Phát v3

Index only. The compiler, ESLint, the architecture check, the tests and CI hold the
rules they can; this file holds the judgment they cannot, and points to the rest.

## Commands

- `node scripts/wt-start.mjs <branch> [--parallel]` - worktree per job; `--cleanup <branch>` after merge.
- `node scripts/pr-open.mjs --title ... --type ... --done-check ... --evidence ...` - validates evidence via `check-pr-evidence.mjs`.
- `pnpm check:fast` - local static gates; pair with targeted `vitest run <files>`. Full `pnpm check` + 4-shard E2E stay on CI.
- `pnpm labels` - regenerate `src/labels/labels.ts` from `docs/business/glossary.md`.
- `pnpm db:migrate` - apply `drizzle/*.sql` to the local dev database.
- `pnpm test:e2e <spec>` - one browser spec (`ALLOW_LOCAL_E2E=1` on Linux).
- `node scripts/control-v3.mjs doctor` - check the dev instance before driving UI.

## Boundaries | Enforced by

| Boundary                                                                                                                                        | Enforced by                                                                      |
| :---------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------- |
| Business rules only from `docs/business/`; never invent a rule in code                                                                          | PR review; `gen-labels.mjs --check`                                              |
| Behavior change updates its owner doc; `src/\|api/\|app/` move needs `docs/business/` or `docs/BACKLOG.md` touch or `- No-doc:` line            | `check-pr-evidence.mjs` (`checkDocTouch`)                                        |
| Never weaken an assertion or skip a check                                                                                                       | `pnpm lint`, `check-architecture.mjs`                                            |
| `.cloudflare/state` never wiped; `.cloudflare/state-e2e` disposable                                                                             | `control-v3.mjs`                                                                 |
| No `.log`/images/PDF/binary in `docs/proof/` (only `.md`/`.txt`); paste screenshots via `user-attachments` or same-repo artifact URL + head SHA | `check-proof-logs.mjs`                                                           |
| TLA+ models live in `specs/tla/`; hash bump needs green TLC transcript cited in PR                                                              | `check-tla-freshness.mjs`                                                        |
| Labels match glossary; refusal codes + shrinking untested list kept                                                                             | `gen-labels.mjs --check`, `check-refusals.mjs`                                   |
| No `any`/`useEffect`/v1 imports; module boundaries; suppression reasons + `until` expiry                                                        | `pnpm lint` (incl. `local/no-unjustified-suppression`), `check-architecture.mjs` |
| Prose stays scannable: index over restated mechanisms                                                                                           | PR review                                                                        |
| No high-confidence secrets committed                                                                                                            | `check-secrets.mjs`                                                              |
| One job, one PR                                                                                                                                 | PR review; `ci-scope.mjs` narrows CI only                                        |
| `.audit/` is local temp only, never the sole PR evidence; evidence needs a tracked target or same-repo run URL + SHA                            | `check-pr-evidence.mjs` (via `pr-open.mjs`)                                      |

## Pointers

- Rules: `docs/business/`; open work: `docs/BACKLOG.md`; gates: `docs/tech/ci-gates.md`.
- UI journeys: `tests/e2e/` is the single source of truth (targeted specs, never the whole suite locally).
- TLA+ specs: `specs/tla/` (freshness via `check-tla-freshness.mjs`).
- Setup: `docs/tech/setup-and-organization.md`.
- Labels: `docs/tech/labels.md`; modules: `docs/tech/module-spec.md`.
- Stack/limits: `docs/tech/stack.md`; backup drill: `docs/tech/backup-restore.md`.
