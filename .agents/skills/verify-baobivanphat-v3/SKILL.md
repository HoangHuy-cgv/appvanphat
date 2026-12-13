---
name: verify-baobivanphat-v3
description: "Launch, health-check, and drive the Bao Bì Vạn Phát v3 app (React on Cloudflare Workers via Vite) to verify a user-facing path with reproducible evidence: screenshots, ARIA, exit codes, and optional before/after pairs. Use when you must verify a change in the real app, reproduce a UI or refusal bug, or answer what a screen actually does."
---

# Verify Bao Bì Vạn Phát v3

Office web app for a flexible-packaging factory: orders, buying, stock, production, delivery, money. Vietnamese labels, English codes. The surface a user touches is the browser UI at `http://localhost:5173`; every screen also talks to the worker API under `/api/*`. This skill drives the browser and verifies **one executed user path**.

Read `features/README.md` for the map. Each screen file names the exact `control-v3` command that drives it.

| Layer   | Owns                                             | Here                                      |
| :------ | :----------------------------------------------- | :---------------------------------------- |
| Static  | `pnpm check`, every step in `scripts/check.mjs`  | CI owns it; this skill does not re-run it |
| Runtime | One user path, role, viewport, and its artifacts | This skill                                |

A passing screen proves one executed path. It is not a proof of every entry point, and a screenshot is not a proof of intent.

## Launch

Run `control-v3` in one shot with `--isolated` (no manual `pnpm dev` or `pkill` needed):

```bash
node scripts/control-v3.mjs doctor --isolated --fresh
node scripts/control-v3.mjs snapshot / --isolated --allow-empty
```

`--isolated` picks a free port, boots an ephemeral Vite/D1 worker backed by a per-run `.cloudflare/state-control-<runId>` directory (run id from `CONTROL_RUN_ID` / `RUN_ID`, else a per-process id, so parallel runs never share state), runs `db-migrate.mjs`, checks dev session for `0901000003` and auto-seeds via `POST /api/dev/seed` using `DEV_SEED_KEY` from env or `.dev.vars`, runs the command, tears down its entire process group on exit, and removes the per-run state directory while `.audit/evidence/` survives. Pass `--fresh` to wipe the run's directory before boot (each run id starts fresh by construction). The per-run directory never touches `.cloudflare/state` or `.cloudflare/state-e2e`. When no `--base-url`, `CONTROL_BASE_URL`, or `VERIFY_BASE_URL` is set and `http://localhost:5173` is unreachable, `control-v3` auto-boots isolated mode automatically.

When targeting a live dev instance (`pnpm dev` at `http://localhost:5173`), pass `--base-url <url>` or set `CONTROL_BASE_URL` / `VERIFY_BASE_URL`. Readiness: `GET /api/access/me` answers `401` when the worker is up and you are anonymous, and `doctor` exits `0` only when `usable` is `true` (including `seeded: true` for `0901000003`).

`POST /api/dev/seed` answers `409 {"error":"real_data_present"}` on a database that carries the import marker, `404` when `DEV_SEED_KEY` is unset, and reseeds only when the `x-seed-key` header matches. A wipe of `.cloudflare/state` destroys imported data that is not reproducible. `pnpm test:e2e` uses `.cloudflare/state-e2e`, and `control-v3 --isolated` uses a per-run `state-control-<runId>` directory; neither touches `.cloudflare/state`.

## Doctor

`node scripts/control-v3.mjs doctor` probes the app, the browser, and the database, and prints one JSON report:

- `url`, `databaseName`, `reachable`, `httpStatus` — the worker answers;
- `browser` — Playwright Chromium is available;
- `schema` — `databaseId`, applied count, and `pending` migrations from `drizzle/`;
- `seeded` — the dev database answers a session for `0901000003`;
- `usable` — every gate above holds at once.

Exit `0` means `usable` is `true`. A non-zero exit names the broken gate: unreachable worker, missing browser, `N` unapplied migration(s) (run `node scripts/db-migrate.mjs`, because every screen reading those columns fails to load), or a dev database with no employee `0901000003` (re-seed, or pass `--isolated`). Run `doctor` before any drive; a drive on an unusable instance proves nothing.

## Drive

```bash
node scripts/control-v3.mjs open /sales --phone 0901000003 --expect-screen "Đơn hàng" --expect-no-text "Không có quyền"
node scripts/control-v3.mjs open /sign-in --phone none --expect-heading "Đăng nhập"
node scripts/control-v3.mjs snapshot /sales --phone 0901000003 --expect-screen "Đơn hàng" --expect-no-text "Không có quyền" --click sales-create-open --before
node scripts/control-v3.mjs snapshot /sales --phone 0901000003 --expect-screen "Đơn hàng" --click sales-create-open --fill sales-brand-input="An Nhiên" --press Enter --before
node scripts/control-v3.mjs console /sales --phone 0901000003 --expect-screen "Đơn hàng"
node scripts/control-v3.mjs network-log /sales --phone 0901000003
node scripts/control-v3.mjs session --phone 0901000004
```

- A Driving bullet is a runnable script: its command runs as written, in map order, on a fresh dev instance (`pnpm dev` plus seed), with no hidden steps — a click, fill, select, or press the command does not name did not happen.
- Form verbs apply in command-line order and settle before the next step; signatures live in [references/helpers.md](references/helpers.md). Prefer role plus accessible name, field label, and visible option text — they survive reseeds; testid clicks stay for controls with no stable name. Expectations retry briefly after actions, then fail.
- When the harness cannot drive a step, mark the bullet `verified-unreachable` and name the blocking condition as `Missing: ...`. A guess is not evidence.

- `open` prints `{route, url, screen, screenSource, heading, auth}`. Flag exit behaviour (`--expect-screen`, `--expect-heading`, `--expect-text`, `--expect-no-text`, `--before`, `--phone`) lives in [references/helpers.md](references/helpers.md); use `--expect-screen` by default, since most hubs identify through the current nav item, not a `main h1`.
- A role refusal can keep the same heading and nav and add an alert `Không có quyền`. `--expect-heading` alone will not catch it, so prove authorized access with `--expect-no-text "Không có quyền"`.
- `snapshot` writes a PNG and an ARIA JSON tree (route, url, screen, source, heading, auth, viewport, timestamp), plus the run's `.exit`. `--fill`, `--select`, and `--press` drive form fields and keys in order; every one of them settles before the next.
- `console` prints the console messages and page errors the screen logged, and exits `1` on any error. A correct screenshot is not a correct screen.
- `network-log` prints every request that failed or answered `400` or worse, and exits `1` on any. A server that answers `200` with wrong rows leaves this command at `0`: the decode failure shows up in `console` and in the JSON, not here.
- `auth` is `dev-session` when `control-v3` minted a session, `anonymous` for `--phone none`; prove sign-in and role rights through `/sign-in`, never through a dev session.
- Flag signatures, exit behaviour, `--out` evidence files, viewport, and the empty-state guard are in [references/helpers.md](references/helpers.md) — the single docs copy; `node scripts/control-v3.mjs --help` is the canonical text it summarizes. `--click` takes a testid only: never CSS, DOM position, or coordinates.

### `maintain`

`maintain` checks reachability only: it reports sidebar labels beside landed screens, does not fail on a label mismatch, and proves no drift, business behavior, or multi-step flow. Exit `1` also when it discovers no screen at all — a pass that drove nothing is worse than no pass. An empty board proves screen identity on a fresh seed, not row content, so pair it with a content-asserting drive when rows matter. It writes no evidence files; record its JSON and exit code for a handover. Mechanics: `node scripts/control-v3.mjs --help`.

### `labels`

`labels` exits `1` on a declared-vs-landed mismatch, so a renamed screen cannot drift from its navigation label; label wording guidance stays advisory, not asserted. `--simulate-mismatch <route>` faults one label in the harness only, to prove the non-zero exit. It writes evidence under `--out` (see [references/helpers.md](references/helpers.md)); `/` and `/sign-in` carry no sidebar label and are reported as not checked.

### `measure`

`measure` times one interaction at a time over at least 20 repetitions on seeded data. Run it only on disposable seeded state (re-seed first) — it creates draft orders through the API, never on the imported dev database. Bands categorize; only the NN/g limits gate (numbers in `--help`). Lab numbers from one PC, not field data.

### Flow evidence: `pnpm test:e2e`

It wipes and recreates `.cloudflare/state-e2e`, applies every `drizzle/*.sql` migration, runs Playwright, then kills the server it started. Do not start that server yourself and do not leave it running. Arguments after `pnpm test:e2e` go straight to `playwright test`.

CI runs the suite on a pull request that touches app code, and that run is the record. Before pushing a change that alters a flow, run the one spec that asserts it locally, with its tag, so a broken assertion costs a minute instead of a CI round trip:

```bash
pnpm test:e2e tests/e2e/sales.spec.ts -g "@S1"
```

Do not run the whole suite locally. A change that touches only `docs/`, `.github/`, `*.md`, `scripts/`, or a package script does not start the suite in CI.

Ready signal: the log line `e2e server http://127.0.0.1:<port> state <repo>/.cloudflare/state-e2e`, then `db:migrate on <database-id>: <n> applied`. The last line is `e2e done in <n>s exit <code>`; exit `0` is the only pass. A boot that never answers prints `e2e server did not answer at ... within 120s`.

Specs import `tests/e2e/fixture.ts`, which fails the test automatically on `pageerror`, HTTP 5xx, or `console.error`; do not add a duplicate guard or suppress it.

`establishSession` calls `POST /api/dev/session`, which mints a session without a password. That is a bypass, not a sign-in: prove sign-in, lockout, and first-password-change through `/sign-in` with the form, as `first-sign-in.spec.ts` and `sign-in-lockout.spec.ts` do. `POST /api/dev/session` answers `404 not_dev` outside `pnpm dev`, and since the dev-session gate it also requires the `DEV_SEED_KEY` from `.dev.vars` as the `x-seed-key` header and a seeded dev phone (0901000001–0901000005); browser code never probes it (the shell loader sends an unauthenticated load to the sign-in form); only tooling and the e2e fixture send the header.

### Evidence paths

Two evidence paths, one explorer:

| Path                           | Use                                                     | Record                                    |
| :----------------------------- | :------------------------------------------------------ | :---------------------------------------- |
| Playwright spec (`tests/e2e/`) | A regression that CI owns                               | CI result plus uploaded screenshots       |
| `control-v3`                   | Health, one screen, one role, console/network audit     | `.json`, `.exit`, `.png` under `.audit/`  |
| `agent-browser`                | Interactive exploration, role handoff, visual debugging | No exit/JSON contract; not final evidence |

### Exploration only: `agent-browser`

Use Vercel's `agent-browser` for multi-step forms, role switching, or DOM ref debugging. It writes no `.exit`/JSON contract, so its screenshots are not final evidence. Mint a dev session with `session --phone <phone>`, load the state, and close sessions cleanly (`agent-browser close --all`). Final evidence must be a spec or a `control-v3` artifact.

## Evidence

An evidence pair names the command, its exit code, and the artifact path, and pairs the action with the state it produced. A final frame alone is a state artifact, not action evidence.

Write evidence to `.audit/evidence/<feature>/`. `snapshot` writes `.audit/evidence/control-v3/<slug>-snapshot[-<viewport>]-<stamp>.png|.json`, beside `.exit`; pass `--out` to collect under `.audit/evidence/<feature>/`. `.audit/` is gitignored, so a local path is not portable: paste PR screenshots into the PR (`user-attachments`) or link the same-repo CI artifact URL with the head SHA — never commit `.png`/`.pdf`/`.log` under `docs/proof/` (only `.md`/`.txt` pass the gate).

Every mutation drive pairs with a side-effect re-read: after the before/after pair, reload the screen on a fresh load (`open` or `snapshot` with no actions) and read the persisted state back — customer plus status pill, drawer line, quantities, invoice note — from the fresh load, never from drawer state. A drive that only shows the drawer after its own write proves the write handler ran, not that the state persisted.

Tool-specific evidence:

- authorized access: `--expect-no-text "Không có quyền"`. A refusal renders the same heading and nav, so a screenshot alone cannot tell them apart;
- the action and the resulting state: use `--before` with `--click` for a mutation; a single final frame is a state artifact, not action evidence;
- the command, its exit code, the artifact path, and the auth mode.

The handover to the operator is visual. CI uploads screenshots of failing browser tests as the `e2e-screenshots-<shard>` artifact on the PR; point the operator at it when a browser test fails. A screenshot is a state artifact. For a mutation, attach the before/after pair or the second read-only view to the spec or the PR `## Evidence`. Use `snapshot` to inspect a screen while you work or to show one no spec reaches.

### Handover to someone who does not read code

The last message and the PR body carry the confirmed done-check and one artifact:

1. `Điều kiện đúng đã chốt:` the done-check Huy confirmed in the brief.
2. `Bằng chứng:` the command and exit code, plus the screenshot or video, attached to the PR or handover response.

For an interaction change, add the before/after image. A reader who cannot read code must be able to answer yes or no from those two lines and the artifact.

### What this does not prove

- one path, one role, one viewport. Not every entry point, every role, or every path;
- not a physical phone, a printer, or a Cloudflare deploy;
- not a formal invariant and not Lean;
- not the user's intent;
- `pnpm check` covers the deterministic gates `scripts/check.mjs` lists, but not runtime behavior. Playwright covers only the specs that exist. `control-v3` renders at `1920x1080` by default, or a custom `WxH`;
- no property-based UI testing, visual regression, or real-device accessibility audit.

## Cleanup

- Prefer 1-shot `node scripts/control-v3.mjs ... --isolated` instead of starting `pnpm dev` manually; `control-v3` stops its own Vite/workerd process group on exit or signal, removes its per-run `state-control-<runId>` directory, and keeps `.cloudflare/state-control-<runId>` isolated from `.cloudflare/state` and `.cloudflare/state-e2e`.
- `pnpm test:e2e` stops its own server. It leaves `.cloudflare/state-e2e` on disk, which the next run wipes.
- If you ever started another process manually, kill only by job id or PID tree (`taskkill /PID <pid> /T /F` on Windows, `kill -- -<pgid>` on POSIX); never kill by image name.
- Leave `.audit/evidence/` and everything under it alone. Evidence outlives the teardown.

## Helpers

Signatures and behavior of the helpers are in [references/helpers.md](references/helpers.md). Fixture employees, the temporary password, and route aliases are in [references/fixtures.md](references/fixtures.md). When populated sales-journey rows (material, postpaid partner, priced product, BOM) are needed against a running dev server (`pnpm dev` or `CONTROL_BASE_URL=...`), seed them with: `DEV_SEED_KEY="$(grep DEV_SEED_KEY .dev.vars | cut -d= -f2)" node .agents/skills/verify-baobivanphat-v3/scripts/fixture-sales.mjs`.

### Map maintenance

The map rots the moment the app changes. Keep it honest on every behavior PR that touches a user-facing screen:

- One file per screen the user touches; a new screen joins the map and the README index in the same change (`node scripts/check-features.mjs` enforces the shape).
- A behavior the map describes that the app no longer does is either doc drift (fix the map) or a product regression (report it, never paper over it in docs).
- After any map fix, re-drive the touched screen live before handing over; a generated step that was never executed is a draft, not proof.
- Never edit product code to satisfy the map; the map follows the app, not the other way around.

### Feature map

Read [features/README.md](features/README.md) before driving any screen. Each screen file names the doc that owns the rule and the exact command that drives it. Work without a passing spec lives in `docs/BACKLOG.md`. Keep implementation internals (tables, column names, internal APIs, stage checklists) out of the map.
