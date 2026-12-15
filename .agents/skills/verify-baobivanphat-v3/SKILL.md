---
name: verify-baobivanphat-v3
description: "Verify a Bao Bi Van Phat v3 user path in the real app (React on Cloudflare Workers via Vite): targeted Playwright E2E as the source of truth for UI journeys, or control-v3 isolated drives for before/after screenshots. Use to verify a change, reproduce a UI/refusal bug, or answer what a screen does."
---

# Verify Bao Bi Van Phat v3

Factory web app (orders, buying, stock, production, delivery, money). Vietnamese labels, English codes. Touch it at `http://localhost:5173`; every screen also talks to the worker API under `/api/*`.

Find routes in `src/modules/*/entry.tsx` (registered by `app/main.tsx`), and find the matching journey in `tests/e2e/` by route or screen label.

## Seeded accounts

| Phone        | Role               | Vietnamese label |
| :----------- | :----------------- | :--------------- |
| `0901000002` | `accountant`       | Kế toán          |
| `0901000003` | `director`         | Giám đốc         |
| `0901000004` | `sales`            | Kinh doanh       |
| `0901000005` | `workshop_manager` | Quản lý xưởng    |

Temporary password `VanPhat!2026` until changed. `control-v3` and the E2E fixtures mint dev sessions via `POST /api/dev/session` (a bypass, not a sign-in), injecting `x-seed-key` from `.dev.vars` automatically — the endpoint additionally requires `DEV_AUTH_BYPASS=1` (copy `.dev.vars.example`; `wt-start` copies it into worktrees). Prove sign-in, lockout, and role rights through `/sign-in` with the form.

## Verify a screen

UI journeys: targeted Playwright E2E is the single source of truth. From an isolated worktree, run one spec locally: `ALLOW_LOCAL_E2E=1 pnpm test:e2e <spec>` (for example `tests/e2e/sales.spec.ts -g "@S1"`). Keep the default disposable `.cloudflare/state-e2e` directory. The runner resets its state directory before boot, so leave `CF_STATE_DIR` unset. The full suite runs in CI.

Sidebar label coverage lives in `tests/e2e/nav-labels.spec.ts` (every sidebar destination lands on its declared screen). List every new spec in `scripts/e2e-shards.mjs` (4-shard CI matrix; `node scripts/e2e-shards.mjs --check` enforces exactly-once coverage).

Check local setup with `node scripts/control-v3.mjs doctor --isolated --fresh`. For before/after screenshots, run `node scripts/control-v3.mjs snapshot <route> --isolated --phone <phone> --expect-screen "<name>" --expect-no-text "Không có quyền" [--click <testid> --before]`. Each `--isolated` command starts its own ephemeral Vite/D1 server (migrates, auto-seeds, tears down). `--expect-screen` matches the `main h1` heading, not the sidebar label (`/blowing` → `"Sổ quỹ Máy thổi"`). Fresh isolated data shows the empty state, so pass `--allow-empty` (or an action) when the screen may legitimately be empty — the heading assertions still run. Pass `--viewport 390x844` for the mobile path.

Form verbs (`--click`, `--fill`, `--select`, `--press`, plus semantic `--click-role`, `--fill-label`) apply in command-line order and settle before the next step; `--click` takes a testid only, never CSS or coordinates. Expect verbs: `--expect-screen`/`--expect-heading`/`--expect-text`/`--expect-no-text`. `node scripts/control-v3.mjs --help` is canonical when this file and the CLI disagree.

## Evidence

An evidence pair names the command, its exit code, and the artifact path, and pairs the action with the state it produced. A refusal renders the same heading and nav plus a `Không có quyền` alert and a `Về trang chủ` link, so prove authorized access with `--expect-no-text "Không có quyền"`. One passing screen proves one executed path, not every entry point or role.

Use the same role, seeded state, route, action, and viewport for the before/after screenshots. Check both captures show the changed element. Share the reviewed local screenshots via MausBot. Add `Visual observation:` and `Test result:` lines to the PR description with what changed in the pair and the result of the relevant test (`scripts/check-pr-evidence.mjs`). Never commit `.png`/`.pdf`/`.log` under `docs/proof/` (only `.md`/`.txt` pass the gate).

For a covered state-machine change, link the green TLC transcript and name the implementation regression that exercises the same invariant. Keep model proof and runtime behavior as distinct observations.

Before merging, run `pnpm pr:merge <num> --dry-run` and record the verified head SHA. Use `pnpm pr:merge <num>` once the scoped checks are green. Record the merge SHA and check the served `/version.json` plus an authorized read-only runtime probe after release. For a staff-reported regression, link the original report, reproducible input, failing-before and passing-after proof, merge SHA, served SHA, and runtime observation. Mark observations that are pending.

Never wipe `.cloudflare/state` (imported real data, not reproducible). `.cloudflare/state-e2e` and per-run `state-control-<runId>` dirs are disposable.

Leave `.audit/evidence/` alone; evidence outlives the run. Prefer 1-shot `--isolated` drives so teardown kills only their own process group.
