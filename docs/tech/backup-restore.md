# D1 backup-restore drill and Workers Logs alert

## Backup-restore drill (quarterly, or before any data import)

Sếp approves every normalized data file before a production D1 import. Stop and ask if a domain flow is missing from the file.

Raw `cf d1 export` interleaves `CREATE TABLE` and `INSERT` in `sqlite_master`
order, so a restore must apply statements in dependency order: `CREATE TABLE`
first, then `INSERT` rows FK-topologically sorted, then `CREATE INDEX`, then
`CREATE TRIGGER`. The verified drill procedure uses the Cloudflare D1 REST
API (`/export` to dump, `/import` to load the ordered SQL).

### Last completed drill — 2026-12-14

- Source: production D1 via REST `/export`; restore target: ephemeral
  `baobivanphat-restore-drill` via REST `/import` with the reordered SQL.
- Result: 48/48 tables restored, 1,132/1,132 rows across 21 populated tables,
  80 indexes, 22 triggers, 0 `PRAGMA foreign_key_check` violations.
- The drill database was deleted cleanly afterwards. Never commit `backup.sql`.

### Procedure

1. Export: D1 REST `/export` on the production database id (from `cloudflare.config.ts`) → `backup.sql`.
2. Reorder the dump: `CREATE TABLE` → FK-topologically-sorted `INSERT` → `CREATE INDEX` → `CREATE TRIGGER`.
3. Create an ephemeral drill database: `cf d1 create baobivanphat-restore-drill`.
4. Restore: D1 REST `/import` of the reordered SQL into `baobivanphat-restore-drill`.
5. Verify: `PRAGMA foreign_key_check` returns 0 rows; row counts per table in the drill database match the export manifest; boot the app against it and open one screen per hub.
6. Delete the drill database. Record date, exporter, restore result, and row-count comparison in the PR or ops note — never commit `backup.sql`.

Dry-run plan: `node scripts/d1-backup-drill.mjs --dry-run` prints these steps and refuses a real run.

## Workers Logs error alert

Runtime safety for this repo is pre-merge proof, not production ops. The one standing alert worth keeping:

- Cloudflare dashboard → Workers & Pages → `baobivanphat-v3` → Logs → create an alert on the error rate / 5xx responses (threshold: any sustained 5xx above the free-tier baseline for 10 minutes), notify the owner account email.
- Live tail for diagnosis: `npx wrangler tail <worker>` (the one command that still uses wrangler; see `docs/tech/stack.md` §5).

Status: on 2026-12-14 the owner enabled the Cloudflare Workers 5xx email alert (initial trial threshold `>= 1` error, rate-limited to at most 1 email/hour for 3–5 days; tune to `>= 3` errors in 5 min filtered to `vanphat.io.vn` only if noisy).
