# Setup and organization — Lauren Tan mindset, adapted for a 5–10 user ERP

This file owns how this repo is organized and set up. It supersedes older setup notes where they conflict. Business rules still live in `docs/business/`; this file owns structure and proof only.

## The seven criteria (brief constraints, applied)

1. **Model the domain first.** Pure types and state machines in `src/modules/<name>/model/`; I/O in `service/`; thin `views/`. Ordinary CRUD stays plain code.
2. **Formal methods only for hard paths.** TLA+/TLC guards cash-voucher and order→production→delivery lifecycles (concurrency, cancel, ledger). Not used for ordinary CRUD.
3. **Targeted E2E is the source of truth for UI journeys.** `tests/e2e/` owns one spec per flow; CI runs the suite on app-code changes, and a behavior PR runs the affected spec locally before pushing. No duplicate user-POV map is kept in docs.
4. **Runtime safety = pre-merge proof.** A change is safe when its targeted unit tests, E2E spec, and (for UI) desktop + 390px mobile screenshots pass before merge. No production-ops theatre.
5. **Agent judgment stays prose-minimal.** `AGENTS.md` keeps only high-judgment rules a check cannot hold; everything else is a script, lint, or test that fails the build.
6. **Modules are the boundary.** Cross-module imports only via `public.ts`/`public.css`; the architecture check enforces the DAG. ERPNext/Odoo are vocabulary references only, copied minimally.
7. **One owner per fact.** Glossaries own labels, `docs/business/` owns rules, `docs/BACKLOG.md` owns open work. Delete a duplicate; never restate it.

## Setup (fresh machine)

```bash
pnpm install --frozen-lockfile
pnpm exec playwright install chromium   # once, ~150 MB, never committed
cp .dev.vars.example .dev.vars          # fill BETTER_AUTH_SECRET + DEV_SEED_KEY locally; never commit it
pnpm db:migrate
pnpm check:fast                         # static gates locally; full `pnpm check` in CI
```

- Node 24 and pnpm 12.16.1 are pinned in `package.json`; do not restate versions elsewhere.
- Worktrees created by `node scripts/wt-start.mjs <branch>` set `git config core.hooksPath .githooks` idempotently; in an existing checkout run that command once to enable the tracked `.githooks/pre-push` guard against direct pushes to `main`.
- `.cloudflare/state` holds imported real data and is never wiped. `.cloudflare/state-e2e` and per-run `state-control-<runId>` dirs are disposable.
- Sếp approves every normalized data file before any production D1 import.

## Verification order (the 1→2→3 sequence)

1. **Testing coverage + mobile E2E.** Vitest coverage thresholds in `vitest.config.ts` (68/60/68/70, set below the measured 2026-12-10 baseline). Playwright has a `mobile-390` project running `tests/e2e/mobile-smoke.spec.ts` at 390×844: `/sign-in` plus authenticated `/sales`, `/production` (including stage-tab switching), `/money`, `/quotations`, `/purchase`, `/inventory`, `/delivery`, `/catalog`, and an open detail drawer, asserting zero horizontal overflow on every route; every UI change also captures a 390px screenshot.
2. **TLA+ on covered PRs and scheduled CI.** Models live in `specs/tla/` (`cash-voucher-invariants`, `order-production-delivery-invariants/model/`). `node scripts/check-tla-freshness.mjs` compares model hashes in `scripts/tla-model-hashes.json`; `.github/workflows/tla.yml` runs the guarded TLC configs automatically on pull requests touching the 18 covered core files (plus model dirs, the freshness script, and hash files), weekly (Mondays 03:17 UTC), and on manual dispatch — PRs outside those paths spend no TLC minutes.
3. **Secret scanning + logs alert + backup drill.** `node scripts/check-secrets.mjs` runs in `pnpm check`. Workers Logs alert and the D1 backup-restore drill live in [backup-restore.md](backup-restore.md).

## Removed outdated/conflicting content

- `docs/proof/wave1-format-node-pin/SUMMARY.md` — stated TLA/TLC was intentionally out of scope; TLC is now scheduled CI (step 2 above). Deleted in this change.
- README device line "desktop only, scales down to 1024px" — superseded: desktop 1920×1080 primary plus a proved 390px mobile path.

Historical PR summaries under `docs/proof/` were pruned (2026-12-13); only `docs/proof/phase4-6files/RECONCILIATION.md` is retained as a reference record. They are not guidance and do not override this file, `AGENTS.md`, or `docs/business/`.
