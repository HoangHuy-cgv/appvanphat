---
name: verify-baobivanphat-v3
description: "Verify a Bao Bi Van Phat v3 user path in the real app (React on Cloudflare Workers via Vite): targeted Playwright E2E as the source of truth for UI journeys, or control-v3 isolated drives for before/after screenshots. Use to verify a change, reproduce a UI/refusal bug, or answer what a screen does."
---

# Verify Bao Bi Van Phat v3

Factory web app (orders, buying, stock, production, delivery, money). Vietnamese labels, English codes. Touch it at `http://localhost:5173`; every screen also talks to the worker API under `/api/*`.

Routes (14): `/`, `/sign-in`, `/change-password`, `/catalog`, `/quotations`, `/sales`, `/purchase`, `/production`, `/inventory`, `/delivery`, `/blowing-inventory`, `/money`, `/blowing`, `/blowing-documents`.

## Seeded accounts

| Phone        | Role               | Vietnamese label |
| :----------- | :----------------- | :--------------- |
| `0901000001` | `warehouse`        | Thủ kho          |
| `0901000002` | `accountant`       | Kế toán          |
| `0901000003` | `director`         | Giám đốc         |
| `0901000004` | `sales`            | Kinh doanh       |
| `0901000005` | `workshop_manager` | Quản lý xưởng    |

Temporary password `VanPhat!2026` until changed. `control-v3` mints dev sessions via `POST /api/dev/session` (a bypass, not a sign-in): prove sign-in, lockout, and role rights through `/sign-in` with the form.

## Verify a screen

UI journeys: targeted Playwright E2E is the single source of truth. Run one spec locally, never the whole suite: `ALLOW_LOCAL_E2E=1 pnpm test:e2e <spec>` (for example `tests/e2e/sales.spec.ts -g "@S1"`). Sidebar label coverage lives in `tests/e2e/nav-labels.spec.ts` (every sidebar destination lands on its declared screen).

Before/after screenshots: `node scripts/control-v3.mjs doctor --isolated --fresh`, then `node scripts/control-v3.mjs snapshot <route> --isolated --phone <phone> --expect-screen "<name>" --expect-no-text "Không có quyền" [--click <testid> --before]`. `--isolated` boots ephemeral Vite/D1 on a per-run `state-control-<runId>` dir, migrates, auto-seeds, and tears down. Pass `--viewport 390x844` for the mobile path.

Form verbs (`--click`, `--fill`, `--select`, `--press`) apply in command-line order and settle before the next step; `--click` takes a testid only, never CSS or coordinates. `node scripts/control-v3.mjs --help` is canonical when this file and the CLI disagree.

## Evidence

An evidence pair names the command, its exit code, and the artifact path, and pairs the action with the state it produced. A refusal renders the same heading and nav plus a `Không có quyền` alert, so prove authorized access with `--expect-no-text "Không có quyền"`. One passing screen proves one executed path, not every entry point or role.

Paste screenshots into the PR via GitHub `user-attachments`, or link the same-repo CI artifact URL with the head SHA. Never commit `.png`/`.pdf`/`.log` under `docs/proof/` (only `.md`/`.txt` pass the gate).

Never wipe `.cloudflare/state` (imported real data, not reproducible). `.cloudflare/state-e2e` and per-run `state-control-<runId>` dirs are disposable.

Leave `.audit/evidence/` alone; evidence outlives the run. Prefer 1-shot `--isolated` drives so teardown kills only their own process group.
