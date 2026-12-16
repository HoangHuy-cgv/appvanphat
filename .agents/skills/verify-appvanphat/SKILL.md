---
name: verify-appvanphat
description: Verify an appvanphat change or PR revision. Use for scoped local checks, reproducing a UI or refusal bug, production payment-flow evidence, or verifying CI before merge.
---

# Verify Bao Bì Vạn Phát v3

## 1. Verify the change locally

Use an isolated worktree. Start with the diff, the affected business rule in `docs/business/`, and the existing test closest to the changed behavior. Use `AGENTS.md` for repo commands and `.github/workflows/check.yml` for CI scope.

- **Docs or skill only.** Run `node scripts/check.mjs --docs-only`. Check the TLA path scope separately, since covered business docs and model changes can still require TLC.
- **Runtime change.** Run `pnpm check:fast` and the relevant Vitest tests. For a reproducible bug, exercise the same input and assertion on the base and fixed revisions. Record the observed failure before and the pass after. If the original failure cannot be reproduced, state that gap and report the regression check you actually ran.
- **UI or access change.** Find the journey in `tests/e2e/` and run `ALLOW_LOCAL_E2E=1 pnpm test:e2e <spec>` with a test filter when useful. Prove the action and resulting state or refusal. A screen heading can render with a refusal, so also assert access or the expected refusal. Use the real sign-in form for authentication behavior because dev sessions bypass sign-in.
- **Money or stock change.** Record the opening amount or quantity, the action and expected delta, and the asserted closing amount or quantity with units. For a refused action, check the affected state and balances for unintended changes.
- **Production payment or stock journey.** Run `pnpm verify:flow production`. It uses sample data in a disposable local DB and prints the screenshot directory on success. Report the relevant assertions, such as the unpaid receivable gate, the transition after collection, and the closing stock and receivable. Limit the claim to this Chromium journey on the local revision.
- **Covered state-machine change.** Cite the green TLC transcript and name the implementation regression that exercises the corresponding invariant. Report the model verdict and runtime result separately.

When screenshots help explain a UI change, use matching role, seeded data, route, action and viewport. Review that the images show the relevant state. For an ad hoc capture, use `node scripts/control-v3.mjs snapshot <route> --isolated --phone <phone> --expect-screen "<main h1>" --expect-no-text "Không có quyền"`. See `node scripts/control-v3.mjs --help` for actions, assertions and mobile viewport. Use `--allow-empty` for a legitimate empty state. Leave `CF_STATE_DIR` unset for the browser runner and preserve `.cloudflare/state`. Keep binary evidence out of `docs/proof/`.

## 2. Verify the current PR revision

Marking a PR Ready follows local verification. It starts the main PR checks and does not itself establish merge readiness. When checking a Ready PR, run `pnpm pr:merge <num> --dry-run`. Use `scripts/safe-merge.mjs` for the required jobs and TLA path scope. Record the verified head SHA and the matching PR run links. Recheck after a head change.

- **Passed.** The required job completed successfully in the latest matching PR workflow run for that head. For browser coverage, confirm the scoped shards ran before reporting browser tests passed. `browser_gate` also succeeds when the matrix is skipped.
- **Skipped by scope.** The diff and workflow explain the skip. For example, a skill-only PR uses the docs-only `check` and has no browser matrix or required TLA run. Report the docs-only check as passed only if it ran successfully. Draft skips leave required work outstanding.
- **Pending or missing.** Queued or running jobs are pending. An absent required run or job, or one available only for a different head or event, leaves verification incomplete. In particular, `tla.yml` can skip a covered Draft PR and does not listen for `ready_for_review`. If its required PR run is missing or still shows the Draft skip once Ready, report the blocker. A subsequent in-scope PR synchronize can trigger it. A scheduled or manually dispatched TLC result is supporting evidence only.
- **Failed.** Report the exact job and conclusion, including cancellation when applicable. A blocked dry run or a gap in required proof leaves merge readiness unverified.

## 3. Report concise proof

Name the revision, command, exit result, observed behavior or numbers, and any useful artifact path or run link. State which checks were outside scope and which applicable checks remain unverified. When release verification is in scope, record the merge SHA, the served `/version.json` SHA, and the authorized read-only runtime observation.
