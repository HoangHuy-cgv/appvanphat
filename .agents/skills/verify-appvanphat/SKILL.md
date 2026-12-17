---
name: verify-appvanphat
description: Verify an appvanphat change or PR revision. Use for scoped local checks, reproducing a UI or refusal bug, production payment-flow evidence, or verifying CI before merge.
---

# Verify Bao Bì Vạn Phát v3

## Launch

Run from an isolated worktree with dependencies installed. If Chromium is missing, run `pnpm exec playwright install chromium`. Keep `CF_STATE_DIR` unset for the commands below.

```sh
node scripts/control-v3.mjs doctor --isolated
```

This launches an ephemeral loopback app, applies the existing schema to a fresh local database, and seeds director `0901000003`. Ready means Doctor prints `usable: true` and exits zero. The next isolated action boots its own equivalent instance. The fixture-backed Playwright runner launches and checks its own local database before driving the browser. Never point a write scenario at the deployed app.

## Doctor

Use the command under Launch for a fresh run. For an already running disposable local instance, use `node scripts/control-v3.mjs doctor --base-url "$VERIFY_BASE_URL"` with its printed loopback URL. The health probe checks reachability, Chromium, schema and the seed account. Resolve the reported cause before driving again. A reachable 401 from the unsigned probe is expected.

## Drive

Open the [feature map and route coverage table](features/README.md). Run the affected recipes. For ad hoc snapshots, use exact ARIA labels or test IDs and assert the pane's content or selected state as well as any expected refusal.

### Verify the change locally

Use an isolated worktree. Start with the diff, the affected business rule in `docs/business/`, and the existing test closest to the changed behavior. Use `AGENTS.md` for repo commands and `.github/workflows/check.yml` for CI scope.

- **Docs or skill only.** Run `node scripts/check.mjs --docs-only`. Check the TLA path scope separately, since covered business docs and model changes can still require TLC.
- **Runtime change.** Run `pnpm check:fast` and the relevant Vitest tests. For a reproducible bug, exercise the same input and assertion on the base and fixed revisions. Record the observed failure before and the pass after. If the original failure cannot be reproduced, state that gap and report the regression check you actually ran.
- **UI or access change.** Find the journey in `tests/e2e/` and run `ALLOW_LOCAL_E2E=1 pnpm test:e2e <spec>` with a test filter when useful. Prove the action and resulting state or refusal. A screen heading can render with a refusal, so also assert access or the expected refusal. Use the real sign-in form for authentication behavior because dev sessions bypass sign-in.
- **Money or stock change.** Record the opening amount or quantity, the action and expected delta, and the asserted closing amount or quantity with units. For a refused action, check the affected state and balances for unintended changes.
- **Production payment or stock journey.** Run `pnpm verify:flow production`. It uses sample data in a disposable local DB and prints the screenshot directory on success. Report the relevant assertions, such as the unpaid receivable gate, the transition after collection, and the closing stock and receivable. Limit the claim to this Chromium journey on the local revision.
- **Covered state-machine change.** Cite the green TLC transcript and name the implementation regression that exercises the corresponding invariant. Report the model verdict and runtime result separately.

## Evidence

Record the opening state, action, resulting UI and relevant persisted side effects. Control snapshots write PNG, ARIA JSON and an exit marker to the chosen `--out` directory. Use `--before` with an action for a before capture. The production journey prints its Playwright screenshot directory on success. Keep binary evidence out of `docs/proof/`.

## Cleanup

Wait for the runner to exit. Isolated control calls stop their own Vite process and remove only the per-run control state. `verify:flow production` also cleans its per-run database. The ordinary Playwright runner resets and reuses the isolated worktree's test state. Preserve the evidence outside the disposable state directory and confirm it still exists after teardown. Preserve `.cloudflare/state`.

## Helpers

- `node scripts/control-v3.mjs --help` lists navigation, actions, assertions and viewport options.
- `ALLOW_LOCAL_E2E=1 pnpm test:e2e <spec>.spec.ts --project=chromium --retries=0` runs one fixture-backed scenario file.
- `pnpm verify:flow production` runs the production journey with a per-run database.

## Verify the current PR revision

Marking a PR Ready follows local verification. It starts the main PR checks and does not itself establish merge readiness. When checking a Ready PR, run `pnpm pr:merge <num> --dry-run`. Use `scripts/safe-merge.mjs` for the required jobs and TLA path scope. Record the verified head SHA and the matching PR run links. Recheck after a head change.

- **Passed.** The required job completed successfully in the latest matching PR workflow run for that head. For browser coverage, confirm the scoped shards ran before reporting browser tests passed. `browser_gate` also succeeds when the matrix is skipped.
- **Skipped by scope.** The diff and workflow explain the skip. For example, a skill-only PR uses the docs-only `check` and has no browser matrix or required TLA run. Report the docs-only check as passed only if it ran successfully. Draft skips leave required work outstanding.
- **Pending or missing.** Queued or running jobs are pending. An absent required run or job, or one available only for a different head or event, leaves verification incomplete. Marking a covered Draft PR Ready triggers `tla.yml` for the current head. If the required run is missing or the latest matching run still shows the Draft skip, report the blocker. A scheduled or manually dispatched TLC result is supporting evidence only.
- **Failed.** Report the exact job and conclusion, including cancellation when applicable. A blocked dry run or a gap in required proof leaves merge readiness unverified.

## Report concise proof

Name the revision, command, exit result, observed behavior or numbers, and any useful artifact path or run link. State which checks were outside scope and which applicable checks remain unverified. When release verification is in scope, record the merge SHA, the served `/version.json` SHA, and the authorized read-only runtime observation.

## Maintenance

Update the affected feature entries in the same PR as any UI or behavior change. Check routes, user entry paths, role and seed requirements, stable handles, and expected results. Run Doctor and re-prove the affected journeys after changing the map or harness.

- **Doc drift.** Correct the feature map to match the intended and observed behavior.
- **Harness gap.** Fix the helper and re-prove the same user path with fresh evidence.
- **Product gap.** Report the expected and observed result with the exact path and evidence. Preserve the intended assertion and record the blocked case.

On a maintenance sweep, reconcile the route table with the router, exercise each entry in order and report the paths that remain blocked or unverified.
