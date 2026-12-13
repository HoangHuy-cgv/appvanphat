# Feature map

User-POV map of the screens a person touches in Bao Bì Vạn Phát v3. One file per screen: what it is for, how a user reaches it, the exact control-v3 command that drives it, and the gotchas a demo must respect. History: this map replaces docs/FEATURES.md (deleted 2026-12-01); the carrier/tag table is gone, and the `@ID` tags left in tests are history, not proof. Read the index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- The app is served at `http://localhost:5173`, or drive one-shot with `--isolated`, which auto-boots its own server when no base URL is set.
- Never drive shared state: `--isolated` runs on a per-run `.cloudflare/state-control-<runId>` directory (auto-removed on exit; never `.cloudflare/state` or `.cloudflare/state-e2e`); pass `--fresh` to wipe it first. Isolated runs auto-seed the director account `0901000003`.
- Seed sales-journey rows when a journey needs populated fixtures: `DEV_SEED_KEY="$(grep DEV_SEED_KEY .dev.vars | cut -d= -f2)" node .agents/skills/verify-baobivanphat-v3/scripts/fixture-sales.mjs`.
- `node scripts/control-v3.mjs doctor` exits `0` with `usable` true before any drive.
- Drive each screen as a role that owns it; anonymous drives pass `--phone none`.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names, field labels, and visible option text over testids; testid clicks stay only for controls with no stable name. Never use CSS selectors, DOM position, coordinates, tab order, or fixed sleeps — wait for the observable state instead.
- Treat every command as literal: keep quoted names and flags unchanged. A `<...>` token names a value read back from the previous bullet's stored row (order code, row id, line id); substitute the observed value, never invent one.
- Flag exit behaviour (`--expect-screen`, `--expect-no-text`, `--phone none`, `--before`) lives in [references/helpers.md](../references/helpers.md); prefer `--expect-screen`, since most hubs identify through the sidebar, not a main heading.
- `snapshot` writes a PNG plus an ARIA JSON tree; `console` fails on page errors; `network-log` fails on failed or `4xx`/`5xx` requests.
- Collect evidence under `.audit/evidence/<feature>/` with `--out`; that tree is gitignored, so hand over the CI artifact or the exact file paths. PR screenshots are pasted into the PR via GitHub `user-attachments` or linked as a same-repo CI artifact URL plus the head SHA — never committed as `.png`/`.pdf`/`.log` under `docs/proof/` (only `.md`/`.txt` may land there).
- Check every sidebar label against its landed screen: `node scripts/control-v3.mjs labels --out .audit/evidence/nav-labels` — exits non-zero naming each mismatch (2026-12-13 run: `maintain` 13/13 routes reachable, `labels` exit `0` with 11/11 sidebar labels matching, 0 pageErrors, 0 consoleErrors, including `/delivery` → `Giao hàng`; `/blowing` declares Sổ quỹ and `/blowing-documents` declares Chứng từ and each lands on its documented `Máy thổi` view title).
- Every Driving bullet runs in order on a fresh dev instance (`pnpm dev`, seeded demo data) with no hidden steps: the command names every click, fill, select, and press it performs.
- A step the harness cannot drive is marked `verified-unreachable` with a `Missing:` note naming the blocking condition.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- A proof names the command, its exit code, and the artifact path, and pairs the action with the state it produced.
- For a mutation attach the before/after pair plus a re-read on a fresh load: the second read-only view of the stored value, not drawer state.
- Report an unreachable path with the attempted command and the unmet precondition; do not report a skipped entry point as verified through a different path.
- Cross-cutting probes with no single owning screen live outside the rows above: `tests/e2e/ui-tbl-skip-meta.spec.ts` asserts table headers, accessible labels, the skip link, and theme metadata on `/` and `/catalog` (artifacts under `.audit/ui-tbl-skip-meta/`); `tests/e2e/mobile-smoke.spec.ts` asserts the 390px mobile viewport has no horizontal overflow; `tests/e2e/toolbar-single-row.spec.ts` asserts list toolbars stay on one row. Print/PDF spans screens: `tests/e2e/pdf-download.spec.ts`, `tests/e2e/print-sheets.spec.ts`, and `tests/e2e/order-pdf-polish-proof.spec.ts` drive Typst PDF preview and download across sales, purchase, delivery, and quotations.
- A screen no drive reaches is marked `verified-unreachable` with the reason as a `Missing:` note; work without proof lives in [docs/BACKLOG.md](../../../docs/BACKLOG.md).

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order:

1. `Sub-features` lists short backtick IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point (sidebar, route, tabs, shortcuts).
3. `Driving it with control-v3` starts with `Preconditions:`, uses labeled bullets that pair each user action with an exact command and observable result, and ends with a `Proof` bullet.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation internals out of the map: no endpoints, no source paths, no schema or state-machine names, no stored-field dumps. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Sign in](sign-in.md) — `/sign-in` — Đăng nhập — `tests/e2e/first-sign-in.spec.ts`, `tests/e2e/sign-in-lockout.spec.ts`
- [Catalog](catalog.md) — `/catalog` — Danh mục — `tests/e2e/partner-master.spec.ts`, `tests/e2e/partner-authority.spec.ts`, `tests/e2e/product-master.spec.ts`, `tests/e2e/product-bom.spec.ts`, `tests/e2e/material-master.spec.ts`, `tests/e2e/employee-master.spec.ts`, `tests/e2e/print-tool-master.spec.ts`, `tests/e2e/catalog-screen-access.spec.ts`, `tests/e2e/concurrent-edit.spec.ts`
- [Sales orders](sales.md) — `/sales` — Đơn hàng — `tests/e2e/sales.spec.ts`, `tests/e2e/tool-charge.spec.ts`, `tests/e2e/sales-edit-history.spec.ts`, `tests/e2e/offline-graceful.spec.ts`, `tests/e2e/table-csv-export.spec.ts`
- [Quotation requests](quotations.md) — `/quotations` — Xin giá — `tests/e2e/quotations.spec.ts`
- [Purchasing](purchase.md) — `/purchase` — Mua hàng — `tests/e2e/purchase.spec.ts`, `tests/e2e/purchase-invoice-autosave.spec.ts`, `tests/e2e/purchase-drawer-money.spec.ts`, `tests/e2e/purchase-drawer-sync.spec.ts`, `tests/e2e/purchase-tui-ngcs-guard.spec.ts`, `tests/e2e/purchase-validation.spec.ts`
- [Production](production.md) — `/production` — Sản xuất — `tests/e2e/production-board.spec.ts`
- [Inventory](inventory.md) — `/inventory` + `/delivery` — Kho + Giao hàng — `tests/e2e/inventory.spec.ts`, `tests/e2e/delivery.spec.ts`
- [Money](money.md) — `/money` — Tài chính — `tests/e2e/money.spec.ts`, `tests/e2e/money-opening-balances.spec.ts`
- [Blowing](blowing.md) — `/blowing` — Máy thổi — `tests/e2e/film-trades.spec.ts`, `tests/e2e/blowing-month-close.spec.ts`
